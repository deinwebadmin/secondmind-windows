/* secondmind – sheets.js
   Konkrete Sheet-Flows (Erstellen, Punkt, Tags, Farben, Links, Gemini, Wiederholungen).
   Rahmen (sheet.js), Aktionen (actions.js) und Kalender-Sheets (calendar-sheets.js) werden re-exportiert. */

import * as db from './db.js';
import * as gemini from './gemini.js';
import * as repeat from './repeat.js';
import { TAG_COLORS, WEEKDAYS, WEEKDAYS_SHORT, esc, fmtDay, haptic, isoDate, parseISO, uid } from './util.js';
import { navigate } from './router.js';
import { openSheet, toast, guardedDelete } from './sheet.js';
import { linkNoteToItem } from './actions.js';

/* ---------------- Erstellen (FAB) ---------------- */

export function openCreateMenu() {
  openSheet({
    title: 'Neu erstellen',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Schließen</button>',
    menu: `<div class="sheet-menu">
      <button class="menu-btn" data-new="note">
        <span class="mi">📝</span>
        <span class="mb"><span>Notiz</span><span class="ms">Titel, Text, Links & Fotos</span></span>
      </button>
      <button class="menu-btn" data-new="list">
        <span class="mi">✅</span>
        <span class="mb"><span>To-Do-Liste</span><span class="ms">Woche, Standard, Simpel oder Repetitiv</span></span>
      </button>
    </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelector('[data-new="note"]').onclick = () => {
        handle.close();
        const note = db.create('note', { title: '', text: '', dirty: 1 });
        haptic(8);
        navigate(`#/notiz/${note.id}`);
      };
      sheet.querySelector('[data-new="list"]').onclick = () => { handle.close(); setTimeout(openTemplatePicker, 240); };
    },
  });
}

const TEMPLATES = [
  { key: 'woche', icon: '📅', label: 'Woche', sub: '7 Wochentage, Historie, Archiv & Memory' },
  { key: 'standard', icon: '🗒', label: 'Standard', sub: 'Titel, Punkte mit Unterpunkten, alles dabei' },
  { key: 'simple', icon: '⚡️', label: 'Simpel', sub: 'Nur Liste – abgehakte Punkte verschwinden' },
  { key: 'repeat', icon: '♻️', label: 'Repetitiv', sub: 'Aufgaben, die sich täglich/wöchentlich/monatlich wiederholen' },
];

export function openTemplatePicker() {
  openSheet({
    title: 'Vorlage wählen',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Abbrechen</button>',
    menu: `<div class="sheet-menu">
      ${TEMPLATES.map((t) => `
        <button class="menu-btn" data-tpl="${t.key}">
          <span class="mi">${t.icon}</span>
          <span class="mb"><span>${t.label}</span><span class="ms">${t.sub}</span></span>
        </button>`).join('')}
    </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelectorAll('[data-tpl]').forEach((btn) => {
        btn.onclick = () => {
          const tpl = btn.dataset.tpl;
          handle.close();
          const list = db.create('list', { template: tpl, title: tpl === 'woche' ? 'Diese Woche' : '' });
          haptic(8);
          navigate(`#/liste/${list.id}`);
          if (tpl !== 'simple') setTimeout(() => openListTitleSheet(list.id), 380);
        };
      });
    },
  });
}

export function openListTitleSheet(listId) {
  const rec = db.byId(listId);
  if (!rec) return;
  openSheet({
    title: 'Listen-Titel',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn strong" data-done>Fertig</button>',
    body: `<input class="text-in" id="ttl" placeholder="Worum geht es?" value="${esc(rec.title)}" maxlength="120">`,
    onMount(sheet, handle) {
      const input = sheet.querySelector('#ttl');
      setTimeout(() => input.focus(), 320);
      const save = () => { if (db.byId(listId)) db.update(listId, { title: input.value.trim() }); };
      input.oninput = save;
      input.onkeydown = (e) => { if (e.key === 'Enter') { save(); handle.close(); } };
      sheet.querySelector('[data-done]').onclick = () => { save(); handle.close(); };
    },
  });
}

