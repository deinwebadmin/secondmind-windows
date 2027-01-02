/* secondmind – views/calendar-bind.js
   Kalender-Interaktion: Tray-Drag, Klicks, Termin-Drag. */

import * as db from '../db.js';
import * as S from '../sheets.js';
import * as repeat from '../repeat.js';
import { esc, fmtHM, haptic, swallowNextClick, mondayOfWeek, addDays, isoDate } from '../util.js';
import { toggleItem } from '../parts.js';
import { navigate } from '../router.js';
import { renderCalendar, ensureMonday, setCalMonday, HOUR_H, SNAP, GRID_H } from './calendar.js';

const view = () => document.getElementById('view');

/** Seitenbereich: Dauer-Punkte per Ziehen ins Raster legen – Tippen öffnet
    das Termin-Sheet. */
export function bindTrayDrag(v) {
  v.querySelectorAll('.tray-item').forEach((chip) => {
    chip.addEventListener('pointerdown', (e) => {
      e.preventDefault();                     // kein Markieren, kein Scrollen
      const id = chip.dataset.id;
      const dur = Number(chip.dataset.dur) || 60;
      const sx = e.clientX, sy = e.clientY;
      let moved = false, ghost = null, prev = null, col = null, hiCol = null, min = 0;

      const cleanup = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        ghost?.remove(); prev?.remove();
        chip.classList.remove('dragging');
        hiCol?.classList.remove('drop-target');
      };

      const move = (ev) => {
        if (!moved) {
          if (Math.abs(ev.clientX - sx) < 8 && Math.abs(ev.clientY - sy) < 8) return;
          moved = true;
          ghost = chip.cloneNode(true);
          ghost.classList.add('tray-ghost');
          ghost.style.width = `${chip.offsetWidth}px`;
          document.body.appendChild(ghost);
          chip.classList.add('dragging');
        }
        ghost.style.left = `${ev.clientX}px`;
        ghost.style.top = `${ev.clientY}px`;

        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const nc = el ? el.closest('.cal-col') : null;
        if (nc !== col) {
          prev?.remove(); prev = null;
          hiCol?.classList.remove('drop-target');
          col = nc;
          hiCol = nc;
          if (col) {
            col.classList.add('drop-target');
            prev = document.createElement('div');
            prev.className = 'cal-entry preview';
            prev.innerHTML = `<span class="ce-time"></span><span class="ce-title">${esc(chip.querySelector('.ti-text')?.textContent || '')}</span>`;
            col.appendChild(prev);
          }
        }
        if (col && prev) {
          const r = col.getBoundingClientRect();
          const m = Math.round(((ev.clientY - r.top) / HOUR_H * 60) / 15) * 15;
          min = Math.max(0, Math.min(1440 - dur, m));
          prev.style.top = `${Math.round(min / 60 * HOUR_H)}px`;
          prev.style.height = `${Math.max(20, Math.round(dur / 60 * HOUR_H) - 2)}px`;
          const t = prev.querySelector('.ce-time');
          if (t) t.textContent = fmtHM(min);
        }
      };

      const up = () => {
        const gezogen = moved, ziel = col, zeit = min;
        cleanup();
        if (gezogen && ziel) {
          db.update(id, { plan: { date: ziel.dataset.date, time: fmtHM(zeit), dur } });
          haptic(14);
          S.toast('In den Kalender gezogen');
          renderCalendar();
        } else if (!gezogen) {
          S.openPlanSheet(id);                // Tippen: Termin-Sheet (Dauer vorausgewählt)
        }
      };

      const cancel = () => cleanup();

      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
    });
  });
}


export function bindCalendar() {
  const v = view();

  v.querySelectorAll('[data-cal]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = b.dataset.cal;
      if (a === 'prev') { setCalMonday(addDays(ensureMonday(), -7)); haptic(6); renderCalendar(); }
      else if (a === 'next') { setCalMonday(addDays(ensureMonday(), 7)); haptic(6); renderCalendar(); }
      else if (a === 'today') { setCalMonday(mondayOfWeek()); haptic(6); renderCalendar(); }
      else if (a === 'plan') S.openPlanSheet(b.dataset.id);
      else if (a === 'repeat') S.openRepeatSheet(b.dataset.id);
    });
  });

  // Abhaken direkt im Kalender: geplante Punkte und Wiederholungs-Termine
  v.querySelectorAll('[data-cal-check]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = b.dataset.id;
      const rec = db.byId(id);
      if (!rec) return;
      haptic(10);
      if (b.dataset.calCheck === 'repeat') {
        repeat.markDoneOn(rec, b.dataset.date);
        S.toast(repeat.isDoneOn(rec, b.dataset.date) ? 'Termin erledigt' : 'Termin wieder offen');
      } else {
        const lst = db.byId(rec.listId);
        toggleItem(id, lst);
      }
      renderCalendar();
    });
  });

  // Notiz-Rückverweis im Eintrag: öffnet die verknüpfte Notiz
  v.querySelectorAll('[data-cal-note]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      haptic(6);
      navigate(`#/notiz/${b.dataset.calNote}`);
    });
  });

  // Leere Zeitfenster antippen: öffnet den Punkte-Wähler mit Datum und
  // Uhrzeit der getippten Fläche (statt Button unter dem Raster)
  let downX = 0, downY = 0, downCol = null;
  v.querySelectorAll('.cal-col').forEach((col) => {
    col.addEventListener('pointerdown', (e) => {
      downCol = col; downX = e.clientX; downY = e.clientY;
    });
    col.addEventListener('pointercancel', () => { downCol = null; });
    col.addEventListener('pointerup', (e) => {
      const selber = downCol === col;
      downCol = null;
      if (!selber) return;
      // Viel bewegt = Scrollen/Wischen, kein Tipp
      if (Math.abs(e.clientX - downX) > 8 || Math.abs(e.clientY - downY) > 8) return;
      if (e.target.closest('.cal-entry')) return;   // Einträge haben ihr eigenes Sheet
      const r = col.getBoundingClientRect();
      let min = Math.round(((e.clientY - r.top) / HOUR_H * 60) / 15) * 15;   // Viertelstunde
      min = Math.max(0, Math.min(23 * 60 + 45, min));
      const time = fmtHM(min);
      haptic(6);
      S.openPlanChooser({ date: col.dataset.date, time });
    });
  });

  bindCalDrag(v);

  // Raster zur aktuellen Uhrzeit führen (in fremden Wochen auf den Morgen)
  const now = new Date();
  const today = isoDate();
  const inWeek = today >= isoDate(ensureMonday()) && today <= isoDate(addDays(ensureMonday(), 6));
  const focusMin = inWeek ? now.getHours() * 60 + now.getMinutes() : 8 * 60;
  v.scrollTop = Math.max(0, Math.round(focusMin / 60 * HOUR_H) - 150);
}

