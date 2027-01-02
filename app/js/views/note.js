/* secondmind – views/note.js
   Notiz-Detail (renderNote, Anhaenge, Vorschau-Previews). */

import * as db from '../db.js';
import * as sync from '../sync.js';
import { esc, ICON, fmtBytes, haptic, debounce, uid, tagChip } from '../util.js';
import { cardStyle } from '../parts.js';

const view = () => document.getElementById('view');

/* ============================================================
   Notiz-Detail
   ============================================================ */

const previews = new Map(); // fileId -> objectURL

export function releasePreview(id) {
  const url = previews.get(id);
  if (url) { URL.revokeObjectURL(url); previews.delete(id); }
}

export function renderNote(id) {
  const note = db.byId(id);
  if (!note || note.kind !== 'note' || note.deleted) {
    return emptyState('🔍', 'Notiz nicht gefunden', 'Sie wurde gelöscht oder existiert auf diesem Gerät nicht.');
  }

  const linked = (note.linkedItems || [])
    .map((iid) => db.byId(iid))
    .filter((it) => it && !it.deleted && it.state === 'active');

  const html = `
    <div class="detail-head">
      <button class="back-btn" data-act="back">${ICON.back}<span>Zurück</span></button>
      <div class="spacer"></div>
      <div class="detail-actions">
        <button class="icon-btn pin-toggle ${note.pinned ? 'on' : ''}" data-act="note-pin" aria-label="Anpinnen" title="Anpinnen">📌</button>
        <button class="icon-btn" data-act="note-bg" aria-label="Hintergrundfarbe" title="Hintergrundfarbe">🎨</button>
        <button class="icon-btn" data-act="note-tags" aria-label="Tags bearbeiten" title="Tags bearbeiten">🏷</button>
        <button class="icon-btn" data-act="note-link" aria-label="Verknüpfen" title="Link oder To-Do verknüpfen">🔗</button>
        <button class="icon-btn" data-act="note-archive" aria-label="Ins Archiv verschieben" title="Ins Archiv verschieben">📥</button>
        <button class="icon-btn danger" data-act="note-delete" aria-label="Notiz löschen" title="Notiz löschen">🗑</button>
      </div>
    </div>

    <div class="card note-editor" ${cardStyle(note.bg)} style="padding:14px 16px 18px">
      <input class="note-title-in" id="noteTitle" placeholder="Titel" value="${esc(note.title)}" maxlength="200">
      <textarea class="note-text-in" id="noteText" placeholder="Text schreiben …">${esc(note.text)}</textarea>

      ${(note.tags || []).length ? `<div class="chips" style="margin-bottom:14px">${note.tags.map((t) => tagChip(note, t)).join('')}</div>` : ''}

      <div class="section-head" style="margin-top:4px"><h2>Anhänge</h2></div>
      <div style="display:flex;gap:8px;margin-bottom:12px">
        <button class="btn secondary small" data-act="add-link" style="flex:1">🔗 Link</button>
        <button class="btn secondary small" data-act="add-file" style="flex:1">🖼 Foto / Datei</button>
      </div>
      <div class="attach-list" id="attachList">
        ${(note.links || []).map((l, i) => `
          <div class="attach">
            <div class="a-icon">🔗</div>
            <div class="a-body">
              <div class="a-title">${esc(l.title || l.url)}</div>
              <div class="a-sub">${esc(l.url)}</div>
            </div>
            <button class="a-del" data-act="rm-link" data-i="${i}" data-id="${note.id}">×</button>
          </div>`).join('')}
        ${(note.files || []).map((f, i) => `
          <div class="attach" data-file="${esc(f.id)}" data-note="${note.id}">
            <div class="a-icon" data-preview>${f.type?.startsWith('image/') ? '🖼' : '📄'}</div>
            <div class="a-body">
              <div class="a-title">${esc(f.name || 'Datei')}</div>
              <div class="a-sub">${fmtBytes(f.size)}${f.driveId ? '' : ' · wird hochgeladen'}</div>
            </div>
            <button class="a-del" data-act="rm-file" data-i="${i}" data-id="${note.id}">×</button>
          </div>`).join('')}
        ${!(note.links || []).length && !(note.files || []).length
          ? '<div class="r-note" style="color:var(--label-3);padding:4px 2px">Noch keine Anhänge</div>' : ''}
      </div>

      <div class="section-head"><h2>Verknüpfte To-Dos</h2></div>
      <div class="group" style="margin-bottom:12px">
        ${linked.length ? linked.map((it) => {
          const lst = db.byId(it.listId);
          return `<div class="item">
            <button class="check ${it.done ? 'on' : ''}" data-act="toggle-linked" data-id="${it.id}">${ICON.check}</button>
            <div class="item-body">
              <div class="item-text">${esc(it.text)}</div>
              <button class="linked-note" data-href="#/liste/${it.listId}" title="Zu der Liste springen">✅ ${esc(lst?.title || 'Liste ohne Titel')}</button>
            </div>
            <div class="item-tail">
              <button class="a-del" data-act="unlink-todo" data-id="${it.id}" data-note="${note.id}" title="Verknüpfung lösen">×</button>
            </div>
          </div>`;
        }).join('') : '<div class="row"><span class="r-label" style="color:var(--label-2);font-size:15px">Noch keine Verknüpfung</span></div>'}
      </div>
      <button class="btn secondary" data-act="link-todo">＋ Mit To-Do verknüpfen</button>
    </div>
    <input type="file" id="filePicker" multiple accept="image/*,application/pdf,.doc,.docx,.txt,.zip" hidden>
  `;

  view().innerHTML = html;
  bindNoteEditor(note.id);
  hydrateAttachments(note);
  autosize(document.getElementById('noteText'));
}

