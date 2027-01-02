/* secondmind – views/settings.js
   Einstellungen (renderSettings, bindSettings). */

import * as db from '../db.js';
import * as S from '../sheets.js';
import * as sync from '../sync.js';
import * as gemini from '../gemini.js';
import * as C from '../crypto.js';
import { esc, fmtRel, haptic, APP_VERSION } from '../util.js';
import { platform } from '../bridge.js';

const view = () => document.getElementById('view');

/* ============================================================
   Einstellungen
   ============================================================ */

export function renderSettings() {
  const info = sync.syncInfo();
  const st = sync.status;
  const s = db.state.settings;
  const stats = db.stats();
  const schluesselGesichert = !!db.getSetting('keyBackupDone');   // D.6 Warnbadge
  const verschluesselt = C.hasKey();

  const dotCls = st.state === 'ok' ? 'ok' : (st.state === 'error' || st.state === 'expired') ? 'err'
    : st.state === 'syncing' ? 'busy' : '';
  const statusText = st.state === 'syncing' ? 'Synchronisiere …'
    : st.state === 'ok' ? `Synchronisiert · ${fmtRel(st.lastSync)}`
    : st.state === 'offline' ? 'Offline – Änderungen bleiben lokal gespeichert'
    : st.state === 'error' ? (st.message || 'Fehler beim Synchronisieren')
    : st.state === 'expired' ? 'Verbindung abgelaufen'
    : st.state === 'disconnected' ? 'Nicht verbunden'
    : 'Bereit';

  const html = `
    <div class="view-title">Einstellungen</div>

    <div class="settings-group">
      <div class="grp-label">Google Drive</div>

      ${info.expired ? `
      <button class="banner warn" data-act="reconnect">
        <span class="banner-ico" aria-hidden="true">⚠️</span>
        <span class="banner-text">Verbindung abgelaufen – erneut verknüpfen</span>
        <span class="chev" aria-hidden="true">›</span>
      </button>` : ''}

      <div class="status-line"><span class="dot ${dotCls}"></span><span>${esc(statusText)}</span></div>

      ${info.connected ? `
      <div class="row identity-row">
        ${info.picture
          ? `<img class="avatar" src="${esc(info.picture)}" alt="" referrerpolicy="no-referrer">`
          : '<span class="avatar fallback" aria-hidden="true">👤</span>'}
        <span class="identity-text">
          <span class="r-label">${esc(info.name || info.account || 'Google-Konto')}</span>
          <span class="r-note">${esc(info.account || '')}</span>
        </span>
      </div>` : `
      <div class="row">
        <span class="r-label">Modus</span>
        <span class="r-value">${esc(info.syncMode === 'google' ? 'Drive-Sync' : 'Nur lokal')}</span>
      </div>`}
      <div class="row" style="flex-direction:column;align-items:stretch;gap:8px">
        <span class="r-label">OAuth Client-ID</span>
        <input class="text-in" id="clientId" placeholder="….apps.googleusercontent.com" value="${esc(s.clientId)}" spellcheck="false" autocapitalize="off">
        <span class="r-note">Typ „Desktop-App“ in der Google Cloud Console erstellen und die Drive-API aktivieren. Jeder Nutzer trägt seine eigene ID ein – alle Geräte eines Nutzers nutzen dieselbe ID.</span>
      </div>
      <div class="row" style="flex-direction:column;align-items:stretch;gap:9px">
        <span class="r-label">Zugriffsumfang</span>
        <div class="seg" data-seg="scopeMode">
          <button class="${s.scopeMode !== 'full' ? 'on' : ''}" data-val="file">Nur secondmind-Dateien</button>
          <button class="${s.scopeMode === 'full' ? 'on' : ''}" data-val="full">Voller Drive-Zugriff</button>
        </div>
        <span class="r-note">Standard greift nur auf den Ordner „secondmind“ zu. Wechsle auf Erweitert, wenn sich Geräte gegenseitig die Dateien nicht sehen.</span>
      </div>
      <button class="row tappable" data-act="${info.connected ? 'disconnect' : 'connect'}">
        <span class="r-label" style="color:var(--accent)">${info.connected ? 'Verbindung trennen' : 'Google Drive verknüpfen'}</span>
        <span class="chev">›</span>
      </button>
      <div class="row"><span class="r-note">${info.connected
        ? `Verbunden mit ${esc(info.account || 'Google-Konto')}. Ein weiteres Gerät: dieselbe Client-ID eintragen und mit demselben Konto anmelden.`
        : 'Jeder Nutzer verbindet sein eigenes Google-Konto. Alle Geräte eines Nutzers teilen sich die Daten über den Drive-Ordner „secondmind“.'}</span></div>
      <button class="row tappable" data-act="sync-now">
        <span class="r-label">Jetzt synchronisieren</span>
        <span class="chev">›</span>
      </button>
      <div class="row" style="flex-direction:column;align-items:stretch;gap:9px">
        <span class="r-label">Sync-Intervall</span>
        <div class="seg" data-seg="syncInterval">
          ${[[30, '30 s'], [60, '60 s'], [120, '2 Min'], [300, '5 Min']].map(([v, l]) =>
            `<button class="${Number(s.syncInterval) === v ? 'on' : ''}" data-val="${v}">${l}</button>`).join('')}
        </div>
        <span class="r-note">Änderungen werden automatisch gepusht und zusätzlich im ${Number(s.syncInterval)}-Sekunden-Takt abgeglichen.</span>
      </div>
    </div>

    <div class="settings-group">
      <div class="grp-label">Schlüssel &amp; Verschlüsselung</div>
      <div class="status-line">
        <span class="dot ${verschluesselt && schluesselGesichert ? 'ok' : 'err'}"></span>
        <span>${!verschluesselt
          ? 'Verschlüsselung nicht verfügbar – Inhalt liegt unverschlüsselt vor'
          : schluesselGesichert
            ? 'Inhalte sind verschlüsselt, der Schlüssel ist gesichert'
            : 'Inhalte sind verschlüsselt – Schlüssel noch nicht gesichert'}</span>
      </div>
      <button class="row tappable" data-act="goto-keys">
        <span class="r-label" style="color:var(--accent)">Schlüssel sichern &amp; Gerät verbinden</span>
        <span class="chev">›</span>
      </button>
      <div class="row"><span class="r-note">Der Schlüssel liegt nur auf deinen Geräten. Google sieht in Drive ausschließlich Chiffretext.</span></div>
    </div>

    <div class="settings-group">
      <div class="grp-label">Verhalten</div>
      <button class="row tappable" data-toggle="memoryEnabled">
        <span class="r-label">Memory nutzen</span>
        <span class="switch ${s.memoryEnabled ? 'on' : ''}"></span>
      </button>
      <button class="row tappable" data-toggle="calendarEnabled">
        <span class="r-label">Kalender nutzen</span>
        <span class="switch ${s.calendarEnabled ? 'on' : ''}"></span>
      </button>
      <button class="row tappable" data-toggle="confirmDelete">
        <span class="r-label">Vor dem Löschen fragen</span>
        <span class="switch ${s.confirmDelete ? 'on' : ''}"></span>
      </button>
      <button class="row tappable" data-toggle="showDone">
        <span class="r-label">Historie in Listen anzeigen</span>
        <span class="switch ${s.showDone ? 'on' : ''}"></span>
      </button>
    </div>

    <div class="settings-group">
      <div class="grp-label">Darstellung</div>
      <div class="row" style="flex-direction:column;align-items:stretch;gap:9px">
        <span class="r-label">Design</span>
        <div class="seg" data-seg="theme">
          <button class="${s.theme === 'auto' ? 'on' : ''}" data-val="auto">Auto</button>
          <button class="${s.theme === 'light' ? 'on' : ''}" data-val="light">Hell</button>
          <button class="${s.theme === 'dark' ? 'on' : ''}" data-val="dark">Dunkel</button>
        </div>
      </div>
    </div>

    <div class="settings-group">
      <div class="grp-label">Gemini KI (optional)</div>
      <button class="row tappable" data-toggle="geminiEnabled">
        <span class="r-label">Gemini-Integration aktivieren</span>
        <span class="switch ${s.geminiEnabled ? 'on' : ''}"></span>
      </button>
      ${s.geminiEnabled ? `
      <div class="row" style="flex-direction:column;align-items:stretch;gap:8px">
        <span class="r-label">API-Key</span>
        <input class="text-in" id="geminiApiKey" type="password" placeholder="AIza…" value="${esc(s.geminiApiKey)}" spellcheck="false" autocapitalize="off" autocomplete="off">
        <span class="r-note">Im Google AI Studio unter „API keys“ anlegen. Der Schlüssel bleibt auf deinen Geräten und wird nur für die Anfragen genutzt.</span>
      </div>
      <div class="row" style="flex-direction:column;align-items:stretch;gap:8px">
        <span class="r-label">Modell</span>
        <select class="text-in" id="geminiModel">
          ${gemini.GEMINI_MODELS.map((m) => `<option value="${m.v}"${m.v === gemini.currentModel() ? ' selected' : ''}>${esc(m.l)}</option>`).join('')}
        </select>
        <span class="r-note">Das Modell bestimmt Tempo und Stärke der Antworten – direkt von Google, ohne Zwischenserver.</span>
      </div>
      <div class="row" style="flex-direction:column;align-items:stretch;gap:9px">
        <span class="r-label">Zugriff auf deine Inhalte</span>
        <div class="seg" data-seg="geminiMode">
          <button class="${s.geminiMode !== 'full' ? 'on' : ''}" data-val="custom">Nur exponierte</button>
          <button class="${s.geminiMode === 'full' ? 'on' : ''}" data-val="full">Alle Einträge</button>
        </div>
        <span class="r-note">${esc(gemini.exposureSummary())} Im benutzerdefinierten Modus gibt es pro Karte einen Gemini-Button neben dem Pin.</span>
      </div>
      <button class="row tappable" data-act="gemini-chat">
        <span class="r-label" style="color:var(--accent)">Mit Gemini chatten</span>
        <span class="chev">›</span>
      </button>
      <div class="row"><span class="r-note">Anfragen gehen direkt von hier zu Google. Gesendet werden nur die Inhalte laut Zugriffseinstellung – alles andere bleibt auf deinen Geräten.</span></div>` : ''}
    </div>

    <div class="settings-group">
      <div class="grp-label">Daten</div>
      <button class="row tappable" data-act="export">
        <span class="r-label">Daten exportieren (JSON)</span>
        <span class="chev">›</span>
      </button>
      <button class="row tappable" data-act="import">
        <span class="r-label">Daten importieren</span>
        <span class="chev">›</span>
      </button>
      <button class="row tappable destructive" data-act="wipe">
        <span class="r-label">Alle Daten auf diesem Gerät löschen</span>
      </button>
      <input type="file" id="importPicker" accept="application/json" hidden>
    </div>

    <div class="settings-group">
      <div class="grp-label">Über</div>
      <div class="row"><span class="r-label">Notizen</span><span class="r-value">${stats.notes}</span></div>
      <div class="row"><span class="r-label">Listen</span><span class="r-value">${stats.lists}</span></div>
      <div class="row"><span class="r-label">Offene Punkte</span><span class="r-value">${stats.open}</span></div>
      <div class="row"><span class="r-label">Archiv / Memory</span><span class="r-value">${stats.archived} / ${stats.memory}</span></div>
      <div class="row"><span class="r-label">Plattform</span><span class="r-value">${esc(info.platform)}</span></div>
      <div class="row"><span class="r-label">Version</span><span class="r-value">${APP_VERSION}</span></div>
      ${platform !== 'web' ? `
      <button class="row tappable" data-act="check-update">
        <span class="r-label">Nach Updates suchen</span>
        <span class="chev">›</span>
      </button>
      <div class="row"><span class="r-note">secondmind prüft alle 30 Minuten nach neuen Versionen und fragt, ob direkt aktualisiert werden soll. Einträge, Einstellungen und Drive-Verknüpfung bleiben dabei erhalten.</span></div>` : ''}
    </div>
  `;

  view().innerHTML = html;
  bindSettings();
}

