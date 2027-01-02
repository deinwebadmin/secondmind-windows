/* secondmind – views/keyscreen.js
   Schluessel & Geraete (Schluessel sichern, Pairing). */

import * as db from '../db.js';
import * as S from '../sheets.js';
import * as C from '../crypto.js';
import * as P from '../pairing.js';
import { esc } from '../util.js';

const view = () => document.getElementById('view');

/* ============================================================
   Schlüssel & Geräte (D.5 Pairing, D.6 Sicherung)
   ============================================================ */

const keyBox = (sel) => view().querySelector(sel);

function setLine(sel, html) {
  const el = keyBox(sel);
  if (!el) return;
  el.innerHTML = html || '';
  el.hidden = !html;          // Attribut, nicht Klasse (siehe styles.css [hidden])
}

function sasHtml(sas) {
  if (!sas) return '';
  return `<div class="sas">
    <div class="sas-label">Sicherheitscode</div>
    <div class="sas-code">${esc(sas)}</div>
    <div class="sas-sub">Prüfe, ob das andere Gerät denselben Code zeigt. Stimmen sie nicht überein, breche ab.</div>
  </div>`;
}

export function renderKeyScreen() {
  const done = !!db.getSetting('keyBackupDone');
  const mitLan = P.isLanReceiver();

  view().innerHTML = `
    <div class="view-title">Schlüssel &amp; Geräte</div>

    <div class="key-card ${done ? '' : 'need'}">
      <div class="key-badge" aria-hidden="true">${done ? '✅' : '⚠️'}</div>
      <div class="key-title">${done ? 'Schlüssel gesichert' : 'Schlüssel noch nicht gesichert'}</div>
      <div class="key-sub">
        Deine Inhalte sind auf diesem Gerät mit einem 256-Bit-Schlüssel verschlüsselt.
        Ohne Sicherung sind sie weg, wenn das Gerät verloren geht – secondmind hat
        keine Kopie und kann sie nicht wiederherstellen.
      </div>
      <div class="key-fp">Fingerprint <code id="fpText">…</code></div>
      <button class="btn" data-act="k-export">Schlüssel als .smkey-Datei sichern</button>
      ${done ? '' : '<button class="btn secondary" data-act="k-secured">Schlüssel ist anderweitig gesichert</button>'}
      <div class="key-note">
        Die Sicherungsdatei niemals über Google Drive, E-Mail oder einen Messenger
        verschicken: Wer sie besitzt, kann alle Inhalte lesen.
      </div>
    </div>

    <div class="settings-group">
      <div class="grp-label">Schlüssel an ein anderes Gerät geben</div>
      <div class="grp-hint">
        Du hältst hier den Schlüssel, das andere Gerät ist neu.
        Gerät ohne Kamera zeigt den Code, Gerät mit Kamera scannt.
      </div>
      <div class="key-actions">
        <button class="btn secondary" data-act="k-showqr">QR-Code anzeigen</button>
        <button class="btn secondary" data-act="k-lansend">Über Netzwerk senden</button>
      </div>
      <div id="kQr" class="qr-box"></div>
      <div id="kSend" class="status-line" hidden></div>
    </div>

    <div class="settings-group">
      <div class="grp-label">Schlüssel von einem Gerät übernehmen</div>
      <div class="grp-hint">
        Dieses Gerät ist neu. Das Gerät <b>mit</b> dem Schlüssel zeigt den QR-Code.
        ${mitLan ? 'Über Netzwerk zeigt dieser Rechner den Code und wartet auf die Übergabe.' : ''}
      </div>
      <div class="key-actions">
        <button class="btn secondary" data-act="k-scan">QR-Code scannen</button>
        ${mitLan ? '<button class="btn secondary" data-act="k-lanoffer">Über Netzwerk (QR anzeigen)</button>' : ''}
        <button class="btn secondary" data-act="k-import">.smkey-Datei öffnen</button>
      </div>
      <div id="kQr2" class="qr-box"></div>
      <div id="kPair" class="status-line" hidden></div>
      <input type="file" id="smkeyPicker" accept=".smkey,application/json,.json" hidden>
    </div>

    <div class="settings-group">
      <div class="grp-label">Was der Schlüssel schützt – und was nicht</div>
      <div class="grp-hint">
        Verschlüsselt sind deine Inhalte auf diesem Gerät und in Google Drive;
        Google sieht dort nur Chiffretext. Nicht geschützt ist das Gerät selbst:
        Wer Zugriff auf dein Benutzerkonto <i>und</i> den Schlüssel hat, sieht alles.
      </div>
    </div>`;

  C.fingerprint().then((fp) => {
    const el = keyBox('#fpText');
    if (el) el.textContent = fp || '–';
  });

  const picker = keyBox('#smkeyPicker');
  if (picker) {
    picker.onchange = async () => {
      const f = picker.files && picker.files[0];
      if (!f) return;
      setLine('#kPair', 'Schlüssel wird übernommen …');
      try {
        const res = await P.importKeyFile(f);
        setLine('#kPair', `<span class="ok">Schlüssel übernommen.</span>
          <div class="key-fp">Fingerprint <code>${esc(res.fingerprint || '')}</code></div>`);
        S.toast('Schlüssel übernommen');
        renderKeyScreen();
      } catch (e) {
        setLine('#kPair', `<span class="err">${esc(e?.message || 'Datei konnte nicht gelesen werden')}</span>`);
      } finally {
        picker.value = '';
      }
    };
  }
}

