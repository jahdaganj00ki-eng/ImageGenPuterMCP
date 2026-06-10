# Tasks

- [x] Task 1: VSIX-Grundlage und Startpfad definieren
  - [x] SubTask 1.1: Extension-Manifest, Befehle und Build-/Packaging-Grundlage fuer eine installierbare VSIX anlegen
  - [x] SubTask 1.2: Den Analyse-Startpfad fuer natuerliche Spracheingaben mit URL festlegen
  - [x] SubTask 1.3: Konfigurierbare Einstellungen fuer Scope, Tiefe, Timeouts und Ausgabe definieren

- [x] Task 2: Autonome Crawl- und Browser-Analyse implementieren
  - [x] SubTask 2.1: Analyseauftrag, Queueing und Fortschrittsstatus modellieren
  - [x] SubTask 2.2: Interne Seiten innerhalb eines konfigurierbaren Scopes crawlen
  - [x] SubTask 2.3: HTML, Skripte, Assets und Laufzeit-Netzwerkverkehr erfassen

- [x] Task 3: API-, Endpoint- und Technologie-Discovery aufbauen
  - [x] SubTask 3.1: REST-, GraphQL-, WebSocket-, SSE- und Formularziele erkennen
  - [x] SubTask 3.2: JavaScript-Bundles und Konfigurationsquellen nach API-Hinweisen analysieren
  - [x] SubTask 3.3: Funde mit Belegen, Kategorien und Relevanz zusammenfuehren

- [x] Task 4: Skript- und Artefakt-Generierung liefern
  - [x] SubTask 4.1: Reproduzierbare `curl`- und `fetch`-Beispiele erzeugen
  - [x] SubTask 4.2: Bei komplexeren Flows Browser-/Playwright-Skripte erzeugen
  - [x] SubTask 4.3: Artefakte strukturiert im Workspace oder Ausgabeordner ablegen

- [x] Task 5: Bericht, Sichtbarkeit und Bedienung in VS Code fertigstellen
  - [x] SubTask 5.1: Einen strukturierten Ergebnisbericht fuer Menschen und Agenten erzeugen
  - [x] SubTask 5.2: Fortschritt, Warnungen, Fehler und Analyseabdeckung sichtbar machen
  - [x] SubTask 5.3: Relevante Funde, Unsicherheiten und Folgeaktionen klar hervorheben

- [ ] Task 6: Validierung, Packaging und Qualitaet absichern
  - [ ] SubTask 6.1: Kernlogik mit fokussierten Tests oder reproduzierbaren Verifikationen absichern
  - [ ] SubTask 6.2: VSIX-Build pruefen und Installierbarkeit validieren
  - [ ] SubTask 6.3: Beispiel-Analyse gegen eine Testseite oder Demo-Seite erfolgreich durchlaufen lassen

# Task Dependencies
- Task 2 depends on Task 1
- Task 3 depends on Task 2
- Task 4 depends on Task 3
- Task 5 depends on Task 2
- Task 6 depends on Task 3, Task 4 and Task 5
