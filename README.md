# Website API Analysis

Grundlage fuer eine installierbare VS Code Extension, die eine Website- und API-Analyse ueber einen Prompt oder eine direkte URL startet.

## Verfuegbare Funktionen

- Command Palette: `Website API Analysis: Website/API-Analyse starten`
- Command Palette: `Website API Analysis: Letzten Analysebericht oeffnen`
- Erkennt URLs direkt aus einer natuerlichen Spracheingabe
- Validiert die Ziel-URL und die wichtigsten Konfigurationen
- Protokolliert den vorbereiteten Analyseauftrag im Output-Channel `Website API Analysis`
- Zeigt waehrend der Analyse Fortschritt fuer Seiten, Queue, Skripte und Assets an
- Schreibt nach Abschluss einen strukturierten Bericht fuer Menschen und Agenten:
  - `report.md` als menschenlesbare Zusammenfassung
  - `report.agent.json` als kompakte, maschinenlesbare Zusammenfassung
  - `report.json` als vollstaendiger Analyse-Dump
- Hebt Warnungen, Analyseabdeckung, Unsicherheiten und empfohlene Folgeaktionen sichtbar hervor

## Entwicklung

```bash
npm install
npm run compile
npm run package
```

## Einstellungen

- `websiteApiAnalysis.scopeMode`
- `websiteApiAnalysis.scopeAllowlist`
- `websiteApiAnalysis.maxCrawlDepth`
- `websiteApiAnalysis.maxPages`
- `websiteApiAnalysis.analysisTimeoutMs`
- `websiteApiAnalysis.requestTimeoutMs`
- `websiteApiAnalysis.artifactOutputMode`
- `websiteApiAnalysis.artifactOutputDirectory`
