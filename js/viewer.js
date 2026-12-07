// "Холболт харах" эрх: оролцогчид болон хэн хэнтэй холбогдсоныг зөвхөн харна.
// Энэ хуудаснаас юу ч өөрчлөгдөхгүй (Firestore-ийн дүрэм ч зөвхөн уншихыг зөвшөөрнө).
import { h, svg, icons, shortName, toMillis } from './ui.js?v=57';
import * as fb from './fb.js?v=57';
import { isGolden } from './matching.js?v=57';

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
  return () => {
    u1();
    u2();
  };
}

function stat(label, value) {
  return h('div', { class: 'stat stat-static' },
    h('span', { class: 'stat-value' }, String(value)),
    h('span', { class: 'stat-label' }, label));
}

export function viewerContent(ctx) {
  const { S } = ctx;
  const assign = S.view.assign || {};
  const active = S.config.state === 'active';
  const all = S.view.users || [];
  const byId = Object.fromEntries(all.map((u) => [u.id, u]));
  // Өөрийгөө (монитад оролцохгүй) жагсаалтад оруулахгүй; монита эхэлсэн бол зөвхөн холбогдсон оролцогчид.
  const me = S.user && S.user.uid;
  const users = all.filter((u) => u.id !== me && u.studentCode && (!active || byId[assign[u.id]]));
  const linked = users.filter((u) => byId[assign[u.id]]).length;
  const goldenPairs = active ? Object.keys(assign).filter((g) => isGolden(assign, g)).length / 2 : 0;

  const head = h('header', { class: 'page-head' },
    h('h1', { class: 'h-display' }, 'Холболт'),
    h('p', { class: 'muted' }, 'Танд зөвхөн харах эрх өгсөн. Энэ хуудаснаас юу ч өөрчлөгдөхгүй.'));
  const waiting = active ? null : h('p', { class: 'note' }, 'Монита эхлээгүй байна. Эхэлмэгц хэн хэнтэй холбогдсон нь энд харагдана.');

  const stats = h('div', { class: 'stats', role: 'group', 'aria-label': 'Тоон мэдээлэл' },
    stat('Оролцогч', users.length),
    stat('Холбогдсон', linked),
    stat('Алтан хос', goldenPairs));

  const search = ctx.keep('viewer:search', () => {
    const inp = h('input', { class: 'input', type: 'search', placeholder: 'Код, нэрээр хайх', 'aria-label': 'Оролцогч хайх' });
    inp.addEventListener('input', () => {
      S.view.q = inp.value.trim().toLowerCase();
      ctx.render();
    });
    return h('div', { class: 'people-tools' }, h('div', { class: 'searchbox' }, svg(icons.search), inp));
  });

  const q = S.view.q || '';
  const match = (u) => [u.studentCode, u.lastName, u.firstName, shortName(u)].some((s) => String(s || '').toLowerCase().includes(q));
  const visible = users.filter((u) => {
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
      h('td', { class: 'c-name', 'data-label': 'Нэр' }, shortName(u)),
      h('td', { class: 'c-gender', 'data-label': 'Хүйс' }, u.gender === 'male' ? 'Эр' : 'Эм'),
      h('td', { class: 'c-tcode', 'data-label': 'Монитагийн код' }, t ? t.studentCode : '—'),
      h('td', { class: 'c-tname', 'data-label': 'Монитагийн нэр' },
        t ? shortName(t) : '—',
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

  return [head, waiting, stats, search, table];
}