/* ---------------- Punkt-Editor ---------------- */

export const COLOR_LABELS = { neutral: 'Neutral', green: 'Erledigt/Wichtig', yellow: 'Mittlere Dringlichkeit', red: 'Dringend' };

export function openItemSheet(itemId) {
  const item = db.byId(itemId);
  if (!item || item.kind !== 'item') return;
  const list = db.byId(item.listId);
  const isWeek = list?.template === 'woche';
  const note = item.noteId ? db.byId(item.noteId) : null;

  const colors = ['neutral', 'green', 'yellow', 'red'];

  const body = `
    <textarea class="text-in" id="itext" rows="2" placeholder="Punkt beschreiben" style="resize:none;min-height:56px">${esc(item.text)}</textarea>

    <div class="settings-group" style="margin-top:16px">
      <div class="row" style="flex-direction:column;align-items:stretch;gap:10px">
        <div class="r-label">Farbe</div>
        <div class="color-dots" data-colors>
          ${colors.map((c) => `<button class="color-dot dot-${c} ${item.color === c ? 'sel' : ''}" data-color="${c}" aria-label="${COLOR_LABELS[c]}"></button>`).join('')}
        </div>
      </div>
      ${isWeek ? `
      <div class="row" style="flex-direction:column;align-items:stretch;gap:10px">
        <div class="r-label">Wochentag</div>
        <div class="seg" data-days>
          ${WEEKDAYS.map((d, i) => `<button class="${(item.day ?? -1) === i ? 'on' : ''}" data-day="${i}">${d.slice(0, 2)}</button>`).join('')}
          <button class="${(item.day ?? -1) < 0 ? 'on' : ''}" data-day="-1">–</button>
        </div>
      </div>` : ''}
      <button class="row tappable" data-note>
        <span class="r-label">Mit Notiz verknüpfen</span>
        <span class="r-value">${note ? esc(note.title || 'Notiz ohne Titel') : 'Keine'}</span>
        <span class="chev">›</span>
      </button>
      ${note ? `
      <button class="row tappable" data-open-note>
        <span class="r-label">Verknüpfte Notiz öffnen</span>
        <span class="chev">›</span>
      </button>` : ''}
    </div>

    <div class="settings-group">
      <button class="row tappable" data-archive>
        <span class="r-label">Ins Archiv verschieben</span>
        <span class="chev">›</span>
      </button>
      ${db.getSetting('memoryEnabled') ? `
      <button class="row tappable" data-memory>
        <span class="r-label">In Memory verschieben</span>
        <span class="chev">›</span>
      </button>` : ''}
      <button class="row tappable destructive" data-delete>
        <span class="r-label">Punkt löschen</span>
      </button>
    </div>
  `;

  openSheet({
    title: 'Punkt',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn strong" data-done>Fertig</button>',
    body,
    onMount(sheet, handle) {
      const ta = sheet.querySelector('#itext');
      setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 320);
      ta.oninput = () => { if (db.byId(itemId)) db.update(itemId, { text: ta.value }); };

      sheet.querySelectorAll('[data-color]').forEach((b) => {
        b.onclick = () => {
          sheet.querySelectorAll('[data-color]').forEach((x) => x.classList.remove('sel'));
          b.classList.add('sel');
          haptic(6);
          if (db.byId(itemId)) db.update(itemId, { color: b.dataset.color });
        };
      });

      sheet.querySelectorAll('[data-day]').forEach((b) => {
        b.onclick = () => {
          sheet.querySelectorAll('[data-day]').forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
          haptic(6);
          const d = Number(b.dataset.day);
          if (db.byId(itemId)) db.update(itemId, { day: d < 0 ? null : d });
        };
      });

      sheet.querySelector('[data-note]').onclick = () => {
        handle.close();
        openNotePicker({
          title: 'Notiz verknüpfen',
          current: item.noteId,
          allowUnlink: true,
          onPick: (noteId) => linkNoteToItem(itemId, noteId),
          onUnlink: () => linkNoteToItem(itemId, null),
          onCreate: () => {
            const n = db.create('note', { title: ta.value || '', text: '' });
            linkNoteToItem(itemId, n.id);
            return n.id;
          },
        });
      };

      sheet.querySelector('[data-open-note]')?.addEventListener('click', () => {
        handle.close();
        navigate(`#/notiz/${item.noteId}`);
      });

      sheet.querySelector('[data-archive]').onclick = () => {
        handle.close();
        archiveItem(itemId);
      };
      sheet.querySelector('[data-memory]')?.addEventListener('click', () => {
        handle.close();
        toMemory(itemId);
      });
      sheet.querySelector('[data-delete]').onclick = async () => {
        handle.close();
        await guardedDelete(item.text || 'Punkt', () => deleteItem(itemId));
      };
      sheet.querySelector('[data-done]').onclick = () => handle.close();
    },
  });
}

