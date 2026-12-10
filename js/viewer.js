// "Холболт харах" эрх (2-р админ): оролцогчид, тэдний профайл, хэн хэнтэй холбогдсоныг харж,
// өдрийн сэдвийг засаж, оролцогчдод мэдэгдэл илгээнэ.
import { h, svg, icons, shortName, fullName, toMillis, fmtDate, fmtDay, normDay, openDialog, confirmDialog, toast, errText } from './ui.js?v=70';
import * as fb from './fb.js?v=71';
import { isGolden, plannedGoldenCount, yearOf } from './matching.js?v=70';
import { statsPanel, courseLabel } from './admin.js?v=71';

export function startViewerSubs(S, render, loud) {
  const u1 = fb.watch.allUsers((list) => {
    S.view.users = list.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt) || String(a.studentCode).localeCompare(b.studentCode));
    S.view.ready = true;
    render();
  }, loud('viewer-users'));
  const u2 = fb.watch.allAssignments((m) => {
    S.view.assign = m;
    render();
  }, loud('viewer-assignments'));
  const u3 = fb.watch.allThumbs((m) => {
    S.view.thumbs = m;
    render();
  }, () => {});
  const u4 = fb.watch.allNotifications((list) => {
    S.view.notifications = list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    render();
  }, () => {});
  return () => {
    u1();
    u2();
    u3();
    u4();
  };
}

// Дарж шүүдэг тоон карт (админы "Оролцогчид" хэсэгтэй адил).
function stat(label, value, pressed, onClick) {
  return h('button', { class: 'stat', type: 'button', 'aria-pressed': String(pressed), onclick: onClick },
    h('span', { class: 'stat-value' }, String(value)),
    h('span', { class: 'stat-label' }, label));
}

const SUBS = [['matches', 'Холболт'], ['topics', 'Сэдэв'], ['notify', 'Мэдэгдэл']];

export function viewerContent(ctx) {
  const { S } = ctx;
  const sub = S.view.sub || 'matches';
  const nav = h('div', { class: 'subnav', role: 'tablist', 'aria-label': 'Хэсэг' },
    SUBS.map(([id, label]) =>
      h('button', {
        class: 'subnav-btn' + (sub === id ? ' active' : ''),
        type: 'button',
        role: 'tab',
        'aria-selected': sub === id ? 'true' : 'false',
        onclick: () => {
          S.view.sub = id;
          ctx.render();
        },
      }, label)));
  const head = h('header', { class: 'page-head' }, h('h1', { class: 'h-display' }, 'Холболт'));
  if (sub === 'topics') {
    const form = ctx.keep('viewer:topic', () => topicForm(ctx));
    form.sync();
    return [head, nav, form];
  }
  return [head, nav, ...(sub === 'notify' ? notifySection(ctx) : matchesSection(ctx))];
}

// Оролцогчид (өөрийгөө оруулахгүй; монита эхэлсэн бол зөвхөн холбогдсон оролцогчид).
function participants(S) {
  const assign = S.view.assign || {};
  const active = S.config.state === 'active';
  const all = S.view.users || [];
  const byId = Object.fromEntries(all.map((u) => [u.id, u]));
  const me = S.user && S.user.uid;
  return { byId, users: all.filter((u) => u.id !== me && u.studentCode && (!active || byId[assign[u.id]])) };
}

function miniAvatar(S, u) {
  const thumb = (S.view.thumbs || {})[u.id];
  return thumb
    ? h('img', { class: 'avatar-xs', src: thumb, alt: '' })
    : h('span', { class: 'avatar-xs avatar-empty', 'aria-hidden': 'true' }, (u.firstName || '?')[0].toUpperCase());
}

