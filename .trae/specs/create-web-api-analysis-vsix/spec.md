# VS Code Erweiterung fuer autonome Website- und API-Analyse Spec

## Why
Entwickler und Security-Teams brauchen ein Werkzeug, das Webseiten tiefgehend auf APIs, Endpunkte, Requests, Auth-Muster und clientseitige Integrationen untersucht, ohne dass der Benutzer jeden Schritt manuell steuern muss. Die Erweiterung soll als installierbare VSIX direkt in VS Code nutzbar sein und aus agentischen Chat-Workflows heraus eine gruendliche, autonome Analyse ausloesen koennen.

## What Changes
- Bereitstellung einer installierbaren VS Code Extension als VSIX fuer die Analyse kompletter Webseiten.
- Hinzufuegen eines promptbasierten Startpfads, damit ein Benutzer oder Agent mit einer Eingabe wie "Analysiere diese Webseite [URL] auf alle APIs, Endpunkte usw" eine Analyse starten kann.
- Hinzufuegen einer autonomen Crawl- und Browser-Analyse, die interne Seiten, Assets, JavaScript-Bundles und Laufzeit-Netzwerkverkehr untersucht.
- Hinzufuegen einer Discovery-Pipeline fuer REST-Endpunkte, GraphQL, WebSockets, Form-Ziele, statische Konfigurationen und aus dem Frontend rekonstruierbare API-Hinweise.
- Hinzufuegen einer Skriptgenerierung fuer reproduzierbare Requests und weitere Analysen, z. B. `curl`, `fetch` und Browser-/Playwright-Skripte.
- Hinzufuegen eines strukturierten Ergebnisberichts mit Belegen, Fundstellen, Risiko-/Relevanzhinweisen und exportierbaren Artefakten.
- Hinzufuegen von Konfiguration fuer Analyse-Tiefe, Domain-Grenzen, Timeouts, Rate Limits und Artefakt-Speicherorte.

## Impact
- Affected specs: VS Code Extension Packaging, Agent Invocation, Website Crawling, API Discovery, Script Generation, Reporting, Configuration
- Affected code: `package.json` der Extension, Command- und Chat-Integration, Crawl-/Analyse-Engine, Netzwerk-/Bundle-Parser, Artefakt-Writer, Ergebnisansicht, Build- und Packaging-Pipeline

## ADDED Requirements
### Requirement: Promptbasierter Start aus VS Code
Das System SHALL eine Analyse aus einer natuerlichen Spracheingabe mit URL starten koennen, sodass ein Benutzer oder Agent den Analyseauftrag direkt aus einem chat- oder kommandobasierten VS-Code-Workflow ausloesen kann.

#### Scenario: Analyseauftrag mit URL wird erkannt
- **WHEN** ein Benutzer oder Agent eine Eingabe wie "Analysiere diese Webseite https://example.com auf alle APIs, Endpunkte usw" an die Erweiterung uebergibt
- **THEN** startet das System einen neuen Analyseauftrag fuer die angegebene URL
- **AND** validiert die URL und die minimal notwendigen Analyseparameter
- **AND** zeigt dem aufrufenden Kontext an, dass die Analyse autonom laeuft

### Requirement: Autonomer Website-Crawl
Das System SHALL die Ziel-Webseite autonom untersuchen, interne Navigationspfade verfolgen und waehrend der Analyse HTML, JavaScript, Netzwerkverkehr und weitere relevante Artefakte erfassen.

#### Scenario: Interne Seiten werden vollstaendig genug untersucht
- **WHEN** ein Analyseauftrag gestartet wurde
- **THEN** besucht das System die Startseite und weitere interne Seiten innerhalb konfigurierbarer Grenzen
- **AND** erfasst aus Seiteninhalt, Skripten und Laufzeitinteraktionen die fuer API-Discovery relevanten Informationen
- **AND** protokolliert besuchte Seiten, Weiterleitungen, Fehler und ausgeschlossene Ziele

### Requirement: Tiefgehende API- und Endpoint-Discovery
Das System SHALL erkannte APIs, Endpunkte und Kommunikationskanaele aus statischer und dynamischer Analyse zusammenfuehren.

#### Scenario: REST-, GraphQL- und Echtzeit-Endpunkte werden erkannt
- **WHEN** die Analyse HTTP-Aufrufe, JavaScript-Konfigurationen oder eingebettete Hinweise findet
- **THEN** extrahiert das System bekannte oder vermutete Endpunkte inklusive Methode, Pfad, Host, Query-Parametern und Payload-Hinweisen
- **AND** kennzeichnet Funde als REST, GraphQL, WebSocket, SSE, Formularziel oder sonstige Schnittstelle
- **AND** speichert fuer jeden Fund Belege wie Request-Quelle, Dateipfad, Script-Snippet oder beobachteten Netzwerkverkehr

### Requirement: Rekonstruierbare Analyse-Skripte
Das System SHALL reproduzierbare Skripte und Request-Beispiele erzeugen koennen, damit gefundene Endpunkte weiter untersucht oder validiert werden koennen.

#### Scenario: Artefakte fuer Weiterarbeit werden geschrieben
- **WHEN** ein oder mehrere relevante Endpunkte erkannt wurden
- **THEN** schreibt das System fuer geeignete Funde Skripte oder Snippets in den Workspace oder einen konfigurierten Ausgabeordner
- **AND** ordnet die Artefakte dem jeweiligen Endpunkt oder Analysebereich zu
- **AND** dokumentiert Annahmen, Platzhalter und fehlende Authentifizierungsdaten klar

### Requirement: Strukturierter Ergebnisbericht
Das System SHALL die Analyse in einer fuer Menschen und Agenten nutzbaren Form zusammenfassen.

#### Scenario: Bericht enthaelt priorisierte und belegte Ergebnisse
- **WHEN** ein Analyseauftrag abgeschlossen oder zwischengespeichert wird
- **THEN** erzeugt das System einen strukturierten Bericht mit zusammengefassten APIs, Endpunkten, Auth-Hinweisen, Technologien, Seitenabdeckung und offenen Unsicherheiten
- **AND** verlinkt jeder Berichtseintrag auf seine Belege und erzeugten Artefakte
- **AND** hebt besonders relevante oder riskante Funde sichtbar hervor

### Requirement: Installierbare VSIX und konfigurierbare Ausfuehrung
Das System SHALL als VSIX paketierbar und lokal in VS Code installierbar sein.

#### Scenario: Erweiterung wird installiert und konfiguriert
- **WHEN** die Erweiterung als VSIX installiert wurde
- **THEN** stehen die Analysefunktionen, Einstellungen und Ausgabeorte in VS Code zur Verfuegung
- **AND** kann ein Benutzer Analysegrenzen wie Tiefe, Domain-Scope, Timeouts und Parallelitaet konfigurieren

## MODIFIED Requirements
- Keine vorhandenen Anforderungen werden in diesem Change geaendert.

## REMOVED Requirements
- Keine vorhandenen Anforderungen werden in diesem Change entfernt.
