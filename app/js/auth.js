/* secondmind – auth.js
   Verbindungs-Flows: Google-Anmeldung, Client-ID nachtragen, Wiederanmeldung, Trennen. */

import * as db from './db.js';
import * as S from './sheet.js';
import * as sync from './sync.js';
import { esc } from './util.js';
import { navigate } from './router.js';
import { render } from './ui.js';

/* ---------------- Verbindungs-Flows ---------------- */

/** Nach der Onboarding-Entscheidung: erst Schlüssel sichern, dann Startseite. */
export function goAfterWelcome() {
  navigate(db.getSetting('keyBackupDone') ? '#/' : '#/schluessel');
}

/**
 * Verbinden. `after` läuft NUR bei Erfolg – ein Fehlschlag darf niemals
 * weiter navigieren (sonst landet man beim Onboarding ohne Anmeldung
 * trotzdem auf der Schlüssel-Seite, als wäre alles gelungen).
 */
export async function doConnect(after = null) {
  try {
    const res = await sync.connect();
    if (res?.needsManual) {
      openManualAuth(res.hint, after);
      return;
    }
    if (res?.ok) {
      S.toast(res.switched
        ? 'Konto gewechselt – secondmind nutzt jetzt dieses Google-Konto'
        : 'Google Drive verbunden');
      sync.syncNow();
      if (after) after(); else render();
      return;
    }
    if (res?.error) {
      S.toast(res.error === 'popup-blockiert'
        ? 'Das Anmeldefenster wurde blockiert – erlaube Pop-ups für secondmind und versuche es erneut'
        : sync.fmtAuthError(res.error) || 'Anmeldung fehlgeschlagen', { type: 'error', duration: 7000 });
      render();
      return;
    }
    render();                       // abgebrochen -> hier bleiben
  } catch (e) {
    S.toast(e.message || 'Verbindung fehlgeschlagen', { type: 'error', duration: 6000 });
    if (!db.getSetting('clientId')) {
      // Ohne Client-ID startet keine Anmeldung – direkt nachtragen und
      // den Flow danach automatisch fortsetzen.
      openClientIdSheet(after);
      return;
    }
    render();                       // Fehler -> hier bleiben, nicht weiter navigieren
  }
}

/** Client-ID nachtragen (Onboarding + Einstellungen) und ggf. Anmeldung fortsetzen. */
function openClientIdSheet(after = null) {
  S.openSheet({
    title: 'Google Client-ID eintragen',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Abbrechen</button>',
    body: `
      <p class="confirm-text">
        Ohne eigene Client-ID kann secondmind sich nicht bei Google anmelden.
        Trage sie ein – sie gilt dann für alle weiteren Schritte.
      </p>
      <input class="text-in" id="cidInput" placeholder="….apps.googleusercontent.com"
             spellcheck="false" autocapitalize="off" autocomplete="off">
      <span class="r-note" style="display:block;margin-top:10px">
        Typ „Desktop-App“ in der Google Cloud Console erstellen und die Drive-API aktivieren.
        Jeder Nutzer trägt seine eigene ID ein – alle Geräte eines Nutzers nutzen dieselbe ID.
      </span>
      <button class="btn" data-apply style="margin-top:14px">Speichern und fortfahren</button>`,
    onMount(sheet, handle) {
      const input = sheet.querySelector('#cidInput');
      setTimeout(() => input.focus(), 60);
      sheet.querySelector('[data-close]').onclick = () => { handle.close(); render(); };
      sheet.querySelector('[data-apply]').onclick = () => {
        const v = input.value.trim();
        if (!v) { S.toast('Bitte eine Client-ID eintragen', { type: 'error' }); return; }
        db.setSetting('clientId', v);
        handle.close();
        S.toast('Client-ID gespeichert');
        doConnect(after);
      };
    },
  });
}

/**
 * Banner „Verbindung abgelaufen“ (C.3): zuerst stille Wiederanmeldung
 * (prompt=none), erst wenn Google ablehnt, kommt der interaktive Flow.
 */
export async function doReconnect() {
  S.toast('Versuche stille Wiederanmeldung …');
  const res = await sync.silentReconnect();
  if (res?.ok) {
    S.toast('Wieder verbunden');
    sync.syncNow();
    render();
    return;
  }
  if (res?.needsManual) { openManualAuth(res.hint); return; }
  doConnect();
}

function openManualAuth(hint, after = null) {
  S.openSheet({
    title: 'Manuell abschließen',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Abbrechen</button>',
    body: `
      <p class="confirm-text">${esc(hint || 'Kopiere die Adresse, die nach der Anmeldung angezeigt wird (http://127.0.0.1:…).')}</p>
      <input class="text-in" id="redir" placeholder="http://127.0.0.1:…/oauth?code=…" spellcheck="false" autocapitalize="off">
      <button class="btn" data-apply style="margin-top:14px">Verknüpfung abschließen</button>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelector('[data-apply]').onclick = async () => {
        const parsed = (await import('./bridge.js')).parseRedirect(sheet.querySelector('#redir').value);
        if (!parsed.code) { S.toast('Kein gültiger Code in der URL', { type: 'error' }); return; }
        try {
          await sync.exchangeCode(parsed.code, parsed.redirectUri);
          handle.close();
          S.toast('Google Drive verbunden');
          sync.syncNow();
          if (after) after(); else render();
        } catch (err) {
          S.toast(err.message || 'Fehler', { type: 'error', duration: 6000 });
        }
      };
    },
  });
}

export async function doDisconnect() {
  const ok = await S.confirm({
    title: 'Verbindung trennen?',
    text: 'Die lokalen Daten bleiben erhalten, es wird nur nicht mehr mit Drive synchronisiert.',
    confirmLabel: 'Trennen',
    danger: false,
  });
  if (!ok) return;
  await sync.disconnect();
  S.toast('Verbindung getrennt');
  render();
}