// Оролцогчийн профайл: зураг, овог нэр, код, хүйс, утас, hint, дургүй зүйл, Gmail, монита.
async function details(ctx, u) {
  const { S } = ctx;
  const assign = S.view.assign || {};
  const { byId } = participants(S);
  let photo = null;
  try {
    photo = await fb.getPhoto(u.id);
  } catch (_) {
    photo = (S.view.thumbs || {})[u.id] || null;
  }
  const t = byId[assign[u.id]];
  openDialog(h('div', { class: 'stack' },
    ctx.titleBlock(fullName(u), u, {
      golden: false,
      photo,
      extra: [
        ctx.cell('Gmail', u.email ? h('a', { href: 'mailto:' + u.email, class: 'tel' }, u.email) : '—', 'wide'),
        S.config.state === 'active' ? ctx.cell('Монита', t ? `${t.studentCode} ${shortName(t)}` : '—', 'wide') : null,
      ],
    })),
  { title: 'Оролцогч', wide: true });
}

function nameButton(ctx, u) {
  return h('span', { class: 'name-cell' },
    miniAvatar(ctx.S, u),
    h('button', { class: 'linklike', type: 'button', onclick: () => details(ctx, u) }, shortName(u)));
}

function matchesSection(ctx) {
  const { S } = ctx;
  const assign = S.view.assign || {};
  const active = S.config.state === 'active';
  const { byId, users } = participants(S);
  const males = users.filter((u) => u.gender === 'male').length;
  const goldenPairs = active
    ? Object.keys(assign).filter((g) => isGolden(assign, g)).length / 2
    : plannedGoldenCount(users.map((u) => ({ gender: u.gender, year: yearOf(u.studentCode) })));

  const waiting = active ? null : h('p', { class: 'note' }, 'Монита эхлээгүй байна. Эхэлмэгц хэн хэнтэй холбогдсон нь энд харагдана.');
  // Ангилал: бүгд / эрэгтэй / эмэгтэй / алтан хос (монита эхэлсэн бол).
  if (S.view.cat === 'golden' && !active) S.view.cat = '';
  const cat = S.view.cat || '';
  const change = (value) => {
    S.view.cat = cat === value ? '' : value;
    if (!value) S.view.year = '';
    ctx.render();
  };
  const stats = h('div', { class: 'stats', role: 'group', 'aria-label': 'Оролцогчдыг ангиллаар шүүх' },
    stat('Оролцогч', users.length, !cat && !S.view.year, () => change('')),
    stat('Эрэгтэй', males, cat === 'male', () => change('male')),
    stat('Эмэгтэй', users.length - males, cat === 'female', () => change('female')),
    active
      ? stat('Алтан хос', goldenPairs, cat === 'golden', () => change('golden'))
      : h('div', { class: 'stat stat-static' },
        h('span', { class: 'stat-value' }, String(goldenPairs)),
        h('span', { class: 'stat-label' }, 'Алтан хос')));
  const breakdown = statsPanel(users, S.view.thumbs || {});

  const search = ctx.keep('viewer:search', () => {
    const inp = h('input', { class: 'input', type: 'search', placeholder: 'Код, нэрээр хайх', 'aria-label': 'Оролцогч хайх' });
    inp.addEventListener('input', () => {
      S.view.q = inp.value.trim().toLowerCase();
      ctx.render();
    });
    const course = h('select', { class: 'input people-course', 'aria-label': 'Курсээр шүүх', onchange: (e) => {
      S.view.year = e.target.value;
      ctx.render();
    } });
    return h('div', { class: 'people-tools' }, h('div', { class: 'searchbox' }, svg(icons.search), inp), course);
  });
  // Курсийн сонголт: оролцогчдын элссэн оноос.
  const course = search.querySelector('.people-course');
  const years = [...new Set(users.map((u) => yearOf(u.studentCode)))].filter(Number.isFinite).sort((a, b) => b - a);
  const year = years.find((y) => String(y) === S.view.year);
  if (year === undefined) S.view.year = '';
  const options = [['', 'Бүх курс'], ...years.map((y) => [String(y), courseLabel(y)])];
  if (options.length !== course.options.length || options.some(([value, label], i) =>
    course.options[i].value !== value || course.options[i].textContent !== label)) {
    course.replaceChildren(...options.map(([value, label]) => h('option', { value }, label)));
  }
  course.value = S.view.year || '';

  const q = S.view.q || '';
  const match = (u) => [u.studentCode, u.lastName, u.firstName, shortName(u)].some((s) => String(s || '').toLowerCase().includes(q));
  const visible = users.filter((u) => {
    if (year !== undefined && yearOf(u.studentCode) !== year) return false;
    if (cat === 'male' && u.gender !== 'male') return false;
    if (cat === 'female' && u.gender === 'male') return false;
    if (cat === 'golden' && !isGolden(assign, u.id)) return false;
    if (!q) return true;
    const t = byId[assign[u.id]];
    return match(u) || (t && match(t));
  });
  const rows = visible.map((u, i) => {
    const t = byId[assign[u.id]];
    const g = active && isGolden(assign, u.id);
    return h('tr', { class: g ? 'is-golden' : null, 'data-assigned': t ? 'true' : 'false' },
      h('td', { class: 'c-num', 'data-label': '№' }, String(i + 1)),
      h('td', { class: 'c-code', 'data-label': 'Код' }, u.studentCode),
      h('td', { class: 'c-name', 'data-label': 'Нэр' }, nameButton(ctx, u)),
      h('td', { class: 'c-gender', 'data-label': 'Хүйс' }, u.gender === 'male' ? 'Эр' : 'Эм'),
      h('td', { class: 'c-tcode', 'data-label': 'Монитагийн код' }, t ? t.studentCode : '—'),
      h('td', { class: 'c-tname', 'data-label': 'Монитагийн нэр' },
        t ? nameButton(ctx, t) : '—',
        g ? h('span', { class: 'gold-mark', title: 'Алтан монита' }, ' ✦') : null));
  });

  const table = !S.view.ready
    ? h('p', { class: 'muted' }, 'Ачаалж байна…')
    : users.length
      ? h('div', { class: 'table-wrap' },
        h('table', { class: 'ptable' },
          h('thead', null, h('tr', null,
            h('th', { class: 'c-num' }, '№'),
            h('th', null, 'Код'),
            h('th', null, 'Нэр'),
            h('th', null, 'Хүйс'),
            h('th', null, 'Монитагийн код'),
            h('th', null, 'Монитагийн нэр'))),
          h('tbody', null, rows)),
        rows.length ? null : h('p', { class: 'empty' }, 'Хайлтад тохирох оролцогч алга.'))
      : h('p', { class: 'empty' }, 'Одоогоор бүртгүүлсэн оролцогч алга.');

  return [waiting, stats, breakdown, search, table];
}

