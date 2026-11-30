# SMART SHOPPING

Intelligente Familien-Einkaufsliste mit aktuellen Supermarktangeboten (ALDI, Lidl, EDEKA, REWE, Netto, Kaufland), Preisvergleich und Echtzeit-Synchronisierung – optimiert für iPhone, iPad und Desktop, installierbar als PWA.

**Kein Build-Prozess nötig** (HTML/CSS/JavaScript-ES-Module). Läuft direkt auf GitHub Pages, Netlify oder jedem statischen Webspace – ideal ohne Mac.

## Funktionsumfang

| Bereich | Status |
|---|---|
| Dashboard (Begrüßung, Region, Suche, offene Artikel, Top-Angebote, Angebote des Tages, besonders günstig, Ersparnis, 6 Märkte) | ✅ |
| Angebotsseiten je Markt, Produktkarten, 10 Kategorien-Filter, Sortierung (Rabatt/Preis/Grundpreis/Ablauf), Region, Lieblingsangebote | ✅ |
| Abgelaufene Angebote verschwinden automatisch | ✅ |
| Einkaufsliste: Schnelleingabe („2 Milch“), Menge, Einheit, Kategorie, Notiz, Favoriten, Gruppierung nach Markt/Kategorie, „Nicht zugeordnet“ | ✅ |
| Hinweis auf günstigeren Markt + Zuordnung mit einem Tipp | ✅ |
| Preisvergleich über alle 6 Märkte, Grundpreis €/kg bzw. €/l, günstigster markiert, Differenzen | ✅ |
| Familie: Gruppe erstellen, Einladungslink, gemeinsame Listen, Echtzeit-Sync, wer hinzugefügt/gekauft hat, gemeinsame Favoriten, mehrere Listen, umbenennen | ✅ (Supabase nötig) |
| Einkaufsroute: Märkte, Anzahl, Kosten, Ersparnis, Karte mit echten Filialen (OpenStreetMap), Route | ✅ |
| Budget mit Warnung, Verlauf mit früheren Preisen, Favoriten, wiederkehrende Produkte, intelligente Vorschläge, Benachrichtigungen | ✅ |
| PWA (Offline-App-Shell, Home-Bildschirm-Icon) | ✅ |

## Angebotsdaten

**EDEKA (dein Markt):** live von edeka.de über die Netlify-Funktion. Weitere Märkte folgen als eigene Adapter in `netlify/functions/lib/`.

Die sechs Händler bieten **keine öffentliche Angebots-API**. Aktuelle Prospektdaten gibt es rechtssicher nur über **lizenzierte Datenanbieter** mit Partnervertrag (siehe `docs/DATENQUELLEN.md`). Die App enthält deshalb **keine Demo-Angebote**. Solange keine Quelle verbunden ist, zeigt sie das transparent an. Bis dahin können du und deine Familie Angebote **aus einem echten Prospekt selbst erfassen** (gekennzeichnet als „Selbst erfasst“, mit Ablaufdatum) und gezahlte Preise speichern – beides fließt in den Preisvergleich ein.

## Projektstruktur

```
index.html, manifest.webmanifest, sw.js   PWA-Grundgerüst
css/app.css                               Designsystem (Waldgrün, Creme, Orange)
js/app.js                                 Start, Router, Navigation
js/core/      config, util, db (IndexedDB), store (Zustand), smart (Vorschläge)
js/offers/    sources (austauschbare Datenquellen), service (Laden/Cache/Ablauf), pricing (Vergleich)
js/sync/      supabase.js (Auth, Familie, Echtzeit, Offline-Warteschlange)
js/ui/        components, forms (Bottom-Sheets)
js/views/     dashboard, offers, list, compare, family, route, more
backend/supabase/schema.sql               Datenbank + Row Level Security + RPCs
backend/supabase/functions/offers/        Edge Function für Angebotsdaten (Anbieter-Adapter)
docs/                                     Einrichtung & Datenquellen
```

## Veröffentlichen auf Netlify (nötig für Live-Angebote)

Die Angebote werden von einer kleinen Netlify-Funktion (`netlify/functions/offers.mjs`) serverseitig von edeka.de gelesen – der Browser darf fremde Seiten nicht direkt abrufen.

1. Neues GitHub-Repository anlegen, den **Inhalt** dieses Ordners hochladen.
2. Netlify → *Add new site → Import an existing project → GitHub* → Repository wählen. Build-Einstellungen leer lassen (kommen aus `netlify.toml`) → *Deploy*.
3. Seite in Safari öffnen → Teilen → **Zum Home-Bildschirm**.
4. Test der Funktion: `https://<deine-seite>.netlify.app/api/offers?edeka=213207&debug=1`

Die EDEKA-Markt-ID ist auf **213207 (EDEKA Stöver, Traberweg 1)** voreingestellt und unter *Mehr → Datenquellen & Backend* änderbar. Antworten werden im Netlify-CDN ca. 1 Stunde zwischengespeichert, damit edeka.de nur selten abgerufen wird.

Hinweis: Das automatische Auslesen ist nur für die private Nutzung gedacht; die App nicht öffentlich verbreiten. GitHub Pages allein reicht nur ohne Live-Angebote.

## Familienfunktion einrichten (einmalig, ca. 10 Min.)

Siehe `docs/EINRICHTUNG.md`.
