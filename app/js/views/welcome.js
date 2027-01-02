/* secondmind – views/welcome.js
   Onboarding: Willkommensseite. */

const view = () => document.getElementById('view');

/* ============================================================
   Willkommen (Onboarding)
   ============================================================ */

export function renderWelcome() {
  view().innerHTML = `
    <div class="welcome">
      <img class="welcome-logo" src="assets/logo.svg" alt="">
      <div class="welcome-title">Willkommen bei secondmind</div>
      <div class="welcome-sub">
        Notizen und To-Dos, die auf deinen Geräten bleiben.
        Google Drive ist optional – es dient nur der Synchronisation zwischen
        deinen Geräten.
      </div>

      <button class="btn" data-act="w-connect">Mit Google anmelden</button>
      <button class="btn secondary" data-act="w-local">Nur lokal nutzen</button>

      <div class="welcome-note">
        Jederzeit änderbar in den Einstellungen. Ohne Anmeldung läuft secondmind
        vollständig lokal weiter – nichts verlässt das Gerät.
      </div>
    </div>`;
}