function bindSettings() {
  const v = view();
  const cid = v.querySelector('#clientId');
  cid.addEventListener('input', () => db.setSetting('clientId', cid.value.trim()));
  cid.addEventListener('blur', () => db.setSetting('clientId', cid.value.trim()));

  v.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.toggle;
      db.setSetting(key, !db.getSetting(key));
      btn.querySelector('.switch').classList.toggle('on');
      haptic(6);
      if (key === 'geminiEnabled') renderSettings();   // Felder ein-/ausblenden
    });
  });

  const gkey = v.querySelector('#geminiApiKey');
  if (gkey) {
    gkey.addEventListener('input', () => db.setSetting('geminiApiKey', gkey.value.trim()));
    gkey.addEventListener('blur', () => db.setSetting('geminiApiKey', gkey.value.trim()));
  }

  const gsel = v.querySelector('#geminiModel');
  if (gsel) {
    gsel.addEventListener('change', () => {
      db.setSetting('geminiModel', gsel.value);
      haptic(6);
    });
  }

  v.querySelectorAll('[data-seg]').forEach((seg) => {
    seg.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        const key = seg.dataset.seg;
        let val = b.dataset.val;
        if (key === 'syncInterval') val = Number(val);
        db.setSetting(key, val);
        seg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        haptic(6);
        if (key === 'theme') applyTheme(val);
        if (key === 'syncInterval') sync.startSync();
        if (key === 'geminiMode') renderSettings();    // Hinweisstext aktualisieren
      });
    });
  });

  v.querySelector('#importPicker').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const raw = Array.isArray(data) ? data : data.records;
      if (!Array.isArray(raw)) throw new Error('Unbekanntes Format');

      // Einstellungen (inkl. Client-ID) validiert übernehmen – praktisch für ein neues Gerät
      const ns = db.importSettings(!Array.isArray(data) ? data.settings : null);
      if (!Array.isArray(data) && data.settings && typeof data.settings === 'object') {
        if (ns.applied && data.settings.theme) applyTheme(data.settings.theme);
        if (ns.applied && data.settings.syncInterval) sync.startSync();
      }

      // Nur gültige Sätze übernehmen; der Rest wird übersprungen und gemeldet.
      const recs = raw.filter((r) => db.isImportableRecord(r));
      const skipped = raw.length - recs.length;
      db.mergeRecords(recs.map((r) => ({ ...r, updatedAt: r.updatedAt || Date.now(), dirty: 1 })));

      const teile = [`${recs.length} Datensätze importiert`];
      if (skipped) teile.push(`${skipped} übersprungen (ungültig)`);
      if (ns.applied) teile.push(`${ns.applied} Einstellungen`);
      S.toast(teile.join(', '));
      sync.syncNow();
    } catch (err) {
      S.toast('Import fehlgeschlagen: ' + err.message, { type: 'error' });
    }
    e.target.value = '';
  });
}

export { applyTheme } from './settings-theme.js';
