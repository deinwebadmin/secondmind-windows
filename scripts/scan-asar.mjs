/* Prueft den gebauten ASAR-Container auf die kritischen secondmind-Merkmale.
   Aufruf: node scan-asar.mjs <app.asar> <version> [Label=marker,Label2=!marker2,...]
   Beispiel: node scripts/scan-asar.mjs dist/win-unpacked/resources/app.asar 1.0.27
   Markliste optional per Argument oder Umgebungsvariable SCAN_MARKERS:
   "Label=text" -> text muss enthalten sein, "Label=!text" -> text darf nicht vorkommen.
   Exit 0 = alle gruen, sonst 1. */
import { readFileSync } from 'fs';

const asar = readFileSync(process.argv[2]);
const s = asar.toString('latin1');   // Umlaute nicht matchbar -> nur ASCII-Marker
const ver = process.argv[3] || '';
const extraMarks = process.argv[4] || process.env.SCAN_MARKERS || '';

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
  ['OAuth: Fehlertexte (fmtAuthError)', s.includes('fmtAuthError')],
  ['OAuth: Client-ID-Sheet (openClientIdSheet)', s.includes('openClientIdSheet')],
  ['Pairing: smk1-Praefix', s.includes('smk1:')],
  ['Pairing: smp1-Praefix', s.includes('smp1:')],
];

// Zusaetzliche Markierungen aus der Markliste (Label=text bzw. Label=!text)
for (const part of extraMarks.split(',').map((x) => x.trim()).filter(Boolean)) {
  const i = part.indexOf('=');
  if (i < 1) { checks.push(['Ungueltige Markierung: ' + part, false]); continue; }
  const label = part.slice(0, i).trim();
  let needle = part.slice(i + 1).trim();
  let want = true;
  if (needle.startsWith('!')) { want = false; needle = needle.slice(1); }
  checks.push(['Marke: ' + label, s.includes(needle) === want]);
}

let fail = 0;
for (const [label, ok] of checks) {
  console.log((ok ? 'OK   ' : 'FEHL ') + label);
  if (!ok) fail++;
}
console.log(`\n${checks.length} Pruefungen, ${fail} Fehlschlaege`);
process.exit(fail ? 1 : 0);