/* ---------------- Farbwahl direkt aus der Punktzeile ---------------- */

export function openItemColorSheet(itemId) {
  const item = db.byId(itemId);
  if (!item || item.kind !== 'item') return;

  const colors = ['neutral', 'green', 'yellow', 'red'];

  openSheet({
    title: 'Farbe',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn strong" data-close>Fertig</button>',
    body: `
      <div class="settings-group">
        <div class="row" style="flex-direction:column;align-items:stretch;gap:10px">
          <div class="r-label">Punkt einfärben</div>
          <div class="color-dots" data-colors>
            ${colors.map((c) => `<button class="color-dot dot-${c} ${item.color === c ? 'sel' : ''}" data-color="${c}" aria-label="${COLOR_LABELS[c] || c}"></button>`).join('')}
          </div>
        </div>
        <div class="row"><span class="r-note">Die Farbe färbt den ganzen Punkt bzw. Unterpunkt ein. „Neutral“ entfernt die Farbe.</span></div>
      </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelectorAll('[data-color]').forEach((b) => {
        b.onclick = () => {
          sheet.querySelectorAll('[data-color]').forEach((x) => x.classList.remove('sel'));
          b.classList.add('sel');
          haptic(6);
          if (db.byId(itemId)) db.update(itemId, { color: b.dataset.color });
        };
      });
    },
  });
}

export function openNotePicker({ title = 'Notiz wählen', current = null, allowUnlink = false, onPick, onUnlink, onCreate }) {
  const notes = db.recs('note').sort((a, b) => b.updatedAt - a.updatedAt);
  const rows = notes.slice(0, 60).map((n) => `
    <button class="row tappable" data-pick="${n.id}">
      <span class="r-label">${esc(n.title || 'Notiz ohne Titel')}</span>
      <span class="r-value">${n.id === current ? '✓' : ''}</span>
    </button>`).join('');

  openSheet({
    title,
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Abbrechen</button>',
    body: `
      ${onCreate ? `<button class="btn secondary" data-create style="margin-bottom:14px">＋ Neue Notiz erstellen</button>` : ''}
      ${allowUnlink && current ? `<button class="btn secondary" data-unlink style="margin-bottom:14px">Verknüpfung lösen</button>` : ''}
      <div class="settings-group">
        ${rows || '<div class="row"><span class="r-label" style="color:var(--label-2)">Noch keine Notizen</span></div>'}
      </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelector('[data-create]')?.addEventListener('click', () => {
        const id = onCreate();
        handle.close();
        if (id) navigate(`#/notiz/${id}`);
      });
      sheet.querySelector('[data-unlink]')?.addEventListener('click', () => {
        handle.close();
        onUnlink?.();
      });
      sheet.querySelectorAll('[data-pick]').forEach((b) => {
        b.onclick = () => { handle.close(); onPick?.(b.dataset.pick); };
      });
    },
  });
}

/* ---------------- Tag-Editor (mit Farben pro Tag) ---------------- */