// ---------- Мэдэгдэл илгээх ----------
function topicForm(ctx) {
  const { S } = ctx;
  const select = h('select', { class: 'input', id: 'viewer-topic-day' });
  const input = h('input', { class: 'input', id: 'viewer-topic-theme', maxlength: '120', required: true });
  const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Сэдэв хадгалах');
  let days = [];
  let signature;
  let selectedDay;
  let saving = false;

  function syncButton() {
    save.disabled = saving || !selectedDay || !input.value.trim() || input.value.trim() === normDay(selectedDay).theme;
  }

  function loadDay() {
    selectedDay = select.value ? days[Number(select.value)] : null;
    input.value = selectedDay ? normDay(selectedDay).theme : '';
    input.disabled = saving || !selectedDay;
    syncButton();
  }

  select.addEventListener('change', loadDay);
  input.addEventListener('input', syncButton);
  const form = h('form', { class: 'panel form' },
    h('h2', { class: 'h-section' }, 'Өдрийн сэдэв'),
    h('div', { class: 'field' }, h('label', { class: 'label', for: select.id }, 'Өдөр'), select),
    h('div', { class: 'field' }, h('label', { class: 'label', for: input.id }, 'Сэдэв'), input),
    h('div', { class: 'actions' }, save));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    saving = true;
    select.disabled = input.disabled = save.disabled = true;
    try {
      await fb.updateDayTheme(Number(select.value), selectedDay, input.value.trim());
      loadDay();
      toast('Сэдэв хадгаллаа');
    } catch (error) {
      if (error.code === 'day-changed') {
        loadDay();
        toast('Өдрийн мэдээлэл шинэчлэгдсэн байна. Дахин шалгаад хадгална уу.', 'error');
      } else {
        toast(errText(error, 'Сэдэв хадгалж чадсангүй'), 'error');
      }
    } finally {
      saving = false;
      select.disabled = !selectedDay;
      input.disabled = !selectedDay;
      syncButton();
    }
  });

  form.sync = () => {
    days = S.config.days || [];
    const next = JSON.stringify(days);
    if (next === signature) return;
    signature = next;
    const previous = select.value;
    const options = days.flatMap((day, index) => {
      if (!day) return [];
      const date = fmtDay(normDay(day).date);
      const label = date ? `${index + 1}-р өдөр · ${date}` : `${index + 1}-р өдөр`;
      return [h('option', { value: String(index) }, label)];
    });
    select.replaceChildren(...(options.length ? options : [h('option', { value: '' }, 'Тохируулсан өдөр алга')]));
    const current = String(S.config.currentDay || 0);
    const available = (value) => options.some((option) => option.value === value);
    if (available(previous)) select.value = previous;
    else if (available(current)) select.value = current;
    select.disabled = saving || !options.length;
    if (!available(previous) || input.value === normDay(selectedDay).theme) loadDay();
  };
  return form;
}

