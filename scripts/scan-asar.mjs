/* Prueft den gebauten ASAR-Container auf die kritischen secondmind-Merkmale.
   Aufruf: node scan-asar.mjs <app.asar> <version>
   Beispiel: node scripts/scan-asar.mjs dist/win-unpacked/resources/app.asar 1.0.27
   Exit 0 = alle gruen, sonst Anzahl Fehlschlaege. */
import { readFileSync } from 'fs';

const asar = readFileSync(process.argv[2]);
const s = asar.toString('latin1');   // Umlaute nicht matchbar -> nur ASCII-Marker
const ver = process.argv[3] || '';

const checks = [
  [`APP_VERSION = '${ver}'`, s.includes(`APP_VERSION = '${ver}'`)],
  ['OAuth Loopback (einziges Tor)', s.includes('accounts.google.com')],
  ['Kein GIS-Web-Button', !s.includes('gsi/client') && !s.includes('accounts.google.com/gsi/')],
  ['E2E: KV versiegelt (sealedKv)', s.includes('sealedKv')],
  ['E2E: Settings-Schutz (settingsSealed)', s.includes('settingsSealed')],
  ['Crash-sicheres Journal (adoptJournal)', s.includes('adoptJournal')],
  ['CSP gesetzt', s.includes('Content-Security-Policy')],
  ['Keine Klartext-DEK-Log-Ausgabe', !s.includes('console.log(dek')],
  ['Settings-Feld clientId', s.includes('id="clientId"')],
  ['Label Google Drive verknuepfen', s.includes('Google Drive verkn')],
];

let fail = 0;
for (const [label, ok] of checks) {
  console.log((ok ? 'OK   ' : 'FEHL ') + label);
  if (!ok) fail++;
}
console.log(`\n${checks.length} Pruefungen, ${fail} Fehlschlaege`);
process.exit(fail ? 1 : 0);