export function openTagSheet(recordId) {
  const rec = db.byId(recordId);
  if (!rec) return;
  const tags = [...(rec.tags || [])];
  const tagColors = { ...(rec.tagColors || {}) };
  let sel = -1;                                   // ausgewählter Tag für die Farbwahl

  const all = new Set();
  for (const r of db.state.records.values()) (r.tags || []).forEach((t) => all.add(t));

  const persist = () => {
    if (!db.byId(recordId)) return;
    const colors = {};
    for (const [t, c] of Object.entries(tagColors)) {
      if (tags.includes(t) && c && c !== 'neutral') colors[t] = c;
    }
    db.update(recordId, { tags: [...tags], tagColors: colors });
  };

  const render = (sheet) => {
    // Tag-Pills: Name wählt die Farbe, × entfernt den Tag
    sheet.querySelector('[data-chips]').innerHTML = tags.length
      ? tags.map((t, i) => `
        <span class="tag-edit ${i === sel ? 'sel' : ''}">
          <button class="te-name" data-sel="${i}">
            <span class="te-dot ${tagColors[t] && tagColors[t] !== 'neutral' ? `c-${tagColors[t]}` : ''}"></span>${esc(t)}
          </button>
          <button class="te-x" data-rm="${i}" aria-label="Tag entfernen">×</button>
        </span>`).join('')
      : '<span class="r-note" style="color:var(--label-3)">Noch keine Tags</span>';
    sheet.querySelectorAll('[data-sel]').forEach((b) => {
      b.onclick = () => { sel = Number(b.dataset.sel); haptic(6); render(sheet); };
    });
    sheet.querySelectorAll('[data-rm]').forEach((b) => {
      b.onclick = () => {
        const i = Number(b.dataset.rm);
        delete tagColors[tags[i]];
        tags.splice(i, 1);
        if (sel >= tags.length) sel = tags.length - 1;
        persist();
        render(sheet);
      };
    });

    // Farbpalette für den ausgewählten Tag
    const pal = sheet.querySelector('[data-palette]');
    if (sel < 0 || !tags[sel]) {
      pal.innerHTML = '<span class="r-note" style="color:var(--label-3)">Tag antippen, um eine Farbe zu wählen.</span>';
    } else {
      const cur = tagColors[tags[sel]] || 'neutral';
      pal.innerHTML = `<div class="color-dots">${TAG_COLORS.map((c) =>
        `<button class="color-dot dot-${c} ${cur === c ? 'sel' : ''}" data-tcolor="${c}" aria-label="Farbe ${c}"></button>`).join('')}</div>`;
      pal.querySelectorAll('[data-tcolor]').forEach((b) => {
        b.onclick = () => { tagColors[tags[sel]] = b.dataset.tcolor; haptic(6); persist(); render(sheet); };
      });
    }

    // Vorschläge aus anderen Datensätzen
    const sug = [...all].filter((t) => !tags.includes(t)).slice(0, 10);
    sheet.querySelector('[data-sug]').innerHTML = sug.map((t) => `<button class="chip" data-add="${esc(t)}">${esc(t)}</button>`).join('');
    sheet.querySelectorAll('[data-add]').forEach((b) => {
      b.onclick = () => { tags.push(b.dataset.add); persist(); render(sheet); };
    });
  };

  openSheet({
    title: 'Tags',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn strong" data-done>Fertig</button>',
    body: `
      <div class="chips" data-chips style="margin-bottom:14px"></div>
      <input class="text-in" id="tagin" placeholder="Tag eingeben und Enter drücken" maxlength="30">
      <div class="grp-label" style="margin-top:16px">Farbe</div>
      <div data-palette style="margin-bottom:4px"></div>
      <div class="grp-label" style="margin-top:14px">Vorschläge</div>
      <div class="chips" data-sug></div>`,
    onMount(sheet, handle) {
      render(sheet);
      const input = sheet.querySelector('#tagin');
      setTimeout(() => input.focus(), 320);
      const add = () => {
        const v = input.value.trim().replace(/,$/, '');
        if (v && !tags.includes(v)) { tags.push(v); sel = tags.length - 1; persist(); render(sheet); }
        input.value = '';
      };
      input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      input.onblur = add;
      sheet.querySelector('[data-done]').onclick = () => { add(); handle.close(); };
    },
  });
}

/* ---------------- Farbwähler (Hintergrund) ---------------- */

/** 15 kräftige Hintergründe + „Keine Farbe“.
    Die Textfarbe rechnet cardStyle() anhand der Luminanz automatisch um
    (helle Töne = dunkle Schrift, kräftige/dunkle Töne = weiße Schrift). */