function notifySection(ctx) {
  const { S } = ctx;
  const composer = ctx.keep('viewer:composer', () => composerForm(ctx));
  composer.sync();
  const { byId } = participants(S);
  const me = S.user && S.user.uid;
  const list = S.view.notifications || [];
  const sent = h('section', { class: 'panel' },
    h('h2', { class: 'h-section' }, 'Илгээсэн мэдэгдэл'),
    list.length
      ? h('ol', { class: 'notes' }, list.map((n) => {
        const u = byId[n.to];
        return h('li', { class: 'notice' },
          h('p', { class: 'notice-to' }, n.to === 'all' ? 'Бүх оролцогчид' : u ? `${u.studentCode} ${shortName(u)}` : 'Оролцогч'),
          h('p', { class: 'notice-text' }, n.text),
          h('div', { class: 'notice-foot' },
            h('time', { class: 'notice-time' }, fmtDate(n.createdAt)),
            n.from && n.from === me
              ? h('button', {
                class: 'btn btn-small btn-ghost', type: 'button', onclick: async () => {
                  const ok = await confirmDialog({ title: 'Мэдэгдлийг устгах уу?', ok: 'Устгах', danger: true });
                  if (!ok) return;
                  fb.deleteNotification(n.id).catch((e) => toast(errText(e), 'error'));
                },
              }, 'Устгах')
              : null));
      }))
      : h('p', { class: 'empty' }, 'Илгээсэн мэдэгдэл алга.'));
  return [composer, sent];
}

function composerForm(ctx) {
  const { S } = ctx;
  const select = h('select', { class: 'input', id: 'viewer-to' });
  const text = h('textarea', { class: 'input textarea', id: 'viewer-text', rows: '4', maxlength: '1000', placeholder: 'Мэдэгдлийн агуулга' });
  const send = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Илгээх');
  let sig;
  const form = h('form', { class: 'panel form' },
    h('h2', { class: 'h-section' }, 'Мэдэгдэл илгээх'),
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'viewer-to' }, 'Хэнд'), select),
    h('div', { class: 'field' }, h('label', { class: 'label', for: 'viewer-text' }, 'Агуулга'), text),
    h('div', { class: 'actions' }, send));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = text.value.trim();
    if (!msg) {
      text.focus();
      return;
    }
    send.disabled = true;
    try {
      await fb.sendNotification(select.value, msg, S.user.uid);
      text.value = '';
      toast('Илгээлээ');
    } catch (er) {
      toast(errText(er), 'error');
    } finally {
      send.disabled = false;
    }
  });
  form.sync = () => {
    const { users } = participants(S);
    const next = users.map((u) => u.id + u.studentCode + u.lastName + u.firstName).join('|');
    if (next === sig) return;
    sig = next;
    const val = select.value || 'all';
    select.replaceChildren(
      h('option', { value: 'all' }, 'Бүх оролцогчид'),
      ...users.map((u) => h('option', { value: u.id }, `${u.studentCode} ${shortName(u)}`)));
    select.value = [...select.options].some((o) => o.value === val) ? val : 'all';
  };
  return form;
}
