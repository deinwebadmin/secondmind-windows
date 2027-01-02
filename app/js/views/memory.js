/* secondmind – views/memory.js
   Memory-Ansicht. */

import * as db from '../db.js';
import { esc, fmtDate, fmtDay, yearOf } from '../util.js';
import { emptyState } from './io.js';

const view = () => document.getElementById('view');

/* ============================================================
   Memory
   ============================================================ */

export function renderMemory() {
  if (!db.getSetting('memoryEnabled')) {
    return view().innerHTML = `
      <div class="view-title">Memory</div>
      ${emptyState('🧠', 'Memory ist deaktiviert', 'Schalte die Memory-Funktion in den Einstellungen ein, um Punkte pro Jahr zu sammeln.',
        `<button class="btn secondary" data-act="goto-settings" style="max-width:260px;margin:18px auto 0">Zu den Einstellungen</button>`)}`;
  }

  const items = [...db.state.records.values()]
    .filter((r) => r.kind === 'item' && !r.deleted && r.state === 'memory');

  let html = `
    <div class="view-title">Memory <span class="count">${items.length} Einträge</span></div>
    <div class="detail-sub">Gesammelte Punkte, nach Jahr sortiert</div>`;

  if (!items.length) {
    return view().innerHTML = html + emptyState('🧠', 'Noch nichts gemerkt',
      'Wische Punkte nach links, um sie hier abzulegen.');
  }

  // Hauptpunkte mit ihren Unterpunkten bündeln – die Gruppe wird vollständig angezeigt
  const { tops, kidsOf } = splitGroups(items);

  const byYear = new Map();
  for (const it of tops) {
    const y = yearOf(it.memoryAt || it.updatedAt);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(it);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);

  for (const y of years) {
    const group = byYear.get(y).sort((a, b) => (b.memoryAt || 0) - (a.memoryAt || 0));
    html += `<div class="year-head">${y}</div>`;
    html += group
      .map((it) => `<div class="group mem-group">${memGroupHtml(it, kidsOf(it.id))}</div>`)
      .join('');
  }

  view().innerHTML = html;
}

/** Top-Level-Einträge + Kind-Zuordnung: Kinder hängen an ihrem Hauptpunkt,
    sofern der Hauptpunkt im selben Status (Memory/Archiv) steht. */
function splitGroups(items) {
  const ids = new Set(items.map((i) => i.id));
  const kids = new Map();
  const tops = [];
  for (const it of items) {
    if (it.parentId && ids.has(it.parentId)) {
      if (!kids.has(it.parentId)) kids.set(it.parentId, []);
      kids.get(it.parentId).push(it);
    } else tops.push(it);
  }
  return {
    tops,
    kidsOf: (pid) => (kids.get(pid) || []).sort((a, b) => (a.order || 0) - (b.order || 0)),
  };
}

/** Zeile in Memory/Archiv: kompletter Text (bricht um statt zu kürzen),
    plus Notiz-Rückverweis und Termin wie in der Liste. */
function memRowHtml(it, { sub = false, meta = '' } = {}) {
  const note = it.noteId ? db.byId(it.noteId) : null;
  const noteTitle = note && !note.deleted ? (note.title || 'Notiz ohne Titel') : '';
  const planTag = it.plan?.date
    ? `<button class="plan-tag" data-act="open-item" data-id="${it.id}" title="Termin">📅 ${fmtDay(it.plan.date, true)}${it.plan.time ? ` · ${esc(it.plan.time)}` : ''}</button>`
    : '';
  return `
    <div class="item mem${sub ? ' sub' : ''}">
      <div class="item-body" style="padding-left:${sub ? 18 : 2}px">
        <div class="item-text">${esc(it.text || 'Ohne Text')}</div>
        ${meta ? `<div class="card-meta">${meta}</div>` : ''}
        ${noteTitle ? `<button class="linked-note" data-act="open-linked-note" data-id="${note.id}" title="Verknüpfte Notiz öffnen">📝 ${esc(noteTitle)}</button>` : ''}
        ${planTag}
      </div>
      <div class="item-tail">
        <button class="item-open" data-act="restore-item" data-id="${it.id}" title="Wiederherstellen">↺</button>
        ${sub ? '' : `<button class="item-open" data-act="open-item" data-id="${it.id}">›</button>`}
      </div>
    </div>`;
}

/** Komplette Memory-Gruppe: Hauptpunkt (mit Quelle/Datum) + Unterpunkte. */
function memGroupHtml(parent, kids) {
  const list = db.byId(parent.listId);
  const src = (list && !list.deleted ? list.title : parent.originTitle) || 'Gelöschte Liste';
  const meta = `${esc(src)} · ${fmtDate(parent.memoryAt || parent.updatedAt)}`;
  return memRowHtml(parent, { meta }) + kids.map((c) => memRowHtml(c, { sub: true })).join('');
}
