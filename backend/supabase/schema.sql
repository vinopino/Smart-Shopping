-- SMART SHOPPING – Supabase-Schema
-- Im Supabase-Dashboard unter "SQL Editor" komplett ausführen.
-- Sicherheit: Row Level Security – Mitglieder sehen ausschließlich Daten ihrer eigenen Familiengruppe.

create extension if not exists pgcrypto;

-- ---------- Familien ----------
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Mitglied',
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
-- Ein Nutzer gehört genau einer Familie an (vereinfacht die App-Logik)
create unique index if not exists family_members_one_family on public.family_members(user_id);

create table if not exists public.family_invites (
  token text primary key default encode(gen_random_bytes(18), 'hex'),
  family_id uuid not null references public.families(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  used_count int not null default 0
);

-- ---------- Listen & Artikel ----------
create table if not exists public.lists (
  id uuid primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.list_items (
  id uuid primary key,
  list_id uuid not null references public.lists(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  qty numeric not null default 1,
  unit text not null default 'Stück',
  category text not null default 'sonstiges',
  market_id text check (market_id in ('aldi','lidl','edeka','rewe','netto','kaufland')),
  note text default '',
  price numeric,
  price_source text,
  offer_ref jsonb,
  done boolean not null default false,
  added_by text,
  added_by_id uuid,
  added_at timestamptz not null default now(),
  done_by text,
  done_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists list_items_family on public.list_items(family_id);
create index if not exists list_items_list on public.list_items(list_id);

create table if not exists public.family_favorites (
  id uuid primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  qty numeric default 1,
  unit text default 'Stück',
  category text default 'sonstiges',
  market_id text
);

-- ---------- Angebote (von der Edge Function / Import-Job aus lizenzierten Quellen befüllt) ----------
create table if not exists public.offers (
  id text primary key,                       -- Quelle-spezifische ID
  provider text not null,                    -- z. B. 'bonial', 'offerista', 'manual-admin'
  market_id text not null check (market_id in ('aldi','lidl','edeka','rewe','netto','kaufland')),
  name text not null,
  brand text,
  image_url text,
  price numeric not null check (price > 0),
  old_price numeric,
  unit_price numeric,
  base_unit text,
  quantity_text text,
  category text,
  valid_from date,
  valid_to date not null,
  region text,                               -- z. B. 'Hamburg' oder 'bundesweit'
  plz_prefixes text[],                       -- z. B. {'20','21','22'} für Hamburg
  store_name text,
  url text,
  requires_app boolean default false,
  fetched_at timestamptz not null default now()
);
create index if not exists offers_valid on public.offers(valid_to);

-- ---------- Hilfsfunktion für RLS ----------
create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_members where family_id = fid and user_id = auth.uid());
$$;

-- ---------- Row Level Security ----------
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.family_favorites enable row level security;
alter table public.offers enable row level security;

drop policy if exists fam_select on public.families;
create policy fam_select on public.families for select using (public.is_family_member(id));
drop policy if exists fam_update on public.families;
create policy fam_update on public.families for update using (created_by = auth.uid());

drop policy if exists mem_select on public.family_members;
create policy mem_select on public.family_members for select using (public.is_family_member(family_id));
drop policy if exists mem_leave on public.family_members;
create policy mem_leave on public.family_members for delete using (user_id = auth.uid());
drop policy if exists mem_rename on public.family_members;
create policy mem_rename on public.family_members for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Einladungen werden nur über RPC-Funktionen erzeugt/eingelöst (keine direkten Policies)

drop policy if exists lists_all on public.lists;
create policy lists_all on public.lists for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists items_all on public.list_items;
create policy items_all on public.list_items for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists favs_all on public.family_favorites;
create policy favs_all on public.family_favorites for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- Angebote: öffentlich lesbar, schreiben nur serverseitig (service_role umgeht RLS)
drop policy if exists offers_read on public.offers;
create policy offers_read on public.offers for select using (valid_to >= current_date);

-- ---------- RPC-Funktionen ----------
create or replace function public.create_family(p_name text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if exists (select 1 from family_members where user_id = auth.uid()) then raise exception 'Du bist bereits Mitglied einer Familie'; end if;
  insert into families(name, created_by) values (left(coalesce(nullif(trim(p_name),''),'Meine Familie'),80), auth.uid()) returning id into fid;
  insert into family_members(family_id, user_id, display_name, role) values (fid, auth.uid(), left(coalesce(nullif(trim(p_display_name),''),'Ich'),40), 'owner');
  return fid;
end $$;

create or replace function public.create_invite()
returns text language plpgsql security definer set search_path = public as $$
declare fid uuid; t text;
begin
  select family_id into fid from family_members where user_id = auth.uid();
  if fid is null then raise exception 'Keine Familie gefunden'; end if;
  insert into family_invites(family_id, created_by) values (fid, auth.uid()) returning token into t;
  return t;
end $$;

create or replace function public.join_family(p_token text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv family_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  select * into inv from family_invites where token = p_token and expires_at > now();
  if inv.token is null then raise exception 'Einladung ungültig oder abgelaufen'; end if;
  if exists (select 1 from family_members where user_id = auth.uid()) then raise exception 'Du bist bereits Mitglied einer Familie'; end if;
  insert into family_members(family_id, user_id, display_name) values (inv.family_id, auth.uid(), left(coalesce(nullif(trim(p_display_name),''),'Mitglied'),40));
  update family_invites set used_count = used_count + 1 where token = p_token;
  return inv.family_id;
end $$;

revoke all on function public.create_family(text,text) from anon;
revoke all on function public.create_invite() from anon;
revoke all on function public.join_family(text,text) from anon;

-- ---------- Echtzeit ----------
alter table public.list_items replica identity full;
alter table public.lists replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.list_items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.lists; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.family_favorites; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.family_members; exception when duplicate_object then null; end;
end $$;

-- ---------- Aufräumen: abgelaufene Angebote (optional per pg_cron täglich) ----------
create or replace function public.purge_expired_offers() returns void language sql security definer set search_path = public as $$
  delete from offers where valid_to < current_date;
$$;