export const BG_SWATCHS = [
  '', '#FFD400', '#FFB300', '#FF8C00', '#FF5300', '#FF3B30',
  '#FF2D55', '#E11D8C', '#AF52DE', '#5E5CE6', '#0A84FF', '#00A8CC',
  '#00B386', '#34C759', '#A0703C', '#8E8E93',
];

export function openBgSheet(recordId) {
  const rec = db.byId(recordId);
  if (!rec) return;
  openSheet({
    title: 'Hintergrundfarbe',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn strong" data-done>Fertig</button>',
    body: `<div class="bg-swatches" data-sw style="margin-top:6px">
      ${BG_SWATCHS.map((c) => `<button class="bg-swatch ${(rec.bg || '') === c ? 'sel' : ''}" data-bg="${c}"
        style="background:${c || 'var(--fill)'};${c ? '' : 'color:var(--label-2);font-size:13px'}"
        aria-label="${c ? c : 'Keine Farbe'}">${c ? '' : '✕'}</button>`).join('')}
    </div>`,
    onMount(sheet, handle) {
      sheet.querySelectorAll('[data-bg]').forEach((b) => {
        b.onclick = () => {
          sheet.querySelectorAll('[data-bg]').forEach((x) => x.classList.remove('sel'));
          b.classList.add('sel');
          haptic(6);
          if (db.byId(recordId)) db.update(recordId, { bg: b.dataset.bg });
        };
      });
      sheet.querySelector('[data-done]').onclick = () => handle.close();
    },
  });
}

/* ---------------- Anhang-Auswahl (Links) ---------------- */

export function openLinkSheet(recordId) {
  const rec = db.byId(recordId);
  if (!rec) return;
  const links = rec.links || [];

  openSheet({
    title: 'Link hinzufügen',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn strong" data-done>Fertig</button>',
    body: `
      <input class="text-in" id="lu" type="url" inputmode="url" placeholder="https://…" autocapitalize="off">
      <input class="text-in" id="lt" placeholder="Bezeichnung (optional)" style="margin-top:10px">
      <button class="btn" data-add style="margin-top:14px">Hinzufügen</button>
      <div class="grp-label" style="margin-top:20px">Gespeicherte Links</div>
      <div class="attach-list" data-list></div>`,
    onMount(sheet, handle) {
      const render = () => {
        const cur = db.byId(recordId)?.links || [];
        sheet.querySelector('[data-list]').innerHTML = cur.length
          ? cur.map((l, i) => `
            <div class="attach">
              <div class="a-icon">🔗</div>
              <div class="a-body">
                <div class="a-title">${esc(l.title || l.url)}</div>
                <div class="a-sub">${esc(l.url)}</div>
              </div>
              <button class="a-del" data-rm="${i}">×</button>
            </div>`).join('')
          : '<div class="r-note" style="color:var(--label-3);padding:6px 2px">Noch keine Links</div>';
        sheet.querySelectorAll('[data-rm]').forEach((b) => {
          b.onclick = () => {
            const cur2 = [...(db.byId(recordId)?.links || [])];
            cur2.splice(Number(b.dataset.rm), 1);
            db.update(recordId, { links: cur2 });
            render();
          };
        });
      };
      render();

      sheet.querySelector('[data-add]').onclick = () => {
        const url = sheet.querySelector('#lu').value.trim();
        if (!url) return;
        const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        const title = sheet.querySelector('#lt').value.trim();
        const cur = [...(db.byId(recordId)?.links || [])];
        cur.push({ id: uid(), url: full, title });
        db.update(recordId, { links: cur });
        sheet.querySelector('#lu').value = '';
        sheet.querySelector('#lt').value = '';
        haptic(8);
        render();
      };
      sheet.querySelector('[data-done]').onclick = () => handle.close();
    },
  });
}

/* ---------------- Gemini-Chat ---------------- */