/** Aktionen der Schlüssel-Seite (von ui.js über data-act aufgerufen). */
export async function keyFlow(act) {
  try {
    if (act === 'k-export') {
      const ok = await S.confirm({
        title: 'Schlüssel sichern',
        text: 'secondmind legt eine kleine Datei (.smkey) mit deinem Schlüssel an. '
          + 'Bewahre sie auf einem USB-Stick oder einem zweiten Gerät auf – '
          + 'niemals in Google Drive oder per E-Mail.',
        confirmLabel: 'Datei anlegen',
        cancelLabel: 'Abbrechen',
        danger: false,
      });
      if (!ok) return;
      const name = await P.exportKeyFile();
      S.toast('Schlüssel gesichert: ' + name);
      renderKeyScreen();
      return;
    }

    if (act === 'k-secured') {
      const ok = await S.confirm({
        title: 'Schlüssel wirklich gesichert?',
        text: 'Der Warnhinweis verschwindet dann dauerhaft. Ohne Sicherung sind deine '
          + 'Daten bei einem Geräteverlust endgültig verloren.',
        confirmLabel: 'Ja, gesichert',
        danger: false,
      });
      if (!ok) return;
      db.setSetting('keyBackupDone', true);
      renderKeyScreen();
      return;
    }

    if (act === 'k-showqr') {
      setLine('#kSend', '');
      P.showKeyQr(keyBox('#kQr'));
      return;
    }

    if (act === 'k-scan') {
      setLine('#kPair', 'Kamera wird geöffnet …');
      const code = await P.scanCode();
      if (!code) { setLine('#kPair', ''); return; }

      const p = P.parsePayload(code);
      if (p.kind === 'lan') {
        setLine('#kPair', 'Netzwerk-Session erkannt – sende den Schlüssel …');
        const s = await P.sendViaLan(p);
        if (!s.ok) { setLine('#kPair', `<span class="err">${esc(s.error)}</span>`); return; }
        setLine('#kPair', `<span class="ok">Schlüssel gesendet.</span>${sasHtml(s.sas)}`);
        return;
      }

      const res = await P.acceptScanned(code);
      if (!res.ok) { setLine('#kPair', `<span class="err">${esc(res.error)}</span>`); return; }
      setLine('#kPair', `<span class="ok">Schlüssel übernommen.</span>
        <div class="key-fp">Fingerprint <code>${esc(res.fingerprint || '')}</code></div>`);
      S.toast('Schlüssel übernommen');
      renderKeyScreen();
      return;
    }

    if (act === 'k-lansend') {
      setLine('#kSend', 'Zeige auf dem neuen Gerät „Über Netzwerk (QR anzeigen)“ und scanne den Code.');
      const code = await P.scanCode();
      if (!code) { setLine('#kSend', ''); return; }
      const p = P.parsePayload(code);
      if (p.kind !== 'lan') {
        setLine('#kSend', '<span class="err">Das ist kein Netzwerk-Code.</span>');
        return;
      }
      setLine('#kSend', 'Verbinde mich mit dem anderen Gerät …');
      const res = await P.sendViaLan(p);
      if (!res.ok) {
        setLine('#kSend', `<span class="err">Nicht erreichbar.</span>
          <div class="grp-hint">
            Beide Geräte müssen im selben WLAN sein. Beim ersten Mal muss Windows den
            Netzwerkzugriff erlauben. Alternativ die .smkey-Datei nutzen (unten).
          </div>`);
        return;
      }
      setLine('#kSend', `<span class="ok">Schlüssel gesendet.</span>${sasHtml(res.sas)}`);
      return;
    }

    if (act === 'k-lanoffer') {
      setLine('#kPair', 'Starte Netzwerk-Session …');
      try {
        await P.startLanOffer(keyBox('#kQr2'));
      } catch (e) {
        setLine('#kPair', `<span class="err">${esc(e?.message || 'Session nicht möglich')}</span>`);
        return;
      }
      setLine('#kPair', 'Warte auf das andere Gerät … (max. 2 Minuten)');
      const res = await P.waitLanOffer();
      if (!res.ok) {
        setLine('#kQr2', '');
        setLine('#kPair', `<span class="err">${esc(res.error === 'timeout' ? 'Zeitüberschreitung' : res.error)}</span>
          <div class="grp-hint">
            Sendet das andere Gerät aus dem selben WLAN? Beim ersten Mal muss Windows den
            Netzwerkzugriff erlauben. Alternativ die .smkey-Datei nutzen.
          </div>`);
        return;
      }
      setLine('#kQr2', '');
      setLine('#kPair', `<span class="ok">Schlüssel übernommen.</span>
        <div class="key-fp">Fingerprint <code>${esc(res.fingerprint || '')}</code></div>${sasHtml(res.sas)}`);
      S.toast('Schlüssel übernommen');
      renderKeyScreen();
      return;
    }

    if (act === 'k-import') {
      keyBox('#smkeyPicker')?.click();
    }
  } catch (e) {
    console.error('Schlüssel-Aktion', e);
    setLine('#kPair', `<span class="err">${esc(e?.message || 'Aktion fehlgeschlagen')}</span>`);
    setLine('#kSend', `<span class="err">${esc(e?.message || 'Aktion fehlgeschlagen')}</span>`);
  }
}
