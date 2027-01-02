/* secondmind – sheet.js
   Overlay-Framework: Bottom-Sheets, Bestaetigungen, Toasts, Loeschen mit Rueckfrage. */

import * as db from './db.js';
import { esc, haptic } from './util.js';

const root = () => document.getElementById('sheetRoot');
const toastRoot = () => document.getElementById('toastRoot');

let openHandle = null;
let generation = 0;

/* ---------------- Grundgerüst ---------------- */

export function openSheet({ title = '', body = '', menu = '', centered = false, headLeft = '', headRight = '', onMount, dismissable = true }) {
  closeSheet(true);
  generation++;
  const r = root();
  r.innerHTML = '';

  const scrim = document.createElement('div');
  scrim.className = 'sheet-scrim';
  if (dismissable) scrim.addEventListener('click', () => handle.close());

  const sheet = document.createElement('div');
  sheet.className = 'sheet' + (centered ? ' centered' : '');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');

  let html = '';
  if (!centered) html += '<div class="grabber"></div>';
  if (title || headLeft || headRight) {
    html += `<div class="sheet-head">
      ${headLeft || '<span style="width:60px"></span>'}
      <div class="sheet-title">${esc(title)}</div>
      ${headRight || '<span style="width:60px"></span>'}
    </div>`;
  }
  if (menu) html += menu;
  else html += `<div class="sheet-body${centered ? ' tight' : ''}">${body}</div>`;
  sheet.innerHTML = html;

  r.appendChild(scrim);
  r.appendChild(sheet);
  r.classList.add('active');
  requestAnimationFrame(() => requestAnimationFrame(() => r.classList.add('open')));

  const handle = {
    root: sheet,
    close: (immediate = false) => closeSheet(immediate),
    body: (html2) => { const b = sheet.querySelector('.sheet-body'); if (b) b.innerHTML = html2; },
  };
  openHandle = handle;
  onMount?.(sheet, handle);

  const escHandler = (e) => { if (e.key === 'Escape') handle.close(); };
  document.addEventListener('keydown', escHandler);
  handle._esc = escHandler;

  return handle;
}

export function closeSheet(immediate = false) {
  const r = root();
  if (!r.classList.contains('open') && !r.classList.contains('active')) return;
  const h = openHandle;
  if (h?._esc) document.removeEventListener('keydown', h._esc);
  openHandle = null;
  r.classList.remove('open');
  const myGen = generation;
  const done = () => {
    if (myGen !== generation) return;   // inzwischen wurde ein neues Sheet geöffnet
    r.classList.remove('active');
    r.innerHTML = '';
  };
  if (immediate) done();
  else setTimeout(done, 420);
}

/* ---------------- Bestätigung ---------------- */

export function confirm({ title, text = '', confirmLabel = 'OK', cancelLabel = 'Abbrechen', danger = true }) {
  return new Promise((resolve) => {
    let settled = false;
    const h = openSheet({
      centered: true,
      title,
      body: `<p class="confirm-text">${esc(text)}</p>
        <div class="sheet-menu" style="padding:0 0 4px">
          <button class="menu-btn ${danger ? 'danger' : ''}" data-yes style="justify-content:center">${esc(confirmLabel)}</button>
          <button class="menu-btn" data-no style="justify-content:center; color:var(--accent)">${esc(cancelLabel)}</button>
        </div>`,
      onMount(sheet) {
        sheet.querySelector('[data-yes]').onclick = () => { settled = true; h.close(); haptic(12); resolve(true); };
        sheet.querySelector('[data-no]').onclick = () => { settled = true; h.close(); resolve(false); };
      },
      onclose: null,
    });
    sheet_close_guard(h, () => { if (!settled) { settled = true; resolve(false); } });
  });
}

function sheet_close_guard(handle, cb) {
  const orig = handle.close;
  handle.close = (immediate) => { orig.call(handle, immediate); cb(); };
}

/* ---------------- Toast ---------------- */

export function toast(message, { action, onAction, duration = 4200, type = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' err' : '');
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button class="t-act">${esc(action)}</button>` : ''}`;
  toastRoot().appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    el.classList.remove('in');
    setTimeout(() => el.remove(), 360);
  };
  if (action) {
    el.querySelector('.t-act').onclick = () => { remove(); onAction?.(); };
  }
  setTimeout(remove, duration);
  return { remove };
}

/* ---------------- Löschen mit Rückfrage ---------------- */

export async function guardedDelete(name, doDelete) {
  if (!db.getSetting('confirmDelete')) { doDelete(); return true; }
  haptic(14);
  const ok = await confirm({
    title: 'Wirklich löschen?',
    text: `„${name}“ wird gelöscht. Du kannst es direkt danach rückgängig machen.`,
    confirmLabel: 'Löschen',
  });
  if (ok) { haptic(16); doDelete(); }
  return ok;
}

export function undoToast(message, restore) {
  toast(message, {
    action: 'Rückgängig',
    onAction: () => { restore(); haptic(8); },
    duration: 5000,
  });
}