/** Termine im Raster verschieben: Tag (Spalte) und Uhrzeit (Höhe) per Drag.
    Wiederholungen fragen beim Loslassen, ob der neue Zeitslot für alle
    Termine oder nur für diesen gelten soll. Ein Ablegen auf den Seiten-
   bereich nimmt den Termin (normale Punkte) bzw. die Uhrzeit (Wieder-
    holungen) wieder heraus. */
function bindCalDrag(v) {
  v.querySelectorAll('.cal-entry').forEach((entry) => {
    let pid = null, sx = 0, sy = 0, top0 = 0, newTop = 0, h = 0;
    let dragging = false, id = null, item = null, cols = [], curCol = null, trayHigh = null, trayRects = [];

    entry.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pid = e.pointerId; sx = e.clientX; sy = e.clientY; dragging = false;
      id = entry.dataset.id; item = db.byId(id);
      top0 = parseFloat(entry.style.top) || 0; newTop = top0;
      h = entry.offsetHeight;
    });

    entry.addEventListener('pointermove', (e) => {
      if (pid !== e.pointerId || (!item?.plan && !item?.repeat)) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragging) {
        if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
        dragging = true;
        entry.classList.add('dragging');
        entry.style.pointerEvents = 'none';   // sonst verdeckt der Eintrag die Drop-Ziele
        try { entry.setPointerCapture(e.pointerId); } catch { /* egal */ }
        cols = [...v.querySelectorAll('.cal-col')]
          .map((c) => ({ el: c, date: c.dataset.date, r: c.getBoundingClientRect() }));
        curCol = cols.find((c) => c.el.contains(entry)) || null;
        trayRects = [...v.querySelectorAll('.cal-tray')]
          .map((t) => ({ el: t, r: t.getBoundingClientRect() }));
        haptic(8);
      }
      newTop = Math.max(0, Math.min(GRID_H - h, Math.round((top0 + dy) / SNAP) * SNAP));
      entry.style.transform = `translate(${dx}px, ${newTop - top0}px)`;
      const over = cols.find((c) => e.clientX >= c.r.left && e.clientX <= c.r.right);
      if (over && over !== curCol) {
        curCol?.el.classList.remove('drop-target');
        curCol = over;
        curCol.el.classList.add('drop-target');
      }
      // Ablegen auf den Seitenbereich (Tray) = Termin herausnehmen
      const tray = trayRects.find((t) => e.clientX >= t.r.left && e.clientX <= t.r.right && e.clientY >= t.r.top && e.clientY <= t.r.bottom);
      const trayNow = tray ? tray.el : null;
      if (trayNow !== trayHigh) {
        trayHigh?.classList.remove('drop-target');
        trayHigh = trayNow;
        trayHigh?.classList.add('drop-target');
      }
    });

    const finish = (e, commit) => {
      if (pid === null || pid !== e.pointerId) return;
      const wasDrag = dragging;
      pid = null; dragging = false;
      if (!wasDrag) return;                 // Tap: das click-Event öffnet das Sheet
      entry.classList.remove('dragging');
      entry.style.transform = '';
      entry.style.pointerEvents = '';
      cols.forEach((c) => c.el.classList.remove('drop-target'));
      trayHigh?.classList.remove('drop-target');
      trayHigh = null;
      // Klick nach dem Ziehen unterdrücken
      swallowNextClick(entry);

      const date = curCol?.date || item.plan?.date;
      const time = fmtHM(Math.round(newTop / HOUR_H * 60));
      // Wurde auf den Seitenbereich (Tray) losgelassen? Beim pointerup prüfen
      const onTrayNow = trayRects.some((t) => e.clientX >= t.r.left && e.clientX <= t.r.right && e.clientY >= t.r.top && e.clientY <= t.r.bottom);
      if (commit) {
        if (item.repeat) {
          // Wiederholung: Scope-Frage (alle Termine vs. nur dieser Tag)
          haptic(14);
          S.openRepeatMoveSheet(id, date || curCol?.date, onTrayNow ? null : time);
        } else if (item.plan) {
          if (onTrayNow) {
            if (item.plan.date) {
              db.update(id, { plan: { ...item.plan, date: null } });
              haptic(14);
              S.toast('Zurück im Seitenbereich');
            }
          } else if (date !== item.plan.date || time !== (item.plan.time || '')) {
            db.update(id, { plan: { ...item.plan, date, time } });
            haptic(14);
            S.toast('Termin verschoben');
          }
        }
      }
      renderCalendar();
    };

    entry.addEventListener('pointerup', (e) => finish(e, true));
    entry.addEventListener('pointercancel', (e) => finish(e, false));
  });
}