/** Chat mit Gemini – Kontext = die laut Zugriffseinstellung freigegebenen Inhalte. */
export function openGeminiChat() {
  if (!gemini.isGeminiReady()) {
    toast('Bitte zuerst in den Einstellungen Gemini aktivieren und den API-Key eintragen.');
    return;
  }

  openSheet({
    title: 'Gemini',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Schließen</button>',
    body: `
      <div class="r-note" style="margin:0 2px 10px">${esc(gemini.exposureSummary())}</div>
      <div class="gchat" id="gchatLog"></div>
      <div class="gsend">
        <input class="text-in" id="gchatIn" placeholder="Frage zu deinen Inhalten …" autocomplete="off" spellcheck="false">
        <button class="btn" id="gchatSend">Senden</button>
      </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      const log = sheet.querySelector('#gchatLog');
      const input = sheet.querySelector('#gchatIn');
      const sendBtn = sheet.querySelector('#gchatSend');

      const add = (rolle, text, klasse = '') => {
        const b = document.createElement('div');
        b.className = `gb ${rolle}${klasse ? ' ' + klasse : ''}`;
        b.textContent = text;
        log.appendChild(b);
        log.scrollTop = log.scrollHeight;
        return b;
      };

      add('ai', 'Hallo! Frag mich ruhig zu deinen freigegebenen Inhalten – z. B. „Was steht diese Woche an?“');

      const send = async () => {
        const q = input.value.trim();
        if (!q) return;
        input.value = '';
        add('user', q);
        const bubble = add('ai', 'Denkt nach …', 'busy');
        sendBtn.disabled = true;
        try {
          bubble.textContent = await gemini.askGemini(q);
        } catch (err) {
          bubble.textContent = `⚠️ ${err.message}`;
          bubble.classList.add('err');
        } finally {
          bubble.classList.remove('busy');
          sendBtn.disabled = false;
          log.scrollTop = log.scrollHeight;
        }
      };

      sendBtn.onclick = send;
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      setTimeout(() => input.focus(), 60);
    },
  });
}

/* ---------------- Wiederkehrende Punkte ---------------- */

/** Wiederkehrenden Punkt anlegen (itemId = null) oder bearbeiten. */
export function openRepeatSheet(itemId = null, listIdParam = null) {
  const it = itemId ? db.byId(itemId) : null;
  if (itemId && (!it || !it.repeat)) return;

  const listId = listIdParam || repeat.repeatListId();
  if (!listId) {
    toast('Die Wiederkehrend-Liste wurde gelöscht.');
    return;
  }

  const r0 = it?.repeat || {};
  const draft = {
    freq: r0.freq || 'daily',
    interval: Math.max(1, Number(r0.interval) || 1),
    weekday: r0.weekday ?? new Date().getDay(),
    day: r0.day || new Date().getDate(),
    start: r0.start || isoDate(),
    time: r0.time || '',
    dur: r0.dur || null,
  };

  openSheet({
    title: it ? 'Wiederholung' : 'Wiederkehrender Punkt',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Schließen</button>',
    body: `
      ${it ? '' : `<div class="rep-sheet-label">Aufgabe</div>
      <input class="text-in" id="repText" placeholder="Was wiederholt sich? (z. B. „Müll rausbringen“)"
        value="" autocomplete="off" spellcheck="false" maxlength="120">`}
      <div class="rep-sheet-label">${it ? 'Intervall' : 'Wiederholung'}</div>
      <div class="seg" id="repFreq">
        <button data-val="daily" class="${draft.freq === 'daily' ? 'on' : ''}">Täglich</button>
        <button data-val="weekly" class="${draft.freq === 'weekly' ? 'on' : ''}">Wöchentlich</button>
        <button data-val="monthly" class="${draft.freq === 'monthly' ? 'on' : ''}">Monatlich</button>
      </div>
      <div id="repOptions"></div>
      <div class="rep-sheet-label">Zeit & Dauer (optional)</div>
      <input type="time" class="text-in" id="repTime" value="${esc(draft.time)}">
      <div class="rep-dur">
        ${[null, 15, 30, 45, 60, 90, 120].map((d) => `
          <button data-dur="${d ?? ''}" class="${(draft.dur || null) === d ? 'on' : ''}">${d === null ? 'Ohne' : `${d} Min`}</button>`).join('')}
      </div>
      <button class="btn" id="repSave" style="margin-top:18px">${it ? 'Fertig' : 'Wiederholung anlegen'}</button>
    `,
    onMount(sheet, handle) {
      const opt = sheet.querySelector('#repOptions');

      const stepperHtml = (label, n) => `
        <div class="rep-row-line">
          <span class="r-label">${label}</span>
          <button class="rep-step" data-step="-1" aria-label="weniger">−</button>
          <span class="rep-step-val">${n}</span>
          <button class="rep-step" data-step="1" aria-label="mehr">＋</button>
        </div>`;

      const renderOptions = () => {
        let html = '';
        if (draft.freq === 'daily') {
          html = stepperHtml(draft.interval === 1 ? 'Jeden Tag' : `Alle … Tage`, draft.interval);
        } else if (draft.freq === 'weekly') {
          html = `
            <div class="rep-wd">
              ${[1, 2, 3, 4, 5, 6, 0].map((w) => `
                <button class="rep-wd-chip${draft.weekday === w ? ' on' : ''}" data-wd="${w}">${WEEKDAYS_SHORT[repeat.wdIdx(w)]}</button>`).join('')}
            </div>
            ${stepperHtml(draft.interval === 1 ? 'Jede Woche' : 'Alle … Wochen', draft.interval)}`;
        } else {
          html = `
            <div class="rep-row-line">
              <span class="r-label">Am</span>
              <input class="rep-day" id="repDay" type="number" min="1" max="31" value="${draft.day}">
              <span class="r-label">des Monats</span>
            </div>
            ${stepperHtml(draft.interval === 1 ? 'Jeden Monat' : 'Alle … Monate', draft.interval)}`;
        }
        opt.innerHTML = html;

        opt.querySelectorAll('[data-step]').forEach((b) => {
          b.addEventListener('click', () => {
            draft.interval = Math.min(30, Math.max(1, draft.interval + Number(b.dataset.step)));
            haptic(4);
            renderOptions();
          });
        });
        opt.querySelectorAll('.rep-wd-chip').forEach((b) => {
          b.addEventListener('click', () => {
            draft.weekday = Number(b.dataset.wd);
            haptic(4);
            renderOptions();
          });
        });
        const dayIn = opt.querySelector('#repDay');
        if (dayIn) dayIn.addEventListener('input', () => {
          draft.day = Math.min(31, Math.max(1, Number(dayIn.value) || 1));
        });
      };
      renderOptions();

      // Zeit & Dauer (optional)
      const timeIn = sheet.querySelector('#repTime');
      if (timeIn) timeIn.addEventListener('input', () => { draft.time = timeIn.value || ''; });
      sheet.querySelectorAll('.rep-dur button').forEach((b) => {
        b.addEventListener('click', () => {
          draft.dur = Number(b.dataset.dur) || null;
          sheet.querySelectorAll('.rep-dur button').forEach((x) => x.classList.toggle('on', x === b));
          haptic(4);
        });
      });

      sheet.querySelectorAll('#repFreq button').forEach((b) => {
        b.addEventListener('click', () => {
          draft.freq = b.dataset.val;
          sheet.querySelectorAll('#repFreq button').forEach((x) => x.classList.toggle('on', x === b));
          haptic(4);
          renderOptions();
        });
      });

      sheet.querySelector('[data-close]').onclick = () => handle.close();

      const save = () => {
        const text = it ? (it.text || '').trim() : sheet.querySelector('#repText').value.trim();
        if (!text) { toast('Bitte zuerst einen Text eingeben.'); return; }
        const rep = {
          freq: draft.freq,
          interval: draft.interval,
          weekday: draft.weekday,
          day: draft.day,
          start: draft.start,
          enabled: it ? it.repeat?.enabled !== false : true,
          lastDone: it?.repeat?.lastDone || null,
          time: draft.time || null,
          dur: draft.dur || null,
          exceptions: it?.repeat?.exceptions || [],
        };
        handle.close();
        if (it) db.update(it.id, { repeat: rep });
        else db.create('item', { listId, text, repeat: rep });
        haptic(10);
        toast(it ? 'Intervall aktualisiert' : 'Wiederholung angelegt');
      };
      sheet.querySelector('#repSave').onclick = save;
      if (!it) {
        const input = sheet.querySelector('#repText');
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
        setTimeout(() => input.focus(), 60);
      }
    },
  });
}

/** Nach dem Ziehen einer Wiederholung: gilt die neue Uhrzeit für alle
    Termine der Regel oder nur für den einen Tag? */
export function openRepeatMoveSheet(itemId, date, time) {
  const it = db.byId(itemId);
  if (!it?.repeat) return;
  const key = date || isoDate();
  const d = parseISO(key);
  const label = d
    ? `${WEEKDAYS[repeat.wdIdx(d.getDay())]} ${fmtDay(d)}`
    : key;
  const timeLabel = time ? `auf ${time} Uhr` : 'ohne Uhrzeit (ganztägig)';

  openSheet({
    title: 'Wiederholung verschieben',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Abbrechen</button>',
    menu: `<div class="sheet-menu">
      <button class="menu-btn" data-scope="all">
        <span class="mi">♻️</span>
        <span class="mb"><span>Für alle Wiederholungen</span><span class="ms">Zeit ${timeLabel} – ab ${label}</span></span>
      </button>
      <button class="menu-btn" data-scope="one">
        <span class="mi">📅</span>
        <span class="mb"><span>Nur für den ${label}</span><span class="ms">Einzelner Termin ${timeLabel}</span></span>
      </button>
    </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelectorAll('[data-scope]').forEach((b) => {
        b.onclick = () => {
          const rep = it.repeat;
          handle.close();
          if (b.dataset.scope === 'all') {
            db.update(it.id, { repeat: { ...rep, enabled: rep.enabled !== false, time: time || null, dur: time ? (rep.dur || 30) : (rep.dur || null) } });
            toast(time ? `Alle Wiederholungen ab ${time} Uhr` : 'Zeit für alle entfernt');
          } else {
            repeat.setException(it, key, time, time ? (repeat.repeatTimeOn(it, key).dur || 30) : undefined);
            toast(time ? `Nur ${label}: ${time} Uhr` : `Termin am ${label} ohne Zeit`);
          }
          haptic(10);
        };
      });
    },
  });
}

