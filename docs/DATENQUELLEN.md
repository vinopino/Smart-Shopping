# Angebotsdaten – geprüfte Optionen (Stand Nov. 2026)

## Ergebnis der Prüfung
- **ALDI, Lidl, EDEKA, REWE, Netto, Kaufland** stellen **keine öffentliche, frei nutzbare Angebots-API** bereit. Ihre Websites/Apps zeigen Prospekte, deren automatisiertes Auslesen (Scraping) in der Regel den Nutzungsbedingungen widerspricht und urheber-/datenbankrechtlich problematisch ist.
- Rechtssicher sind **lizenzierte Prospektdaten-Anbieter** mit Vertrag. Beispiele:
  - **Bonial International** (kaufDA, MeinProspekt) – Prospekt- und Angebotsdaten, B2B-Partnerschaften
  - **Offerista Group** – Shopper-Marketing-Netzwerk mit Prospektdaten (u. a. Partner der DeutschlandCard)
  - **marktguru** – Angebots- und Prospektplattform, B2B-Datenprodukte
  - **Profital** – liefert z. B. digitale Handzettel für die Einkaufslisten-App Bring (Kaufland, Netto u. a.)
- Inoffizielle Scraper-Dienste (z. B. Apify-Actors für kaufDA) existieren, sind aber **nicht empfohlen**, da sie die Rechte der Plattformen/Händler nicht abdecken.

## Was du für eine Live-Anbindung brauchst
1. Anfrage beim Anbieter (Use Case: private/familiäre Einkaufslisten-App, Region Hamburg, 6 Händler).
2. Vom Anbieter: **API-URL, API-Schlüssel, Nutzungslizenz** (Darstellung von Bildern/Preisen erlaubt?), Feldbeschreibung.
3. Schlüssel nur als **Supabase-Secret** hinterlegen (siehe EINRICHTUNG.md), nie im Frontend.
4. Bei abweichendem Format: neuen Adapter in `backend/supabase/functions/offers/index.ts` (`ADAPTERS`) ergänzen.

## Ohne Lizenz nutzbar (in der App umgesetzt)
- **Selbst erfasste Prospektangebote** (Mehr → Datenquellen oder „Angebot aus Prospekt erfassen“): mit Gültigkeitszeitraum, automatisch ausgeblendet nach Ablauf, als Quelle gekennzeichnet.
- **Eigene Preisbeobachtungen** (Preis beim Abhaken / im Preisvergleich erfassen): mit Datum, Grundlage für Verlauf & Vergleich.
- **Filialstandorte** aus OpenStreetMap (ODbL, mit Namensnennung).

## Datenmodell eines Angebots
`marketId, name, brand, image, price, oldPrice, unitPrice, baseUnit, quantityText, category, validFrom, validTo, region, regional, storeName, sourceName, fetchedAt, url, requiresApp`
Ersparnis in % wird aus `price`/`oldPrice` berechnet. Datensätze ohne Name, gültigen Markt oder Preis werden verworfen – es wird nichts ergänzt oder geschätzt.
