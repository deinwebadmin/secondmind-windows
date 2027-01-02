/* secondmind – views/archive.js
   Archiv-Ansicht. */

import * as db from '../db.js';
import { esc, ICON, fmtDate, yearOf } from '../util.js';
import { cardSwipeHtml, noteCardHtml, listCardHtml, bindSwipes } from '../parts.js';
import { emptyState } from './io.js';

const view = () => document.getElementById('view');

/* ============================================================
   Archiv
   ============================================================ */

export function renderArchive() {
  const all = [...db.state.records.values()].filter((r) => !r.deleted);

  const lists = all.filter((r) => (r.kind === 'list' || r.kind === 'note') && r.archived);
  const items = all.filter((r) => r.kind === 'item' && r.state === 'archived');

  let html = `
    <div class="view-title">Archiv <span class="count">${lists.length + items.length} Einträge</span></div>
    <div class="detail-sub">Links wischen = Wiederherstellen · Rechts wischen = Löschen</div>
  `;

  if (!lists.length && !items.length) {
    // Wichtig: auch der Leerzustand muss die Ansicht ersetzen (sonst bleibt die
    // alte Ansicht stehen, z. B. nachdem alle Einträge wiederhergestellt wurden)
    view().innerHTML = html + emptyState('🗂', 'Das Archiv ist leer', 'Wische Links über Listen oder Notizen, um sie hier abzulegen.');
    return;
  }

  if (lists.length) {
    html += `<div class="section-head"><h2>Listen &amp; Notizen</h2></div>`;
    html += lists
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((r) => {
        const inner = r.kind === 'list' ? listCardHtml(r) : noteCardHtml(r);
        return cardSwipeHtml(inner, { id: r.id, mode: 'restore' });
      }).join('');
  }

  if (items.length) {
    const byYear = new Map();
    for (const it of items) {
      const y = yearOf(it.archivedAt || it.updatedAt);
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(it);
    }
    const years = [...byYear.keys()].sort((a, b) => b - a);

    html += `<div class="section-head"><h2>Punkte</h2></div>`;
    for (const y of years) {
      const group = byYear.get(y).sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
      const byList = new Map();
      for (const it of group) {
        const list = db.byId(it.listId);
        const name = (list && !list.deleted && !list.archived ? list.title : it.originTitle) || 'Gelöschte Liste';
        const key = `${name} – Archiv`;
        if (!byList.has(key)) byList.set(key, []);
        byList.get(key).push(it);
      }
      html += `<div class="year-head">${y}</div>`;
      for (const [key, its] of byList) {
        const { tops, kidsOf } = splitGroups(its);
        html += `<div class="archive-group"><div class="ag-title">${esc(key)}</div>`;
        html += tops.map((it) => archiveRow(it, 'archiv', kidsOf(it.id))).join('');
        html += `</div>`;
      }
    }
  }

  view().innerHTML = html;
  bindSwipes(view());
}

function archiveRow(it, mode, kids = []) {
  const right = `<div class="swipe-act right restore">${ICON.restore}<span>Zurück</span></div>`;
  return `
    <div class="swipe" data-swipe data-id="${it.id}" data-mode="restore">
      <div class="swipe-bg">
        <div class="swipe-act left">${ICON.trash}<span>Löschen</span></div>
        ${right}
      </div>
      <div class="swipe-content">
        <div class="group" style="margin-bottom:0">
          <div class="item">
            <div class="item-body" style="padding-left:2px">
              <div class="item-text">${esc(it.text || 'Ohne Text')}</div>
              <div class="card-meta">${fmtDate(it.archivedAt || it.updatedAt)}</div>
            </div>
            <div class="item-tail">
              <button class="item-open" data-act="restore-item" data-id="${it.id}" title="Wiederherstellen">↺</button>
              <button class="item-open" data-act="open-item" data-id="${it.id}">›</button>
            </div>
          </div>
          ${kids.map((c) => `
          <div class="item mem sub">
            <div class="item-body" style="padding-left:18px">
              <div class="item-text">${esc(c.text || 'Ohne Text')}</div>
            </div>
            <div class="item-tail">
              <button class="item-open" data-act="restore-item" data-id="${c.id}" title="Wiederherstellen">↺</button>
            </div>
          </div>`).join('')}
        </div>
      </div>
    </div>`;
}