function autosize(ta) {
  if (!ta) return;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(180, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', fit);
  fit();
}

function bindNoteEditor(noteId) {
  const title = document.getElementById('noteTitle');
  const text = document.getElementById('noteText');

  const saveTitle = () => { if (db.byId(noteId)) db.update(noteId, { title: title.value }); };
  const saveText = () => { if (db.byId(noteId)) db.update(noteId, { text: text.value }); };
  // Debounce: nicht pro Tastenanschlag (AES-256-GCM + IndexedDB-Write) speichern,
  // sondern erst nach kurzer Pause; bei blur sofort und zuverlässig.
  const saveTitleD = debounce(saveTitle, 400);
  const saveTextD = debounce(saveText, 400);

  title.addEventListener('input', saveTitleD);
  title.addEventListener('blur', () => { saveTitleD.cancel(); saveTitle(); });
  text.addEventListener('input', saveTextD);
  text.addEventListener('blur', () => { saveTextD.cancel(); saveText(); });

  const picker = document.getElementById('filePicker');
  picker.addEventListener('change', async () => {
    const note = db.byId(noteId);
    if (!note) return;
    const files = [...picker.files];
    const refs = [...(note.files || [])];
    for (const f of files) {
      const fid = 'f-' + uid();
      refs.push({ id: fid, name: f.name, type: f.type, size: f.size, driveId: null, state: 'local' });
      await db.putBlob(fid, f);
    }
    db.update(noteId, { files: refs });
    picker.value = '';
    haptic(8);
  });
}

async function hydrateAttachments(note) {
  const nodes = view().querySelectorAll('[data-file]');
  for (const node of nodes) {
    const fid = node.dataset.file;
    const ref = (note.files || []).find((f) => f.id === fid);
    if (!ref) continue;
    if (!ref.type?.startsWith('image/')) continue;

    const holder = node.querySelector('[data-preview]');
    if (previews.has(fid)) { holder.innerHTML = `<img src="${previews.get(fid)}" alt="">`; continue; }

    let blob = await db.getBlob(fid);
    if (!blob && ref.driveId) {
      node.classList.add('loading');
      blob = await sync.fetchAttachment(ref);
      node.classList.remove('loading');
    }
    if (blob) {
      const url = URL.createObjectURL(blob);
      previews.set(fid, url);
      if (document.body.contains(node)) holder.innerHTML = `<img src="${url}" alt="">`;
    }
  }
}
