/* secondmind – views/io.js
   Gemeinsame Bausteine: emptyState, exportData. */

import * as db from '../db.js';
import * as S from '../sheets.js';
import { esc, download } from '../util.js';

export function emptyState(icon, title, sub, extra = '') {
  return `<div class="empty">
    <div class="e-ico">${icon}</div>
    <div class="e-title">${esc(title)}</div>
    <div class="e-sub">${esc(sub)}</div>
    ${extra}
  </div>`;
}

export function exportData() {
  // E.3: Hinweis auf Klartext vor dem Export. Tokens, DEK und Passwörter
  // sind nie Teil des Payloads.
  S.confirm({
    title: 'Daten exportieren?',
    text: 'Der Export enthält alle Notizen, To-Dos und Einstellungen im Klartext (unverschlüsselt) – '
      + 'auch deinen Gemini-API-Key, falls hinterlegt. Anmelde-Tokens, Geräteschlüssel und '
      + 'Pairing-Daten sind nie enthalten. Die Datei reicht für eine vollständige Wiederherstellung.',
    confirmLabel: 'Exportieren',
    cancelLabel: 'Abbrechen',
    danger: false,
  }).then((ok) => {
    if (!ok) return;
    const payload = {
      app: 'secondmind',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: { ...db.state.settings },     // Client-ID & Einstellungen übernehmen
      records: [...db.state.records.values()],
    };
    download(`secondmind-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
    S.toast('Export erstellt');
  });
}
