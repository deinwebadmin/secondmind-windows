/* secondmind – actions.js
   Domaenen-Aktionen: Archivieren, Memory, Wiederherstellen, Loeschen, Verknuepfen. */

import * as db from './db.js';
import { haptic } from './util.js';
import { undoToast, toast } from './sheet.js';

/**
 * Ganze Gruppe (Hauptpunkt + Unterpunkte) in einen Zustand verschieben
 * ('archived' | 'memory'): Zeitstempel je Element, optional Herkunfts-Titel,
 * Undo-Toast. Gemeinsamer Kern von archiveItem/toMemory und der Wisch-Aktion.
 */
export function moveGroup(itemId, state, stampField, { originTitle, toastText, withHaptic = true } = {}) {
  const it = db.byId(itemId);
  if (!it) return [];
  const list = db.byId(it.listId);
  const now = Date.now();
  const origin = originTitle !== undefined
    ? originTitle
    : (state === 'archived' ? (list?.title || it.originTitle || 'Gelöschte Liste') : undefined);
  const ids = [itemId, ...db.childIds(itemId)];        // Unterpunkte wandern mit
  ids.forEach((x, i) => {
    const patch = { state, [stampField]: now + i };
    if (origin !== undefined) patch.originTitle = origin;
    db.update(x, patch);
  });
  if (withHaptic) haptic(10);
  undoToast(toastText || (state === 'memory' ? 'In Memory verschoben' : 'In Archiv verschoben'),
    () => ids.forEach((x) => db.update(x, { state: 'active', [stampField]: 0 })));
  return ids;
}

export function archiveItem(itemId) {
  return moveGroup(itemId, 'archived', 'archivedAt');
}

export function toMemory(itemId) {
  return moveGroup(itemId, 'memory', 'memoryAt');
}

/** Wiederherstellen: immer die ganze Gruppe – ist der Hauptpunkt noch im
    Memory/Archiv, kommt er samt allen Unterpunkten zurück (sonst landet
    der wiederhergestellte Unterpunkt in einer unsichtbaren Leere). */
export function restoreItem(itemId) {
  const rec = db.byId(itemId);
  if (!rec) return;
  const parent = rec.parentId ? db.byId(rec.parentId) : null;
  const root = parent && (parent.state === 'memory' || parent.state === 'archived') ? parent.id : itemId;
  const ids = [root, ...db.childIds(root)];
  ids.forEach((x) => db.update(x, { state: 'active', archivedAt: 0, memoryAt: 0 }));
  haptic(10);
  toast('Wiederhergestellt');
}

export function deleteItem(itemId) {
  db.softDeleteTree(itemId);
}

/* ---------------- Notiz-Wähler ---------------- */

/**
 * Punkt und Notiz beidseitig verknüpfen.
 * noteId = null löst die Verknüpfung – beide Seiten werden konsistent gehalten
 * (item.noteId und note.linkedItems), damit auch das Gegenstück darauf zeigt.
 */
export function linkNoteToItem(itemId, noteId) {
  const item = db.byId(itemId);
  if (!item || item.kind !== 'item') return;

  const prev = item.noteId ? db.byId(item.noteId) : null;
  const next = noteId ? db.byId(noteId) : null;

  if (prev && prev.id !== (next?.id || null)) {
    db.update(prev.id, { linkedItems: (prev.linkedItems || []).filter((x) => x !== itemId) });
  }
  if (next) {
    const set = new Set(next.linkedItems || []);
    set.add(itemId);
    db.update(next.id, { linkedItems: [...set] });
  }
  db.update(itemId, { noteId: next ? next.id : null });
  haptic(8);
}
