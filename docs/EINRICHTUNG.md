# Einrichtung: Supabase (Familie, Sync, Angebots-Backend)

Alles geht im Browser – auch auf dem iPad.

## 1. Projekt anlegen
1. Auf supabase.com kostenlos registrieren → **New project**.
2. Region **Central EU (Frankfurt)** wählen (Datenschutz).

## 2. Datenbank einrichten
1. Links **SQL Editor** → **New query**.
2. Inhalt von `backend/supabase/schema.sql` einfügen → **Run**.
   Erstellt Tabellen, Row Level Security (Mitglieder sehen nur ihre eigene Familie), Einladungsfunktionen und Echtzeit.

## 3. Anmeldung per E-Mail-Code
Auf dem iPhone öffnen Magic-Links Safari statt der installierten App. Deshalb meldet sich SMART SHOPPING per **6-stelligem Code** an:
1. **Authentication → Email Templates → Magic Link**.
2. Im Text `{{ .Token }}` ergänzen, z. B.: `Dein Anmeldecode für SMART SHOPPING: {{ .Token }}`
3. **Authentication → URL Configuration → Site URL**: deine GitHub-Pages-Adresse eintragen.

## 4. App verbinden
1. **Project Settings → API**: *Project URL* und den **anon / publishable key** kopieren.
2. In der App: **Mehr → Datenquellen & Backend** → beide eintragen → *Speichern & verbinden*.
   ⚠️ Niemals den `service_role`/Secret-Key in die App eintragen (die App lehnt ihn ab).
3. **Familie** → E-Mail → Code eingeben → *Familiengruppe erstellen* → *Mitglied einladen*.
   Der Einladungslink enthält die Verbindungsdaten – Familienmitglieder müssen nichts konfigurieren.

## 5. Angebots-Funktion (optional, sobald eine Datenquelle vorliegt)
Mit der Supabase CLI (z. B. über GitHub Codespaces, ohne Mac):
```
supabase login
supabase link --project-ref <dein-projekt>
supabase functions deploy offers --no-verify-jwt
supabase secrets set OFFER_PROVIDER=generic PROVIDER_NAME="<Anbieter>" PROVIDER_URL="<API-URL>" PROVIDER_API_KEY="<Schlüssel>"
```
Optional: `PROVIDER_FIELD_MAP='{"name":"title","price":"price.value"}'` wenn die Felder des Anbieters anders heißen, `ALLOWED_ORIGIN=https://<du>.github.io` um CORS einzuschränken.

Alternativ können lizenzierte Angebotsdaten per Import-Job in die Tabelle `offers` geschrieben werden – die Funktion liefert sie automatisch aus (nur gültige, regionale zuerst über `plz_prefixes`, z. B. `{20,21,22}` für Hamburg).

Die App ruft automatisch `<Project URL>/functions/v1/offers?plz=…` auf.
