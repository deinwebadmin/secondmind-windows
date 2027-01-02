/* secondmind – views/calendar.js
   Kalender: Wochenraster, Eintraege, Seitenbereich. */

import * as db from '../db.js';
import * as repeat from '../repeat.js';
import { esc, ICON, fmtDay, minutesOf, durLabel, mondayOfWeek, addDays, weekLabel, isoWeek, isoDate, WEEKDAYS_SHORT } from '../util.js';
import { emptyState } from './io.js';
import { bindCalendar, bindTrayDrag } from './calendar-bind.js';

const view = () => document.getElementById('view');

/* ============================================================
   Kalender – Wochenraster (24 Stunden × 7 Tage)
   ============================================================ */

let calMonday = null;                       // Montag der angezeigten Woche
export const HOUR_H = 48;                          // Pixel pro Stunde im Raster
export const SNAP = 12;                            // Rasterpunkt (15 Minuten = 12px)
export const GRID_H = HOUR_H * 24;

export const ensureMonday = () => (calMonday ||= mondayOfWeek());
export function setCalMonday(v) { calMonday = v; }

/** Startminuten (0–1439) eines Plans – ohne Uhrzeit = Mitternacht. */
const startMinOf = (plan) => Math.max(0, Math.min(1439, minutesOf(plan?.time || '00:00')));

export function renderCalendar() {
  const v = view();

  if (!db.getSetting('calendarEnabled')) {
    v.innerHTML = `
      <div class="view-title">Kalender</div>
      ${emptyState('📅', 'Kalender ist deaktiviert',
        'Schalte die Kalender-Funktion in den Einstellungen ein, um Punkte einzuplanen.',
        `<button class="btn secondary" data-act="goto-settings" style="max-width:260px;margin:18px auto 0">Zu den Einstellungen</button>`)}`;
    return;
  }

  const mon = ensureMonday();
  const todayKey = isoDate();

  // Alle eingeplanten Punkte – nur sichtbare, aktive Datensätze
  const planned = new Map();                // 'YYYY-MM-DD' -> [item]
  for (const it of db.state.records.values()) {
    if (it.kind !== 'item' || it.deleted || it.state !== 'active' || !it.plan?.date) continue;
    const list = db.byId(it.listId);
    if (list && (list.deleted || list.archived)) continue;
    if (!planned.has(it.plan.date)) planned.set(it.plan.date, []);
    planned.get(it.plan.date).push(it);
  }

  // Punkte mit zugewiesener Dauer, aber noch ohne Termin – Seitenbereich
  const tray = [];
  for (const it of db.state.records.values()) {
    if (it.kind !== 'item' || it.deleted || it.state !== 'active' || it.done) continue;
    if (!it.plan?.dur || it.plan.date) continue;
    const list = db.byId(it.listId);
    if (list && (list.deleted || list.archived)) continue;
    tray.push(it);
  }
  tray.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));   // neueste zuerst

  // Kopfzeile (7 Tagesspalten) und Rasterzellen parallel aufbauen
  let heads = '', cols = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i);
    const key = isoDate(d);
    const isToday = key === todayKey;
    heads += `
      <div class="cal-col-head${isToday ? ' is-today' : ''}">
        <span class="ch-day">${WEEKDAYS_SHORT[i]}</span>
        <span class="ch-date">${fmtDay(d)}</span>
        ${isToday ? '<span class="today-tag">Heute</span>' : ''}
      </div>`;

    const items = (planned.get(key) || []).slice()
      .sort((a, b) => startMinOf(a.plan) - startMinOf(b.plan));
    const reps = repeat.repeatsOn(d);
    const repTimed = reps.filter((it) => repeat.repeatTimeOn(it, key).time);
    const repAllDay = reps.filter((it) => !repeat.repeatTimeOn(it, key).time);
    cols += `<div class="cal-col${isToday ? ' is-today' : ''}" data-date="${key}">${repeatAllDayHtml(repAllDay, key)}${calEntriesHtml(items, repTimed, key)}</div>`;
  }

  // Zeitachse: 24 Stunden
  let axis = '';
  for (let h = 0; h < 24; h++) axis += `<div class="cal-hour">${String(h).padStart(2, '0')}:00</div>`;

  const grid = `
    <div class="cal-scroll" id="calScroll">
      <div class="cal-grid">
        <div class="cal-axis-head"></div>
        ${heads}
        <div class="cal-axis">${axis}</div>
        ${cols}
      </div>
    </div>`;

  v.innerHTML = `
    <div class="view-title">Kalender <span class="count">KW ${isoWeek(mon)}</span></div>
    <div class="cal-nav">
      <button class="cal-arrow" data-cal="prev" aria-label="Vorherige Woche">‹</button>
      <div class="cal-range">${weekLabel(mon)}</div>
      <button class="cal-arrow" data-cal="next" aria-label="Nächste Woche">›</button>
      <button class="cal-today" data-cal="today">Heute</button>
    </div>
    ${tray.length ? `<div class="cal-body">${traySide(tray, 'left')}${grid}${traySide(tray, 'right')}</div>` : grid}
    <div class="cal-hint">${tray.length
      ? 'Tipp: Kreis zum Abhaken – Ziehen verschiebt (♻️ fragt: alle Termine oder nur dieser). Zurück auf den Seitenbereich nimmt den Termin heraus.'
      : 'Tipp: Kreis zum Abhaken – Tipp auf eine leere Zeit plant ein To-Do ein. ♻️ = wiederkehrende Aufgabe.'}</div>`;

  bindCalendar();
  bindTrayDrag(v);
}