/** To-Do-Punkt mit einer Notiz verknüpfen (aus der Notiz heraus). */
export function openItemPicker(noteId) {
  const items = db.recs('item').filter((i) => i.state === 'active' && !i.done).slice(0, 60);
  openSheet({
    title: 'To-Do wählen',
    headLeft: '<span style="width:60px"></span>',
    headRight: '<button class="sh-btn" data-close>Abbrechen</button>',
    body: `<div class="settings-group">
      ${items.length ? items.map((it) => {
        const l = db.byId(it.listId);
        const on = (db.byId(noteId)?.linkedItems || []).includes(it.id);
        return `<button class="row tappable" data-pick="${it.id}">
          <span class="r-label">${esc(it.text || 'Ohne Text')}</span>
          <span class="r-value">${on ? '✓' : esc(l?.title || '')}</span>
        </button>`;
      }).join('') : '<div class="row"><span class="r-label" style="color:var(--label-2)">Keine offenen Punkte</span></div>'}
    </div>`,
    onMount(sheet, handle) {
      sheet.querySelector('[data-close]').onclick = () => handle.close();
      sheet.querySelectorAll('[data-pick]').forEach((b) => {
        b.onclick = () => {
          const itemId = b.dataset.pick;
          const note = db.byId(noteId);
          const item = db.byId(itemId);
          if (!note || !item) return;
          const on = (note.linkedItems || []).includes(itemId);
          linkNoteToItem(itemId, on ? null : noteId);   // beidseitig setzen/lösen
          haptic(8);
          handle.close();
        };
      });
    },
  });
}

/* Barrel-Re-Exports: Rahmen, Domaenen-Aktionen und Kalender-Sheets */
export * from './sheet.js';
export * from './actions.js';
export * from './calendar-sheets.js';
