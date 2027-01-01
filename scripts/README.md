# scripts

- `scan-asar.mjs <app.asar> <version> [Label=marker,…]` – prüft den Windows-ASAR-Container auf kritische Merkmale (Exit 1 bei Fehlschlag); `Label=!marker` prüft, dass ein Marker fehlt.
- `sync-app.mjs <anderes-repo> [--check]` – spiegelt `app/` in das Schwester-Repo (ohne `js/cap/`).
- Beispiel: `node scripts/scan-asar.mjs dist/win-unpacked/resources/app.asar 1.0.28`