/** Eine Seite des Kalender-Sidebars: Hälfte der Dauer-Punkte als Chips. */
function traySide(all, side) {
  const items = all.filter((_, i) => (side === 'left' ? i % 2 === 0 : i % 2 === 1));
  if (!items.length) return '';
  return `
    <div class="cal-tray ${side}" aria-label="Punkte mit Dauer">
      ${items.map((it) => {
        const d = Number(it.plan.dur) || 60;
        const c = it.color && it.color !== 'neutral' ? ` c-${it.color}` : '';
        const label = durLabel(d);
        return `<button class="tray-item${c}" data-id="${it.id}" data-dur="${d}" title="${esc(it.text || 'Ohne Text')}">
          <span class="ti-dur">${label}</span>
          <span class="ti-text">${esc(it.text || 'Ohne Text')}</span>
        </button>`;
      }).join('')}
    </div>`;
}

/** Notiz-Rückverweis für einen Eintrag (Titel oder null). */
function noteSubOf(it) {
  const note = it.noteId ? db.byId(it.noteId) : null;
  return note && !note.deleted ? (note.title || 'Notiz ohne Titel') : null;
}

/** Wiederkehrende Punkte OHNE Uhrzeit: ganztägig am Spaltenanfang. */
function repeatAllDayHtml(items, dateKey) {
  if (!items.length) return '';
  return items.map((it, i) => {
    const c = it.color && it.color !== 'neutral' ? ` c-${it.color}` : '';
    const noteTitle = noteSubOf(it);
    const done = repeat.isDoneOn(it, dateKey);
    return `
    <button class="cal-entry repeat${c}${done ? ' done' : ''}" data-cal="repeat" data-id="${it.id}"
      style="top:${4 + i * 22}px;height:20px;left:2px;right:2px;width:auto"
      title="Wiederkehrender Punkt – ziehen für eine Uhrzeit, tippen zum Bearbeiten">
      <span class="ce-time">♻️</span>
      <span class="ce-title">${esc(it.text || 'Ohne Text')}</span>
      ${noteTitle ? `<span class="ce-sub" data-cal-note="${it.noteId}">📝 ${esc(noteTitle)}</span>` : ''}
      <span class="ce-check${done ? ' on' : ''}" data-cal-check="repeat" data-id="${it.id}" data-date="${dateKey}"
        aria-label="Als erledigt markieren" title="Als erledigt markieren">${ICON.check}</span>
    </button>`;
  }).join('');
}

/** Einträge eines Tages als positionierte Blöcke – geplante Punkte und
    zeitbezogene Wiederholungen teilen sich die Spuren nebeneinander. */
function calEntriesHtml(items, reps = [], dateKey = '') {
  const all = [
    ...items.map((it) => ({ it, s: startMinOf(it.plan), dur: Math.max(Number(it.plan?.dur) || 0, 15), rep: false })),
    ...reps.map((it) => {
      const t = repeat.repeatTimeOn(it, dateKey);
      return { it, s: minutesOf(t.time), dur: Math.max(Number(t.dur) || 30, 15), rep: true };
    }),
  ].sort((a, b) => a.s - b.s);
  if (!all.length) return '';
  const laneEnds = [];                      // Endminuten je Spur
  for (const p of all) {
    const e = Math.min(1440, p.s + p.dur);
    let lane = laneEnds.findIndex((end) => end <= p.s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    p.lane = lane;
  }
  const lanes = Math.max(1, laneEnds.length);
  return all.map((p) => calEntryHtml(p, lanes, dateKey)).join('');
}

function calEntryHtml(p, lanes, dateKey = '') {
  const { it, s, dur, lane, rep } = p;
  const list = db.byId(it.listId);
  const color = it.color && it.color !== 'neutral' ? it.color : '';
  const w = 100 / lanes;
  const top = Math.round(s / 60 * HOUR_H);
  const h = Math.max(20, Math.round(dur / 60 * HOUR_H) - 2);
  const done = rep ? repeat.isDoneOn(it, dateKey) : !!it.done;
  const noteTitle = rep ? noteSubOf(it) : null;
  const timeText = rep ? (repeat.repeatTimeOn(it, dateKey).time || '') : (it.plan.time || '');
  const sub = rep
    ? (noteTitle ? `📝 ${noteTitle}` : 'Wiederkehrend')
    : (list?.title || 'Liste');
  return `
    <button class="cal-entry${color ? ` c-${color}` : ''}${done ? ' done' : ''}${rep ? ' repeat' : ''}${h < 40 ? ' tight' : ''}"
      data-cal="${rep ? 'repeat' : 'plan'}" data-id="${it.id}"
      style="top:${top}px;height:${h}px;left:calc(${(lane * w).toFixed(2)}% + 2px);width:calc(${w.toFixed(2)}% - 4px)">
      <span class="ce-time">${esc(timeText)}</span>
      <span class="ce-title">${esc(it.text || 'Ohne Text')}</span>
      <span class="ce-sub"${noteTitle ? ` data-cal-note="${it.noteId}"` : ''}>${esc(sub)}</span>
      <span class="ce-check${done ? ' on' : ''}" data-cal-check="${rep ? 'repeat' : 'item'}" data-id="${it.id}" data-date="${dateKey}"
        aria-label="Als erledigt markieren" title="Als erledigt markieren">${ICON.check}</span>
    </button>`;
}
