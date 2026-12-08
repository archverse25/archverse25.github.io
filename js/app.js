import {
  h, svg, icons, GIFT_MINI, HERO_ART, DECO_ART, WINTER_SCENE, ensureMotifSprite, motif, setMotif, burst, toast, openDialog, confirmDialog, shortName, genderLabel, fmtPhone, fmtDate, initial, normDay, parseDay, fmtDay, fmtMoney, fmtBudget,
  toMillis, errText,
} from './ui.js?v=70';
import * as fb from './fb.js?v=70';
import { adminContent, startAdminSubs } from './admin.js?v=70';
import { viewerContent, startViewerSubs } from './viewer.js?v=70';
import { fileToAvatar, thumbFromDataUrl } from './media.js?v=70';

// ---------- Төлөв ----------
const S = {
  authReady: false,
  user: null,
  profile: undefined,
  isAdmin: undefined,
  isViewer: false,
  config: undefined,
  assignment: undefined,
  targetId: undefined,
  target: undefined,
  giverId: undefined,
  giver: undefined,
  notifications: [],
  reads: null,
  announcements: [],
  photos: {},
  inbox: [],
  outbox: [],
  tab: tabFromHash(),
  editing: false,
  seenAtOpen: 0,
  admin: { users: [], assign: {}, notifications: [], votes: [], admins: [], viewers: [], sub: sessionGet('monita:adminSub') || 'people', q: '' },
  view: { users: [], assign: {}, q: '', ready: false, thumbs: {}, notifications: [], sub: 'matches' },
  editGrant: false,
};
window.__monita = S; // алдаа шалгахад хэрэгтэй

const DEFAULT_CONFIG = { state: 'registration', finalDay: false, days: [], currentDay: 0, goldenCount: 0 };

function sessionGet(k) {
  try {
    return sessionStorage.getItem(k);
  } catch (_) {
    return null;
  }
}
function tabFromHash() {
  return (location.hash || '#home').slice(1).split('/')[0] || 'home';
}

// ---------- Сонсогчид ----------
const subs = new Map();
function sub(key, start) {
  stop(key);
  subs.set(key, start());
}
function stop(key) {
  const u = subs.get(key);
  if (u) {
    u();
    subs.delete(key);
  }
}
function stopAll(prefix) {
  for (const k of [...subs.keys()]) if (k.startsWith(prefix)) stop(k);
}
const loud = (where) => (e) => {
  console.error(where, e);
  toast(errText(e), 'error');
};
const quiet = (fn) => (e) => {
  console.warn(e && e.code);
  fn && fn();
};

// ---------- Дахин ашиглагдах элементүүд (формын бичвэр алдагдахгүй) ----------
const kept = new Map();
function keep(key, make) {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key);
}
function forget(prefix) {
  for (const k of [...kept.keys()]) if (k === prefix || k.startsWith(prefix + ':')) kept.delete(k);
}

function patch(parent, kids) {
  const list = kids
    .flat(Infinity)
    .filter((k) => k !== null && k !== undefined && k !== false)
    .map((k) => (k instanceof Node ? k : document.createTextNode(String(k))));
  const wanted = new Set(list);
  for (const n of [...parent.childNodes]) if (!wanted.has(n)) n.remove();
  list.forEach((k, i) => {
    const cur = parent.childNodes[i];
    if (cur !== k) parent.insertBefore(k, cur || null);
  });
}

// ---------- Алдааны бүртгэл ----------
// Хэрэглэгчид харагдсан алдаа болон гэнэтийн алдааг админы «Алдаа» хэсэгт хадгална.
const APP_VERSION = (() => {
  try {
    return new URL(import.meta.url).searchParams.get('v') || '';
  } catch (_) {
    return '';
  }
})();
const reportedErrors = new Set();
let leaving = false;
function reportError(where, info) {
  if (!S.user || leaving || reportedErrors.size >= 20) return;
  const raw = info && typeof info === 'object' ? info.raw || info.message || '' : String(info || '');
  const msg = (info && info.msg ? info.msg + (raw && raw !== info.msg ? ' | ' + raw : '') : raw).slice(0, 300);
  const code = String((info && info.code) || '').slice(0, 60);
  if (!msg && !code) return;
  const key = where + '|' + code + '|' + msg;
  if (reportedErrors.has(key)) return;
  reportedErrors.add(key);
  fb.logError(S.user.uid, {
    where: where.slice(0, 60), msg, code,
    page: (location.hash || '#home').slice(0, 40), ua: navigator.userAgent.slice(0, 200), v: APP_VERSION.slice(0, 10),
  }).catch(() => {});
}
// Гарах үед сонсогчид "эрх алга" алдаа өгдөг тул тэр үеийн алдааг бүртгэхгүй.
function signOutNow() {
  leaving = true;
  return fb.logOut();
}
document.addEventListener('monita:error', (ev) => reportError('харагдсан алдаа', ev.detail));
// "Script error." нь өөр домэйны скрипт (Google нэвтрэлт, браузерын өргөтгөл)-ээс ирдэг,
// дэлгэрэнгүйгүй тул засах боломжгүй. Сайтын өөрийн кодын алдаа файл, мөрийн дугаартай ирнэ.
const isForeignScriptError = (ev) => !ev.error && !ev.filename && /^script error\.?$/i.test(String(ev.message || '').trim());
window.addEventListener('error', (ev) => {
  if (isForeignScriptError(ev)) return;
  const e = ev.error || {};
  reportError('скрипт', { raw: (e.message || ev.message || '') + (ev.filename ? ` @${ev.filename.split('/').pop()}:${ev.lineno}` : ''), code: e.code });
});
window.addEventListener('unhandledrejection', (ev) => {
  const r = ev.reason || {};
  reportError('promise', { raw: r.message || String(r), code: r.code });
});

// ---------- Холбоо барих ----------
const CONTACT_URL = 'https://www.instagram.com/arxi.verse_25/';

function contactLink(text = 'Instagram: @arxi.verse_25') {
  return h('a', { class: 'linklike', href: CONTACT_URL, target: '_blank', rel: 'noopener noreferrer' }, text);
}

function siteFooter() {
  return keep('site:footer', () => h('footer', { class: 'site-foot' },
    h('span', null, 'Холбоо барих: ', contactLink())));
}

// ---------- Интернэт тасрах үед ----------
const netBar = h('div', { class: 'net-bar', role: 'status', hidden: true }, 'Интернэт тасарсан байна. Холбогдмогц автоматаар шинэчлэгдэнэ.');
document.body.appendChild(netBar);
const syncNet = () => (netBar.hidden = navigator.onLine !== false);
window.addEventListener('online', syncNet);
window.addEventListener('offline', syncNet);
syncNet();

// ---------- Утсанд суулгах ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  render();
});
window.addEventListener('appinstalled', () => {
  installEvt = null;
  toast('Утсандаа суулгалаа');
  render();
});
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_MOBILE = IS_IOS || /Android/i.test(navigator.userAgent);

// iPhone-д сайт өөрөө "Нүүр дэлгэцэнд нэмэх" цонхыг нээж чадахгүй (Apple зөвшөөрдөггүй).
// Тиймээс "Суулгах" товч Android-д шууд суулгана, iPhone-д алхам алхмаар заавар нээнэ.
const IOS_CHROME_LIKE = /CriOS|EdgiOS/.test(navigator.userAgent);
const IOS_NO_A2HS = /FxiOS|OPiOS|GSA\//.test(navigator.userAgent);
const INSTALL_DISMISS_KEY = 'monita:install:dismissed';
const G = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IG = {
  dots: G('<circle cx="12" cy="12" r="9.5"/><circle cx="7.6" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="16.4" cy="12" r="1" fill="currentColor"/>'),
  share: G('<path d="M8 9H6.5A1.5 1.5 0 0 0 5 10.5v9A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 9H16"/><path d="M12 15V3"/><path d="M8.5 6.5 12 3l3.5 3.5"/>'),
  add: G('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),
  ok: G('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12.5 2.7 2.7L16.5 9"/>'),
  kebab: G('<circle cx="12" cy="5.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="18.5" r="1.3" fill="currentColor"/>'),
  phone: G('<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 7.5v7M9 11.5l3 3 3-3"/>'),
  safari: G('<circle cx="12" cy="12" r="9.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'),
};

function canOfferInstall() {
  return !fb.isStandalone() && (!!installEvt || IS_MOBILE);
}
function installDismissed() {
  try {
    return Date.now() - Number(localStorage.getItem(INSTALL_DISMISS_KEY) || 0) < 3 * 86400000;
  } catch (_) {
    return false;
  }
}
async function startInstall() {
  if (installEvt) {
    const ev = installEvt;
    ev.prompt();
    try {
      await ev.userChoice;
    } catch (_) {
      /* */
    }
    installEvt = null;
    render();
    return;
  }
  openInstallGuide();
}

function guideStep(n, glyph, title, note) {
  return h('li', { class: 'ig-step' },
    h('span', { class: 'ig-glyph', 'data-n': String(n) }, svg(glyph)),
    h('span', { class: 'ig-text' }, h('b', null, title), note ? h('small', null, note) : null));
}
function copyLinkButton() {
  const url = location.origin + location.pathname;
  return h('button', {
    class: 'btn btn-ghost', type: 'button', onclick: async () => {
      try {
        await navigator.clipboard.writeText(url);
        toast('Линк хуулагдлаа');
      } catch (_) {
        toast(url);
      }
    },
  }, svg(icons.copy), 'Линк хуулах');
}

function openInstallGuide() {
  const embedded = isInAppBrowser();
  let parts;
  let arrow = null;
  if (IS_IOS && (embedded || IOS_NO_A2HS)) {
    parts = [
      h('p', { class: 'ig-lead' }, embedded
        ? 'Instagram, Messenger зэрэг аппын доторх хөтчөөс суулгах боломжгүй. Эхлээд Safari-д нээнэ үү.'
        : 'Энэ хөтчөөс суулгах боломжгүй. Safari-д нээгээд суулгана уу.'),
      h('ol', { class: 'ig-steps' },
        guideStep(1, IG.dots, 'Дээд талын ••• цэсийг дарна', '«Open in browser» эсвэл «Safari-д нээх»-ийг сонгоно'),
        guideStep(2, IG.safari, 'Safari дээр нэвтэрсний дараа «Суулгах»-ыг дарна', 'Эсвэл доорх товчоор линкээ хуулж Safari-д тавина')),
      h('div', { class: 'dialog-actions' }, copyLinkButton()),
    ];
  } else if (IS_IOS) {
    const steps = IOS_CHROME_LIKE
      ? [
        guideStep(1, IG.share, 'Хаягийн мөрний «Хуваалцах» (□↑) товч', 'Хаягийн мөрний баруун талд байна'),
        guideStep(2, IG.add, '«Add to Home Screen»', 'Харагдахгүй бол жагсаалтаа доош гүйлгэнэ'),
        guideStep(3, IG.ok, '«Add» дарна', 'Нүүр дэлгэцэнд Монитагийн икон гарч ирнэ'),
      ]
      : [
        guideStep(1, IG.dots, 'Safari-ийн ••• товчийг дарна', 'Хаягийн мөрний хажууд. Хуучин iPhone-д шууд □↑ товч байдаг'),
        guideStep(2, IG.share, '«Хуваалцах» (□↑)-ыг сонгоно'),
        guideStep(3, IG.add, '«Add to Home Screen»', 'Харагдахгүй бол жагсаалтаа доош гүйлгэнэ'),
        guideStep(4, IG.ok, '«Add» дарна', 'Нүүр дэлгэцэнд Монитагийн икон гарч ирнэ'),
      ];
    parts = [
      h('p', { class: 'ig-lead' }, 'iPhone дээр 4 товшилтоор суулгана:'),
      h('ol', { class: 'ig-steps' }, steps),
      h('p', { class: 'ig-note' }, 'Суулгасны дараа икон дээр дараад Google-ээр дахин нэвтэрнэ.'),
    ];
    if (!IOS_CHROME_LIKE) arrow = h('div', { class: 'ig-arrow', 'aria-hidden': 'true' }, h('span', null, 'Safari-ийн ••• товч энд'), svg(G('<path d="M12 4v15M6 13l6 6 6-6"/>')));
  } else {
    const android = /Android/i.test(navigator.userAgent);
    parts = embedded
      ? [
        h('p', { class: 'ig-lead' }, 'Аппын доторх хөтчөөс суулгах боломжгүй. Chrome-оор нээгээд суулгана уу.'),
        h('div', { class: 'dialog-actions' },
          android ? h('a', { class: 'btn btn-primary', href: `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end` }, 'Chrome-оор нээх') : null,
          copyLinkButton()),
      ]
      : [
        h('p', { class: 'ig-lead' }, 'Chrome дээр 3 товшилтоор суулгана:'),
        h('ol', { class: 'ig-steps' },
          guideStep(1, IG.kebab, 'Баруун дээд ⋮ цэсийг дарна'),
          guideStep(2, IG.phone, '«Install app» эсвэл «Add to Home screen»'),
          guideStep(3, IG.ok, '«Install» дарна', 'Нүүр дэлгэцэнд Монитагийн икон гарч ирнэ')),
      ];
  }
  openDialog(h('div', { class: 'ig' }, parts, arrow), { title: 'Монитаг утсандаа суулгах' });
  const dlg = document.querySelector('dialog.dialog:last-of-type');
  if (dlg) dlg.classList.add('install-guide');
}

function installPanel() {
  if (!canOfferInstall()) return null;
  return h('section', { class: 'panel install-panel' },
    h('h2', { class: 'h-section' }, 'Утсандаа суулгах'),
    h('p', { class: 'muted' }, 'Нүүр дэлгэцэнд Монитагийн икон нэмэгдэж, апп шиг нэг товшилтоор нээгдэнэ.'),
    h('div', { class: 'actions' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: startInstall }, 'Суулгах')));
}

// Нэвтэрсэн хүнд нүүр хуудсан дээр санал болгоно; хаавал 3 хоног гарахгүй.
function installBanner() {
  if (!S.user || !S.profile || S.tab !== 'home' || !IS_MOBILE || !canOfferInstall() || installDismissed()) return null;
  return keep('install:banner', () => h('aside', { class: 'install-banner', 'aria-label': 'Утсандаа суулгах' },
    h('img', { src: 'icons/icon-192.png', alt: '', width: 44, height: 44 }),
    h('div', { class: 'ib-text' }, h('b', null, 'Монитаг утсандаа суулгах уу?'), h('span', null, 'Нүүр дэлгэцээс нэг товшилтоор нээгдэнэ')),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: startInstall }, 'Суулгах'),
    h('button', {
      class: 'icon-btn', type: 'button', 'aria-label': 'Хаах', onclick: () => {
        try {
          localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
        } catch (_) {
          /* */
        }
        render();
      },
    }, svg(icons.close))));
}

// iPhone дээр redirect-ээр нэвтэрсний дараа үр дүн/алдааг энд авна.
if (fb.usesRedirect) {
  fb.redirectResult().catch((e) => {
    console.error(e);
    toast(errText(e, 'Нэвтрэхэд алдаа гарлаа'), 'error');
  });
}

// ---------- Нэвтрэлтийн урсгал ----------
let profileFallback;
fb.onUser((user) => {
  const prev = S.user && S.user.uid;
  S.user = user;
  S.authReady = true;
  if (!user) {
    stopAll('u:');
    stopAll('a:');
    stopAll('v:');
    stopAll('ph:');
    S.photos = {};
    S.view = { users: [], assign: {}, q: '', ready: false, thumbs: {}, notifications: [], sub: 'matches' };
    S.editGrant = false;
    Object.assign(S, {
      profile: undefined, isAdmin: undefined, isViewer: false, config: undefined, assignment: undefined, targetId: undefined,
      target: undefined, giverId: undefined, giver: undefined, notifications: [], loadError: null, reads: null,
    });
    clearTimeout(profileFallback);
    render();
    return;
  }
  if (prev === user.uid) return render();
  S.loadError = null;
  clearTimeout(profileFallback);
  // Кэшэд "байхгүй" гэж ирээд сервер удвал серверээс шууд асууна: бүртгэлгүй эсвэл холболтгүйг ялгана.
  const onCacheMiss = () => {
    clearTimeout(profileFallback);
    profileFallback = setTimeout(async () => {
      if (S.profile !== undefined || !S.user || S.user.uid !== user.uid) return;
      try {
        const fresh = await fb.serverProfile(user.uid);
        if (S.profile === undefined && S.user && S.user.uid === user.uid) S.profile = fresh;
      } catch (e) {
        if (S.profile === undefined) S.loadError = errText(e);
      }
      render();
    }, 5000);
  };
  sub('u:profile', () =>
    fb.watch.profile(user.uid, (p) => {
      clearTimeout(profileFallback);
      S.profile = p;
      if (!p) {
        S.editing = false;
        forget('form:profile');
      }
      render();
    }, (e) => {
      console.error('profile', e);
      clearTimeout(profileFallback);
      if (S.profile === undefined) S.loadError = errText(e);
      else toast(errText(e), 'error');
      render();
    }, onCacheMiss));
  sub('u:admin', () =>
    fb.watch.isAdmin(user.uid, (isAdmin) => {
      S.isAdmin = isAdmin;
      if (isAdmin) {
        if (!subs.has('a:all')) sub('a:all', () => startAdminSubs(S, render, loud));
      } else stopAll('a:');
      render();
    }, quiet(() => {
      S.isAdmin = false;
      render();
    })));
  // Админы олгосон 1 удаагийн мэдээлэл засах эрх.
  sub('u:grant', () =>
    fb.watch.editGrant(user.uid, (ok) => {
      S.editGrant = ok;
      render();
    }, quiet(() => {
      S.editGrant = false;
      render();
    })));
  // Холболт харах эрх (зөвхөн харах). Алдаа гарвал (жишээ нь эрхгүй) энгийн хэрэглэгч хэвээр, ачаалалд саад болохгүй.
  sub('u:viewer', () =>
    fb.watch.isViewer(user.email, (ok) => {
      S.isViewer = ok;
      if (ok) {
        if (!subs.has('v:all')) sub('v:all', () => startViewerSubs(S, render, loud));
      } else stopAll('v:');
      render();
    }, quiet(() => {
      S.isViewer = false;
      stopAll('v:');
      render();
    })));
  sub('u:config', () =>
    fb.watch.config((c) => {
      S.config = { ...DEFAULT_CONFIG, ...(c || {}) };
      S.configExists = !!c;
      onConfig();
      render();
    }, (e) => {
      console.error('config', e);
      if (S.config === undefined) {
        S.config = { ...DEFAULT_CONFIG };
        onConfig();
      }
      toast(errText(e), 'error');
      render();
    }));
  sub('u:notif', () => fb.watch.notifications(user.uid, onNotifications, loud('notifications')));
  sub('u:reads', () => fb.watch.reads(user.uid, (r) => {
    S.reads = r || {};
    render();
  }, () => {}));
  syncPhotos();
  render();
});

sub('pub:ann', () =>
  fb.watch.announcements((list) => {
    S.announcements = list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    render();
  }, quiet()));

function onConfig() {
  const c = S.config;
  const active = c.state === 'active';
  if (active) {
    if (!subs.has('u:inbox')) {
      sub('u:inbox', () =>
        fb.watch.letters(S.user.uid, (list) => {
          announceLetters('in', S.inbox, list, 'down');
          S.inbox = list;
          render();
        }, quiet(() => {
          S.inbox = [];
          render();
        })));
    }
    if (!subs.has('u:assign')) {
      sub('u:assign', () =>
        fb.watch.assignment(S.user.uid, (a) => {
          S.assignment = a;
          onAssignment();
          render();
        }, quiet(() => {
          S.assignment = null;
          onAssignment();
          render();
        })));
    }
  } else {
    stop('u:assign');
    stop('u:target');
    stop('u:inbox');
    stop('u:outbox');
    Object.assign(S, { assignment: undefined, targetId: undefined, target: undefined, inbox: [], outbox: [] });
    syncPhotos();
  }
  if (active && c.finalDay) {
    if (!subs.has('u:givers')) {
      sub('u:givers', () =>
        fb.watch.givers(S.user.uid, (ids) => {
          onGiver(ids[0] || null);
          render();
        }, quiet(() => {
          onGiver(null);
          render();
        })));
    }
  } else {
    stop('u:givers');
    stop('u:giver');
    Object.assign(S, { giverId: undefined, giver: undefined });
    syncPhotos();
  }
}

// Профайл зураг: өөрийн, сонгосон хүний, сүүлийн өдөр намайг сонгосон хүний.
function syncPhotos() {
  const want = new Set([S.user && S.user.uid, S.targetId, S.giverId].filter(Boolean));
  for (const k of [...subs.keys()]) {
    if (k.startsWith('ph:') && !want.has(k.slice(3))) {
      stop(k);
      delete S.photos[k.slice(3)];
    }
  }
  for (const uid of want) {
    if (subs.has('ph:' + uid)) continue;
    sub('ph:' + uid, () =>
      fb.watch.photo(uid, (d) => {
        S.photos[uid] = d;
        if (d && uid === S.user.uid) ensureThumb(d);
        render();
      }, quiet(() => {
        S.photos[uid] = null;
        render();
      })));
  }
}

// Өмнө нь оруулсан зурагт админы жагсаалтын жижиг хувилбар байхгүй бол нэг удаа үүсгэнэ.
let thumbDone = false;
async function ensureThumb(data) {
  if (thumbDone || !S.config || S.config.state === 'active') return;
  const key = 'monita:thumb:' + S.user.uid;
  try {
    if (localStorage.getItem(key) === data.length + '') return;
  } catch (_) {
    /* */
  }
  thumbDone = true;
  try {
    await fb.saveThumb(S.user.uid, await thumbFromDataUrl(data));
    localStorage.setItem(key, data.length + '');
  } catch (e) {
    console.warn('thumb', e && e.code);
  }
}

function onAssignment() {
  const t = (S.assignment && S.assignment.target) || null;
  if (t === S.targetId) return;
  S.targetId = t;
  stop('u:target');
  S.target = t ? undefined : null;
  syncPhotos();
  stop('u:outbox');
  S.outbox = [];
  if (t) {
    sub('u:outbox', () =>
      fb.watch.letters(t, (list) => {
        announceLetters('out:' + t, S.outbox, list, 'up');
        S.outbox = list;
        render();
      }, quiet(() => {
        S.outbox = [];
        render();
      })));
  }
  if (t) {
    sub('u:target', () =>
      fb.watch.user(t, (p) => {
        S.target = p;
        render();
      }, quiet(() => {
        S.target = null;
        render();
      })));
  }
}

function onGiver(id) {
  if (id === S.giverId) return;
  S.giverId = id;
  stop('u:giver');
  S.giver = id ? undefined : null;
  syncPhotos();
  if (id) {
    sub('u:giver', () =>
      fb.watch.user(id, (p) => {
        S.giver = p;
        render();
      }, quiet(() => {
        S.giver = null;
        render();
      })));
  }
}

const lettersReady = new Set();
function announceLetters(kind, before, after, incomingDir) {
  if (!lettersReady.has(kind)) {
    lettersReady.add(kind);
    return;
  }
  const known = new Set(before.map((m) => m.id));
  if (S.tab !== 'letters' && after.some((m) => !known.has(m.id) && m.dir === incomingDir)) toast('Шинэ нэргүй захидал ирлээ');
}

let notifReady = false;
// "Шинэ мэдэгдэл ирлээ"-г нэг мэдэгдэлд нэг л удаа, зөвхөн хараахан үзээгүй бол гаргана.
// (Сайт нээгдэхэд жагсаалт эхлээд кэшээс, дараа нь серверээс ирдэг тул хуучин мэдэгдэл "шинэ" мэт харагдаж болно.)
function toastedKey() {
  return 'monita:toasted:' + (S.user ? S.user.uid : '');
}
function loadToasted() {
  try {
    return new Set(JSON.parse(localStorage.getItem(toastedKey()) || '[]'));
  } catch (_) {
    return new Set();
  }
}
function saveToasted(set) {
  try {
    localStorage.setItem(toastedKey(), JSON.stringify([...set].slice(-200)));
  } catch (_) {
    /* хадгалах боломжгүй */
  }
}
function onNotifications(list) {
  list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  if (S.tab !== 'notifications') {
    const seen = lastSeen();
    const toasted = loadToasted();
    const fresh = list.filter((n) => toMillis(n.createdAt) > seen && !toasted.has(n.id));
    if (fresh.length) {
      toast('Шинэ мэдэгдэл ирлээ');
      fresh.forEach((n) => toasted.add(n.id));
      saveToasted(toasted);
    }
  }
  if (!notifReady && S.tab === 'notifications') S.seenAtOpen = lastSeen();
  notifReady = true;
  S.notifications = list;
  if (S.tab === 'notifications') markSeen();
  render();
}

function seenKey() {
  return 'monita:seen:' + (S.user ? S.user.uid : '');
}
// Уншсан төлөв: төхөөрөмж дээр болон серверт (reads/{uid}) хадгалж, ихийг нь авна.
const sentReads = {};
function serverRead(key) {
  return Math.max((S.reads && +S.reads[key]) || 0, sentReads[key] || 0);
}
function pushRead(key, value) {
  if (!S.user || value <= serverRead(key)) return;
  sentReads[key] = value;
  fb.saveReads(S.user.uid, { [key]: value }).catch((e) => console.warn('reads', e && e.code));
}
function lastSeen() {
  let local = 0;
  try {
    local = +(localStorage.getItem(seenKey()) || 0);
  } catch (_) {
    /* */
  }
  return Math.max(local, serverRead('notif'));
}
function markSeen() {
  const now = Date.now();
  try {
    localStorage.setItem(seenKey(), String(now));
  } catch (_) {
    /* хадгалах боломжгүй */
  }
  // Хэт олон бичихгүйн тулд 5 секундээс дээш зөрүүтэй үед л серверт хадгална.
  if (now - serverRead('notif') > 5000) pushRead('notif', now);
}
function unreadCount() {
  const s = lastSeen();
  return S.notifications.filter((n) => toMillis(n.createdAt) > s).length;
}

window.addEventListener('hashchange', () => {
  const t = tabFromHash();
  if (t === 'notifications' && S.tab !== 'notifications') {
    S.seenAtOpen = lastSeen();
    markSeen();
  }
  S.tab = t;
  render();
  window.scrollTo(0, 0);
});

// ---------- Дүрслэл ----------
const root = document.getElementById('app');
const screens = {};
let frame = 0;
function render() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    try {
      draw();
    } catch (e) {
      console.error(e);
      toast(errText(e, 'Дэлгэц зурахад алдаа гарлаа'), 'error');
    }
  });
}

const THEME_COLORS = { home: '#2A1450', letters: '#2A1450', profile: '#1D1A52', notifications: '#2F1447', admin: '#150E38' };
// ---------- Хөвөх дүрсүүд (зүрх, цэцэг, бэлэг, од) ----------
// Хуудас бүрт өөр холимог: нүүр бэлэг, зүрхтэй; профайл цэцэгтэй; мэдэгдэл одтой; админ тайван.
const AMBIENT_MIX = {
  home: ['heart', 'gift', 'snow', 'bauble', 'heart', 'tree', 'flower', 'spark'],
  letters: ['heart', 'snow', 'heart', 'spark', 'flower', 'heart'],
  profile: ['flower', 'snow', 'heart', 'bauble', 'flower', 'spark'],
  notifications: ['spark', 'snow', 'heart', 'gift', 'bauble'],
  admin: ['snow', 'spark', 'heart'],
};

// ---------- Том дүрс: цастай үзэгдэл, хажуугийн мод ба цасан хүн ----------
let sceneObserver = null;
function winterScene(where) {
  return keep('scene:' + where, () => {
    ensureMotifSprite();
    const el = svg(WINTER_SCENE, 'winter-scene');
    // Үзэгдэл харагдаж байх үед хажуугийн мод, цасан хүн давхардахгүйн тулд бүдгэрнэ.
    if ('IntersectionObserver' in window) {
      sceneObserver = sceneObserver || new IntersectionObserver((entries) => {
        const vis = entries.some((e) => e.isIntersecting);
        document.body.classList.toggle('scene-in-view', vis);
      }, { threshold: 0.15 });
      sceneObserver.observe(el);
    }
    return el;
  });
}
// Өргөн дэлгэц дээр хоёр талын зайд том гацуур мод, цасан хүн зогсоно.
function ensureSideFigures() {
  if (document.querySelector('.side-figures')) return;
  ensureMotifSprite();
  const NS = 'http://www.w3.org/2000/svg';
  const fig = (id, cls) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', 'side-figure ' + cls);
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    const u = document.createElementNS(NS, 'use');
    u.setAttribute('href', '#' + id);
    s.appendChild(u);
    return s;
  };
  const wrap = h('div', { class: 'side-figures', 'aria-hidden': 'true' }, fig('big-tree', 'sf-tree'), fig('snowman', 'sf-snowman'));
  document.body.appendChild(wrap);
}

// ---------- Санта Клаус чаргатайгаа нисэх ----------
// Хааяа (35–70 секунд тутам) дэлгэцийн дээд хэсгээр нисэн өнгөрч, замдаа жижиг бэлэг унагаана.
let sleighTimer = 0;
function startSleighFlights() {
  if (document.querySelector('.sleigh-fly') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  ensureMotifSprite();
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 270 100');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  const u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#sleigh');
  s.appendChild(u);
  const el = h('div', { class: 'sleigh-fly', 'aria-hidden': 'true' }, s);
  document.body.appendChild(el);
  let dropTimer = 0;
  const dropGift = () => {
    const r = el.getBoundingClientRect();
    if (r.right < 0 || r.left > window.innerWidth) return;
    const g = h('span', { class: 'gift-drop', style: { left: `${r.left + r.width * 0.22}px`, top: `${r.top + r.height * 0.4}px` } },
      motif(Math.random() < 0.7 ? 'gift' : 'heart'));
    document.body.appendChild(g);
    setTimeout(() => g.remove(), 1700);
  };
  const fly = () => {
    if (document.hidden) return schedule(8000);
    el.style.setProperty('--top', `${Math.round(90 + Math.random() * Math.min(window.innerHeight * 0.18, 140))}px`);
    el.classList.remove('flying');
    void el.offsetWidth;
    el.classList.add('flying');
    clearInterval(dropTimer);
    dropTimer = setInterval(dropGift, 1600);
  };
  el.addEventListener('animationend', () => {
    el.classList.remove('flying');
    clearInterval(dropTimer);
    schedule(35000 + Math.random() * 35000);
  });
  function schedule(ms) {
    clearTimeout(sleighTimer);
    sleighTimer = setTimeout(fly, ms);
  }
  schedule(4000);
}

// ---------- Шинэ жилийн гэрэл ба цас ----------
// Дээд цэсний доор унжсан өнгөт гэрлийн утас (хуудас солигдоход дахин зурагдахгүй).
const GARLAND_COLORS = ['#A6FAFF', '#FF9EDB', '#FFD27A', '#C7A2FF', '#8FF5D0'];
function garland() {
  return keep('garland', () => {
    const el = h('div', { class: 'garland', 'aria-hidden': 'true' });
    const fill = () => {
      const n = Math.ceil(window.innerWidth / 72) + 1;
      el.replaceChildren(...Array.from({ length: n }, (_, i) =>
        h('span', { class: 'bulb', style: { left: `${i * 72 + 36}px`, '--c': GARLAND_COLORS[i % GARLAND_COLORS.length], '--tw': `${(i * 0.37) % 2.4}s` } })));
    };
    fill();
    let t = 0;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(fill, 200);
    });
    return el;
  });
}
// Зөөлөн цас: жижиг цагаан ширхгүүд аажим унана.
function ensureSnow() {
  if (document.querySelector('.snowfall')) return;
  const wide = matchMedia('(min-width: 1000px)').matches;
  const n = wide ? 26 : 12;
  const r = (a, b) => a + Math.random() * (b - a);
  const layer = h('div', { class: 'snowfall', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const dur = r(14, 28);
    layer.appendChild(h('span', {
      class: 'flake',
      style: {
        '--x': `${r(0, 100).toFixed(1)}%`, '--y': `${r(0, 100).toFixed(1)}%`, '--s': `${r(2, 5).toFixed(1)}px`,
        '--d': `${dur.toFixed(1)}s`, '--delay': `${(-r(0, dur)).toFixed(1)}s`, '--sw': `${Math.round(r(10, 40))}px`, '--o': r(0.35, 0.8).toFixed(2),
      },
    }));
  }
  document.body.appendChild(layer);
}
let ambientEls = [];
function ensureAmbient() {
  if (ambientEls.length) return;
  ensureSnow();
  ensureSideFigures();
  startSleighFlights();
  const wide = matchMedia('(min-width: 1000px)').matches;
  const n = wide ? 16 : 8;
  const layer = h('div', { class: 'ambient', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const r = (a, b) => a + Math.random() * (b - a);
    const dur = r(28, 52);
    const item = h('span', {
      class: 'amb',
      style: {
        '--x': `${((i + r(0.1, 0.9)) / n) * 100}%`,
        '--y': `${r(5, 90)}%`,
        '--s': `${Math.round(r(wide ? 16 : 14, wide ? 34 : 26))}px`,
        '--d': `${dur.toFixed(1)}s`,
        '--delay': `${(-r(0, dur)).toFixed(1)}s`,
        '--sw': `${Math.round(r(12, 34))}px`,
        '--r': `${Math.round(r(-30, 30))}deg`,
        '--o': r(0.28, 0.55).toFixed(2),
      },
    }, motif('heart'));
    ambientEls.push(item);
    layer.appendChild(item);
  }
  document.body.appendChild(layer);
}
function updateAmbient(tab) {
  ensureAmbient();
  const mix = AMBIENT_MIX[tab] || AMBIENT_MIX.home;
  const fewer = tab === 'admin';
  ambientEls.forEach((el, i) => {
    setMotif(el.firstChild, mix[i % mix.length]);
    el.classList.toggle('amb-off', fewer && i % 3 !== 0);
  });
}

function setEnvironment(tab) {
  if (document.body.dataset.tab === tab) return;
  document.body.dataset.tab = tab;
  updateAmbient(tab);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[tab] || THEME_COLORS.home);
}

function draw() {
  setEnvironment(S.user && S.profile !== undefined ? S.tab : 'home');
  if (!S.authReady) return patch(root, [loadingView()]);
  if (!S.user) {
    screens.landing = screens.landing || h('main', { class: 'landing', id: 'main' });
    patch(screens.landing, landingContent());
    const lights = garland();
    lights.classList.add('on-top');
    return patch(root, [lights, screens.landing]);
  }
  if (S.loadError && S.profile === undefined) return patch(root, [errorView(S.loadError)]);
  if (S.profile === undefined || S.isAdmin === undefined || S.config === undefined) return patch(root, [loadingView()]);

  const tabs = availableTabs();
  if (!tabs.some((t) => t.id === S.tab)) S.tab = tabs[0].id;
  setEnvironment(S.tab);
  screens.main = screens.main || h('main', { class: 'page', id: 'main' });
  const wide = S.tab === 'admin' || S.tab === 'matches' || (S.profile && (S.tab === 'home' || S.tab === 'profile'));
  screens.main.className = 'page' + (wide ? ' page-wide' : '') + (S.tab === screens.lastTab ? '' : ' page-enter');
  screens.lastTab = S.tab;
  patch(screens.main, [tabContent(), S.tab === 'admin' || S.tab === 'matches' ? null : winterScene('main'), siteFooter()]);
  const deco = keep('bg:deco', () => svg(DECO_ART, 'bg-deco'));
  const lights = garland();
  lights.classList.remove('on-top');
  patch(root, [topbar(tabs), lights, screens.main, installBanner(), tabbar(tabs), deco]);
  if (S.tab === 'letters') markLettersSeen();
}

// ---------- Уншаагүй захидал ----------
function lettersSeenKey() {
  return 'monita:letters:' + (S.user ? S.user.uid : '');
}
function incomingLetters() {
  const myKey = (S.assignment && S.assignment.k) || '';
  return [
    ...S.inbox.filter((m) => m.dir === 'down'),
    ...S.outbox.filter((m) => m.dir === 'up' && (!m.k || m.k === myKey)),
  ];
}
function lettersSeen() {
  let local = 0;
  try {
    local = +(localStorage.getItem(lettersSeenKey()) || 0);
  } catch (_) {
    /* */
  }
  return Math.max(local, serverRead('letters'));
}
function unreadLetters() {
  const seen = lettersSeen();
  return incomingLetters().filter((m) => toMillis(m.createdAt) > seen).length;
}
function markLettersSeen() {
  const latest = Math.max(0, ...incomingLetters().map((m) => toMillis(m.createdAt)));
  if (!latest || latest <= lettersSeen()) return;
  try {
    localStorage.setItem(lettersSeenKey(), String(latest));
  } catch (_) {
    /* */
  }
  pushRead('letters', latest);
}

function errorView(msg) {
  return h('div', { class: 'loading' },
    h('div', { class: 'loading-inner' },
      svg(GIFT_MINI, 'loading-mark is-still'),
      h('div', { class: 'loading-help' },
        h('p', null, 'Мэдээлэл ачаалж чадсангүй.'),
        h('p', { class: 'small' }, msg),
        h('div', { class: 'actions' },
          h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => location.reload() }, 'Дахин ачаалах'),
          h('button', { class: 'btn btn-small', type: 'button', onclick: () => signOutNow() }, 'Гарах')))));
}

function loadingView() {
  return keep('loading', () => {
    const help = h('div', { class: 'loading-help', hidden: true },
      h('p', null, 'Ачаалахад удаж байна. Интернэт холболтоо шалгаад дахин оролдоно уу.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => location.reload() }, 'Дахин ачаалах'),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => signOutNow() }, 'Гарах')));
    const el = h('div', { class: 'loading' },
      h('div', { class: 'loading-inner' }, svg(GIFT_MINI, 'loading-mark'), h('span', { class: 'sr-only' }, 'Ачаалж байна'), help));
    // Ачаалах дэлгэц 12 секундээс удаан харагдвал тусламж гаргана.
    let timer = 0;
    let wasShown = false;
    const check = () => {
      const shown = el.isConnected;
      if (shown && !wasShown) {
        help.hidden = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (el.isConnected) help.hidden = false;
        }, 12000);
      }
      if (!shown) clearTimeout(timer);
      wasShown = shown;
    };
    new MutationObserver(check).observe(document.getElementById('app'), { childList: true });
    setTimeout(check, 0);
    return el;
  });
}

function availableTabs() {
  // Холболт харагч (монитад оролцохгүй, админ биш): ганц "Холболт" хуудас.
  if (S.isViewer && !S.isAdmin) return [{ id: 'matches', label: 'Холболт', icon: 'grid' }];
  const t = [{ id: 'home', label: 'Нүүр', icon: 'home' }];
  if (S.profile) {
    t.push({ id: 'letters', label: 'Захидал', icon: 'mail', badge: S.tab === 'letters' ? 0 : unreadLetters() });
    t.push({ id: 'profile', label: 'Профайл', icon: 'user' });
    t.push({ id: 'notifications', label: 'Мэдэгдэл', icon: 'bell', badge: unreadCount() });
  }
  if (S.isViewer) t.push({ id: 'matches', label: 'Холболт', icon: 'grid' });
  if (S.isAdmin) t.push({ id: 'admin', label: 'Админ', icon: 'shield' });
  return t;
}

function tabLink(t) {
  const on = S.tab === t.id;
  return h('a', { class: 'tab' + (on ? ' active' : ''), href: '#' + t.id, 'aria-current': on ? 'page' : null },
    svg(icons[t.icon]),
    h('span', { class: 'tab-label' }, t.label),
    t.badge ? h('span', { class: 'badge', 'aria-label': `${t.badge} шинэ` }, String(t.badge)) : null);
}

function topbar(tabs) {
  return h('header', { class: 'topbar' },
    h('div', { class: 'topbar-inner' },
      h('a', { class: 'brand', href: '#home', 'aria-label': 'Монита, нүүр хуудас' }, svg(GIFT_MINI, 'brand-mark'), h('span', { class: 'brand-name' }, 'Монита')),
      tabs.length > 1 ? h('nav', { class: 'tabs', 'aria-label': 'Үндсэн цэс' }, tabs.map(tabLink)) : h('span', { class: 'spacer' }),
      h('button', { class: 'icon-btn', type: 'button', title: 'Гарах', 'aria-label': 'Гарах', onclick: () => signOutNow() }, svg(icons.logout))));
}

function tabbar(tabs) {
  if (tabs.length < 2) return null;
  return h('nav', { class: 'tabbar', 'aria-label': 'Үндсэн цэс' }, tabs.map(tabLink));
}

function tabContent() {
  if (S.tab === 'admin' && S.isAdmin) {
    return adminContent({ S, keep, forget, render, adFigure, titleBlock, cell });
  }
  if (S.tab === 'matches' && S.isViewer) return viewerContent({ S, keep, render, titleBlock, cell });
  if (!S.profile) return registerContent();
  if (S.tab === 'profile') return profileContent();
  if (S.tab === 'notifications') return notificationsContent();
  if (S.tab === 'letters') return lettersContent();
  return homeContent();
}

// ---------- Нэвтрэх хуудас ----------
const GOOGLE_G = `<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

function isInAppBrowser() {
  return /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|KAKAOTALK|TikTok|musical_ly|Snapchat|Twitter|; wv\)/i.test(navigator.userAgent);
}

function landingContent() {
  return [
    keep('landing:art', () => h('div', { class: 'hero-art-wrap' }, svg(HERO_ART, 'hero-figure'),
      h('div', { class: 'hero-motifs', 'aria-hidden': 'true' },
        [['heart', 'hm1'], ['snow', 'hm2'], ['gift', 'hm3'], ['spark', 'hm4'], ['bauble', 'hm5'], ['tree', 'hm6'], ['flower', 'hm7']].map(([k, c]) => motif(k, 'hero-motif ' + c))))),
    keep('landing:text', () =>
      h('section', { class: 'hero' },
        h('p', { class: 'hero-eyebrow' }, 'ARXI.VERSE-25'),
        h('h1', { class: 'wordmark' }, 'Монита'),
        h('p', { class: 'hero-sub' }, 'Архитектурын ангийн шинэ жилийн нууц бэлэг'))),
    keep('landing:signin', signInBlock),
    howToView(false),
    announcementsSection(),
    winterScene('landing'),
    keep('landing:vertical', () => h('div', { class: 'vertical-mark', 'aria-hidden': 'true' }, 'MUST ARCHITECTURE')),
    siteFooter(),
  ];
}

function signInBlock() {
  const err = h('p', { class: 'field-error', role: 'alert' });
  const btn = h('button', { class: 'btn btn-google', type: 'button' }, svg(GOOGLE_G, 'g-logo'), h('span', null, 'Google-ээр нэвтрэх'));
  const embedded = isInAppBrowser();
  // iPhone-ийн Chrome, Firefox зэрэгт firebaseapp.com дээрх нэвтрэлтийн цонх хоосон гацдаг.
  const iosOther = IS_IOS && !embedded && !fb.usesRedirect && /CriOS|EdgiOS|FxiOS|OPiOS/.test(navigator.userAgent);
  const browserHelp = h('div');
  const block = h('section', { class: 'signin' }, btn, err, browserHelp);
  if (embedded) browserHelp.append(inAppNotice());
  else if (iosOther) browserHelp.append(inAppNotice('iPhone-ийн Chrome дээр Google нэвтрэлт хоосон цагаан хуудсан дээр гацаж магадгүй.', true));
  btn.addEventListener('click', async () => {
    err.textContent = '';
    if (!embedded && !iosOther) browserHelp.replaceChildren();
    btn.disabled = true;
    try {
      await fb.signIn();
    } catch (e) {
      const silent = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];
      if (!silent.includes(e.code)) err.textContent = errText(e, 'Нэвтрэхэд алдаа гарлаа');
      if (!embedded && fb.isStandalone()) {
        browserHelp.append(inAppNotice('Апп дотор Google нэвтрэлт дууссангүй.'));
      }
    } finally {
      btn.disabled = false;
    }
  });
  return block;
}

function inAppNotice(message = 'Instagram, Messenger, Facebook-ийн дотоод хөтөч Google-ээр нэвтрэхийг хязгаарладаг.', safariOnly = false) {
  const url = location.origin + location.pathname;
  const android = /Android/i.test(navigator.userAgent);
  const urlText = h('code', { class: 'inapp-url' }, url);
  const warningIcon = svg('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.7 2.8 18a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg>', 'inapp-icon');
  return h('aside', { class: 'inapp', 'aria-label': 'Нэвтрэх анхааруулга' },
    h('div', { class: 'inapp-heading' }, warningIcon,
      h('div', null, h('p', { class: 'inapp-kicker' }, 'Анхааруулга'),
        h('h2', { class: 'inapp-title' }, safariOnly ? 'Safari-аар нээгээд нэвтэрнэ үү' : 'Хөтчөөр нээгээд нэвтэрнэ үү'))),
    h('p', { class: 'inapp-message' }, message, safariOnly ? ' Линкээ хуулж Safari дээр нээгээд Google-ээр нэвтэрнэ үү.' : ' Сайтыг Chrome эсвэл Safari дээр нээгээд Google-ээр нэвтэрнэ үү.'),
    urlText,
    h('div', { class: 'inapp-actions' },
      android
        ? h('a', { class: 'btn btn-primary', href: `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end` }, 'Chrome-оор нээх')
        : null,
      h('button', {
        class: 'btn btn-ghost', type: 'button', onclick: async () => {
          try {
            await navigator.clipboard.writeText(url);
            toast('Линк хуулагдлаа');
          } catch (_) {
            const r = document.createRange();
            r.selectNodeContents(urlText);
            const sel = getSelection();
            sel.removeAllRanges();
            sel.addRange(r);
          }
        },
      }, svg(icons.copy), 'Линк хуулах')));
}

// ---------- Зар ----------
const fileCache = new Map();
let io;
function lazyLoad(img, id) {
  const load = () => {
    if (fileCache.has(id)) {
      img.src = fileCache.get(id);
      return;
    }
    fb.loadFile(id).then((data) => {
      if (data) {
        fileCache.set(id, data);
        img.src = data;
      }
    }).catch((e) => console.warn('ad', e));
  };
  if (!('IntersectionObserver' in window)) return load();
  io = io || new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        io.unobserve(en.target);
        en.target.__load && en.target.__load();
      }
    }
  }, { rootMargin: '400px' });
  img.__load = load;
  io.observe(img);
}

function adFigure(a) {
  const fig = h('figure', { class: 'ad' });
  const files = a.files || [];
  if (!files.length) return fig;
  const ratio = (a.ratios && a.ratios[0]) || 1.414;
  const img = h('img', { class: 'ad-img', alt: 'Зар', style: { aspectRatio: `1 / ${ratio}` } });
  fig.append(h('button', { class: 'ad-page', type: 'button', 'aria-label': a.title ? `${a.title}: зургийг томруулж харах` : 'Зарыг томруулж харах', onclick: () => openAd(a) },
    img,
    files.length > 1 ? h('span', { class: 'ad-count' }, `${files.length} хуудас`) : null));
  lazyLoad(img, files[0]);
  return fig;
}

function openAd(a) {
  const pages = (a.files || []).map((id) => {
    const img = h('img', { class: 'lightbox-img', alt: 'Зар' });
    if (fileCache.has(id)) img.src = fileCache.get(id);
    else fb.loadFile(id).then((d) => d && (img.src = d));
    return img;
  });
  openDialog(h('div', { class: 'lightbox' }, pages), { title: a.title || 'Зар', wide: true });
}

function announcementsSection() {
  const list = S.announcements;
  if (!list.length) return null;
  return h('section', { class: 'ads' },
    h('h2', { class: 'h-section' }, 'Зар'),
    h('div', { class: 'ads-grid' }, list.map((a) => keep('ann:' + a.id, () => adFigure(a)))));
}

// ---------- Мэдээллийн хүснэгт (архитектур зургийн хүснэгт шиг) ----------
function cell(label, value, cls = '') {
  return h('div', { class: 'tb-cell ' + cls }, h('span', { class: 'tb-label' }, label), h('span', { class: 'tb-value' }, value));
}

function avatar(p, photo, cls = 'avatar') {
  if (photo) return h('img', { class: cls, src: photo, alt: '' });
  return h('span', { class: cls + ' avatar-empty', 'aria-hidden': 'true' }, initial(p && p.firstName));
}

// variant: 'target' — таны бэлэг өгөх хүн, 'giver' — танд бэлэг өгсөн хүн.
const VARIANT_TAG = { target: 'Та бэлэг өгнө', giver: 'Танд бэлэг өгсөн' };
function titleBlock(title, p, { golden = false, note = null, extra = null, photo, variant = null } = {}) {
  const pic = photo !== undefined ? photo : S.photos[p.uid || p.id];
  return h('article', { class: 'tblock' + (golden ? ' golden' : '') + (variant ? ' v-' + variant : '') },
    h('header', { class: 'tb-head' },
      h('div', { class: 'tb-who' }, avatar(p, pic), h('h2', { class: 'tb-title' }, title)),
      golden ? h('span', { class: 'tb-badge' }, motif('heart', 'motif-inline'), 'Алтан монита', motif('heart', 'motif-inline'))
        : variant ? h('span', { class: 'tb-tag' }, motif(variant === 'target' ? 'gift' : 'heart', 'motif-inline'), VARIANT_TAG[variant]) : null),
    note ? h('p', { class: 'tb-note' }, note) : null,
    h('div', { class: 'tb-grid' },
      cell('Овог', p.lastName),
      cell('Нэр', p.firstName),
      cell('Оюутны код', p.studentCode, 'code'),
      cell('Хүйс', genderLabel(p.gender)),
      cell('Утас', h('a', { href: 'tel:' + p.phone, class: 'tel' }, fmtPhone(p.phone)), 'wide'),
      cell('Hint', p.wishes || '—', 'wide pre'),
      p.dislikes ? cell('Дургүй зүйл', p.dislikes, 'wide pre') : null,
      extra));
}

// ---------- Нүүр ----------
function homeContent() {
  const c = S.config;
  const out = [];
  if (c.state !== 'active') {
    out.push(h('section', { class: 'intro' },
      h('h1', { class: 'h-display' }, 'Монита эхлээгүй байна'),
      h('p', { class: 'lead' }, 'Эхлэхээс өмнө профайлаа засах боломжтой.'),
      countdownView(),
      h('a', { class: 'btn btn-ghost', href: '#profile' }, S.photos[S.user.uid] ? 'Профайл харах' : 'Профайл зураг оруулах')));
    out.push(targetPlaceholder());
    return [h('div', { class: 'home-pre' }, out), howToView(true), announcementsSection()];
  }
  out.push(countdownView());
  out.push(daySection(c));
  const left = [];
  const goldenReveal = c.finalDay && S.giverId && S.giverId === S.targetId && S.target;
  if (goldenReveal) {
    left.push(wrapped('gold:' + S.targetId, titleBlock('Таны монита', S.target, { golden: true, note: 'Та хоёр бие биенээ сонгосон алтан монита байлаа.' }), 'Сүүлийн өдрийн нууцыг нээх', true));
  } else {
    if (c.finalDay) left.push(revealSection());
    left.push(targetSection());
  }
  const colL = keep('home:left', () => h('div', { class: 'home-col home-single' }));
  patch(colL, left);
  out.push(colL);
  out.push(announcementsSection());
  return out;
}

// Бэлгийн хайрцаг шиг нээгддэг карт (нэг удаа).
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function openedKey(key) {
  return 'monita:opened:' + S.user.uid + ':' + key;
}
function isOpened(key) {
  try {
    return localStorage.getItem(openedKey(key)) === '1';
  } catch (_) {
    return true;
  }
}
function wrapped(key, card, label, golden = false) {
  if (isOpened(key)) return card;
  const box = keep('wrap:' + key, () => {
    const el = h('div', { class: 'giftwrap' + (golden ? ' gold' : '') });
    const slot = h('div', { class: 'gift-slot', 'aria-hidden': 'true' });
    const cover = h('button', { class: 'gift-cover', type: 'button' },
      h('span', { class: 'wrap-motifs', 'aria-hidden': 'true' },
        (golden ? ['heart', 'heart', 'snow', 'heart'] : ['heart', 'snow', 'bauble', 'gift']).map((k, i) => motif(k, 'wrap-motif wm' + (i + 1)))),
      svg(GIFT_MINI, 'gift-cube'),
      h('span', { class: 'gift-label' }, label),
      h('span', { class: 'gift-hint' }, 'Нээх'));
    cover.addEventListener('click', () => {
      el.classList.add('opening');
      burst(cover, golden ? { kinds: ['heart', 'heart', 'spark'], count: 24, spread: 150 } : { count: 18, spread: 130 });
      setTimeout(() => {
        try {
          localStorage.setItem(openedKey(key), '1');
        } catch (_) {
          /* */
        }
        render();
      }, REDUCED ? 0 : 950);
    });
    el._slot = slot;
    el.append(slot, cover);
    return el;
  });
  box._slot.replaceChildren(card);
  return box;
}

// Өдрүүдийн шугам: өдөр бүрийн дугаар ба огноо.
function dimString(days, cur) {
  return h('ol', { class: 'dimstring', 'aria-label': 'Монитагийн өдрүүд' },
    days.map((d, i) => {
      const p = parseDay(d.date);
      return h('li', {
        class: 'dim-seg' + (i < cur ? ' past' : '') + (i === cur ? ' current' : ''),
        'aria-current': i === cur ? 'step' : null,
      },
      h('span', { class: 'dim-num' }, String(i + 1), h('span', { class: 'dim-num-word' }, '-р өдөр')),
      h('span', { class: 'dim-bar' }),
      p ? h('span', { class: 'dim-date' }, `${p.mo}/${p.d}`) : null);
    }));
}

// Огнооны хавтан: он, сар, өдөр, гараг.
function dateTile(iso) {
  const p = parseDay(iso);
  if (!p) return null;
  return h('div', { class: 'date-tile', 'aria-hidden': 'true' },
    h('span', { class: 'dt-year' }, `${p.y} он`),
    h('span', { class: 'dt-month' }, `${p.mo}-р сар`),
    h('span', { class: 'dt-day' }, String(p.d)),
    h('span', { class: 'dt-week' }, p.wd));
}

// ---------- Хэрхэн оролцох вэ ----------
const HOW_TO = [
  ['Бүртгүүлэх', 'Google-ээр нэвтэрч, мэдээллээ бөглөнө.'],
  ['Монитаа харах', 'Монита эхлэхэд таны бэлэг өгөх хүн нүүр хуудсанд гарна.'],
  ['Бэлгээ өгөх', 'Өдөр бүрийн сэдвийн дагуу бэлгээ нууцаар өгнө. Нэргүй захидлаар харилцаж болно.'],
  ['Илчлэлт', 'Сүүлийн өдөр хэн хэнийг сонгосон, алтан монита хэн байсан нь илчлэгдэнэ.'],
];
function howToView(registered) {
  return keep('howto:' + (registered ? 'in' : 'out'), () =>
    h('section', { class: 'howto', 'aria-labelledby': 'howto-h-' + (registered ? 'in' : 'out') },
      h('h2', { class: 'h-section with-motif', id: 'howto-h-' + (registered ? 'in' : 'out') }, motif('tree', 'motif-head'), 'Хэрхэн оролцох вэ'),
      h('ol', { class: 'howto-steps' }, HOW_TO.map(([t, d], i) =>
        h('li', { class: 'howto-step' + (registered && i === 0 ? ' done' : '') },
          h('span', { class: 'howto-num', 'aria-hidden': 'true' }, registered && i === 0 ? '✓' : String(i + 1)),
          h('div', null, h('p', { class: 'howto-title' }, t), h('p', { class: 'howto-desc' }, d)))))));
}

// ---------- Тоолуур ----------
// Монита эхлэх (бүртгэлийн үед) эсвэл сүүлийн өдөр хүртэл (явагдаж байх үед) үлдсэн хугацаа.
function countdownTarget() {
  const c = S.config;
  const now = Date.now();
  if (c.state !== 'active' && c.startAt > now) return { at: c.startAt, label: 'Монита эхлэхэд' };
  if (c.state === 'active' && !c.finalDay && c.finalAt > now) return { at: c.finalAt, label: 'Сүүлийн өдөр хүртэл' };
  return null;
}
function countdownView() {
  const el = keep('countdown', () => {
    const label = h('p', { class: 'cd-label' });
    const units = h('div', { class: 'cd-units' });
    const when = h('p', { class: 'cd-when' });
    const box = h('section', { class: 'countdown', role: 'timer', 'aria-live': 'off' }, label, units, when);
    box.tick = () => {
      const t = countdownTarget();
      box.hidden = !t;
      if (!t) return;
      const left = Math.max(0, t.at - Date.now());
      const d = Math.floor(left / 86400000);
      const hh = Math.floor((left % 86400000) / 3600000);
      const mm = Math.floor((left % 3600000) / 60000);
      label.replaceChildren(motif('snow', 'motif-inline'), ' ' + t.label);
      const parts = (d > 0 ? [[d, 'өдөр']] : []).concat([[hh, 'цаг'], [mm, 'минут']]);
      units.replaceChildren(...parts.map(([n, u]) =>
        h('span', { class: 'cd-unit' }, h('span', { class: 'cd-num' }, String(n).padStart(u === 'өдөр' ? 1 : 2, '0')), h('span', { class: 'cd-word' }, u))));
      when.textContent = fmtDate(t.at);
    };
    return box;
  });
  el.tick();
  return countdownTarget() ? el : null;
}
setInterval(() => {
  const el = document.querySelector('.countdown');
  if (el && el.tick) {
    const had = !el.hidden;
    el.tick();
    if (had && el.hidden) render();
  }
}, 20000);

// Төсөв, хүлээлгэн өгөх цаг, газар.
function dayFacts(day) {
  const facts = [
    fmtBudget(day) ? ['Төсөв', fmtBudget(day)] : null,
    day.time ? ['Хүлээлгэн өгөх цаг', day.time] : null,
    day.place ? ['Газар', day.place] : null,
  ].filter(Boolean);
  if (!facts.length) return null;
  return h('dl', { class: 'day-facts' }, facts.map(([k, v]) => h('div', { class: 'fact' }, h('dt', null, k), h('dd', null, v))));
}

function daySection(c) {
  const days = (c.days || []).map(normDay);
  const cur = Math.min(c.currentDay || 0, Math.max(days.length - 1, 0));
  const day = days[cur] || normDay(null);
  const theme = day.theme.trim();
  const label = days.length ? `${cur + 1}-р өдрийн сэдэв` : 'Монита явагдаж байна';
  const full = fmtDay(day.date);
  return h('section', { class: 'day panel' + (c.finalDay ? ' final' : '') + (day.files.length ? ' has-media' : '') + (parseDay(day.date) ? ' has-date' : '') },
    days.length > 1 ? dimString(days, cur) : null,
    h('div', { class: 'day-body' },
      dateTile(day.date),
      h('div', { class: 'day-text' },
        h('p', { class: 'day-label' }, motif('flower', 'motif-inline'), label, c.finalDay ? h('span', { class: 'final-pill' }, 'Сүүлийн өдөр') : null),
        theme ? h('p', { class: 'day-theme' }, theme) : null,
        full ? h('p', { class: 'day-date' }, h('span', { class: 'sr-only' }, 'Огноо: '), full) : null),
      day.desc || dayFacts(day) ? h('div', { class: 'day-more' }, day.desc ? h('p', { class: 'day-desc' }, day.desc) : null, dayFacts(day)) : null,
      day.files.length
        ? h('div', { class: 'day-media' }, keep('daymedia:' + day.files[0], () =>
          adFigure({ id: 'day-' + day.files[0], files: day.files, ratios: day.ratios, title: theme || label })))
        : null));
}

function waiting() {
  return h('div', { class: 'tblock skeleton', 'aria-busy': 'true' }, h('span', { class: 'sr-only' }, 'Ачаалж байна'));
}

// ---------- Нэргүй захидал ----------
// ---------- Нэргүй захидал: Instagram-ын чатын жагсаалт шиг ----------
// Мөр бүр хураагдсан байна; дээр нь дарахад тэр чат доош сунаж бүтнээрээ гарна.
let openThread = '';
function threadSeenKey(kind) {
  return `monita:thread:${kind}:${S.user ? S.user.uid : ''}`;
}
function threadSeen(kind) {
  try {
    const v = localStorage.getItem(threadSeenKey(kind));
    if (v !== null) return +v || 0;
    // Анх удаа: өмнө нь нүүр хуудсыг үзсэн хугацаагаар эхлүүлнэ.
    const init = lettersSeen();
    localStorage.setItem(threadSeenKey(kind), String(init));
    return init;
  } catch (_) {
    return 0;
  }
}
function markThreadSeen(kind, ms) {
  try {
    if (ms > threadSeen(kind)) localStorage.setItem(threadSeenKey(kind), String(ms));
  } catch (_) {
    /* хадгалах боломжгүй */
  }
}
// "1 мин", "3 цаг", "2 өдөр"
function relTime(ms) {
  const min = Math.floor((Date.now() - ms) / 60000);
  if (min < 1) return 'дөнгөж сая';
  if (min < 60) return `${min} мин`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} цаг`;
  const d = Math.floor(hr / 24);
  if (d < 7) return `${d} өдөр`;
  const dt = new Date(ms);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

function lettersContent() {
  const head = h('header', { class: 'page-head' }, h('h1', { class: 'h-display' }, 'Захидал'));
  if (S.config.state !== 'active') {
    return [head, h('section', { class: 'panel letters-panel' }, h('p', { class: 'muted' }, 'Монита эхлээгүй байна.'))];
  }
  const lp = keep('letters', () => lettersPanel());
  lp.sync();
  return [head, lp];
}

function lettersPanel() {
  const threads = h('ul', { class: 'threads' });
  const el = h('section', { class: 'panel letters-panel' }, threads);
  el.sync = () => {
    const kids = [];
    if (S.target) kids.push(keep('letters:out', () => letterThread('out')));
    kids.push(keep('letters:in', () => letterThread('in')));
    kids.forEach((t) => t.sync());
    patch(threads, kids);
  };
  return el;
}

function letterThread(kind) {
  const out = kind === 'out';
  const list = h('ol', { class: 'letters' });
  const empty = h('p', { class: 'muted small' });
  const ta = h('textarea', {
    class: 'input textarea letter-input', rows: '3', maxlength: '500',
    placeholder: out ? 'Монитадаа нэрээ нуугаад бичээрэй' : 'Таныг сонгосон хүнд хариу бичих',
    'aria-label': out ? 'Монитадаа захидал' : 'Хариу захидал',
  });
  const send = h('button', { class: 'btn btn-primary btn-small', type: 'submit' }, 'Илгээх', motif('heart', 'motif-inline'));
  const form = h('form', { class: 'letter-form' }, ta, h('div', { class: 'actions' }, send));
  let last;
  // Захидлууд үргэлж хамгийн сүүлийнхээ (доод талаасаа) харагдана.
  // Хэрэглэгч дээш гүйлгэж хуучныг уншиж байвал шинэ захидал ирэхэд татахгүй.
  let stick = true;
  list.addEventListener('scroll', () => {
    stick = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  }, { passive: true });
  const toBottom = () => requestAnimationFrame(() => {
    list.scrollTop = list.scrollHeight;
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return ta.focus();
    send.disabled = true;
    try {
      if (out) {
        await fb.sendLetter({ t: S.targetId, dir: 'down', k: S.assignment && S.assignment.k, text });
      } else {
        const lastDown = [...S.inbox].filter((m) => m.dir === 'down').sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))[0];
        await fb.sendLetter({ t: S.user.uid, dir: 'up', k: lastDown ? lastDown.k : '', text });
      }
      ta.value = '';
      burst(send, { kinds: ['heart', 'spark'], count: 10, spread: 80 });
      toast('Илгээлээ');
    } catch (er) {
      console.error(er);
      toast(errText(er, 'Илгээж чадсангүй'), 'error');
    } finally {
      send.disabled = false;
    }
  });

  // Хураагдсан мөр: зураг, нэр, сүүлийн захидал.
  // Илгээх талд таны сонгосон монитагийн зураг, нэр (та өөрөө мэддэг тул нууц биш);
  // ирсэн талд хэн болохыг нууж асуултын тэмдэгтэй зураг.
  const ava = h('span', { class: 'thread-ava' });
  if (!out) ava.append(h('span', { class: 'avatar-q', 'aria-hidden': 'true' }, '?'));
  const name = h('span', { class: 'thread-name' }, out ? 'Таны монита' : 'Таныг сонгосон хүн');
  const prevText = h('span', { class: 'thread-prev-text' });
  const prevTime = h('span', { class: 'thread-prev-time' });
  const bodyId = 'thread-' + kind;
  const row = h('button', { class: 'thread-row', type: 'button', 'aria-expanded': 'false', 'aria-controls': bodyId },
    ava,
    h('span', { class: 'thread-main' }, name, h('span', { class: 'thread-prev' }, prevText, prevTime)),
    h('span', { class: 'thread-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'thread-chev', 'aria-hidden': 'true' }));
  const body = h('div', { class: 'thread-body', id: bodyId },
    h('p', { class: 'muted small' }, out ? 'Таны нэр харагдахгүй.' : 'Хэн бичсэнийг сүүлийн өдөр мэдэх болно.'),
    list, empty, form);
  body.hidden = true;
  const el = h('li', { class: 'thread' }, row, body);
  row.addEventListener('click', () => {
    openThread = openThread === kind ? '' : kind;
    render();
  });

  let photoShown;
  let newestMs = 0;
  el.sync = () => {
    if (out) {
      const photo = S.photos[S.targetId] || null;
      if (photo !== photoShown || !ava.firstChild) {
        photoShown = photo;
        ava.replaceChildren(avatar(S.target, photo, 'thread-ava-img'));
      }
      const nm = S.target ? shortName(S.target) : '';
      const want = nm && nm !== '—' ? nm : 'Таны монита';
      if (name.textContent !== want) name.textContent = want;
    }
    // Нээх/хаах: нэг удаад нэг чат нээлттэй.
    const open = openThread === kind;
    if (open !== !body.hidden) {
      body.hidden = !open;
      el.classList.toggle('open', open);
      row.setAttribute('aria-expanded', String(open));
      if (open) toBottom();
    }
    const myKey = (S.assignment && S.assignment.k) || '';
    let msgs;
    if (out) msgs = S.outbox.filter((m) => (m.dir === 'down' && m.k === myKey) || (m.dir === 'up' && (!m.k || m.k === myKey)));
    else msgs = S.inbox;
    msgs = [...msgs].sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
    const mineDir = out ? 'down' : 'up';
    const newest = msgs[msgs.length - 1];
    // Сүүлийн захидал ба хугацаа (хураагдсан мөрөнд).
    if (newest) {
      const t = `${newest.dir === mineDir ? 'Та: ' : ''}${newest.text.replace(/\s+/g, ' ')}`;
      if (prevText.textContent !== t) prevText.textContent = t;
      prevTime.textContent = '· ' + relTime(toMillis(newest.createdAt));
    } else {
      prevText.textContent = out ? 'Захидал бичээгүй байна' : 'Захидал ирээгүй байна';
      prevTime.textContent = '';
    }
    // Уншаагүй: сүүлийн захидал нь нөгөө хүнийх бөгөөд чатыг нээж үзээгүй.
    newestMs = newest ? toMillis(newest.createdAt) : 0;
    if (open && newestMs) markThreadSeen(kind, newestMs);
    el.classList.toggle('unread', !!newest && newest.dir !== mineDir && newestMs > threadSeen(kind));
    // Захидалд хэзээ ч нэр харуулахгүй: зөвхөн үүргээр нь.
    const otherName = out ? 'Таны монита' : 'Таныг сонгосон хүн';
    const key = JSON.stringify([msgs.map((m) => m.id + toMillis(m.createdAt)), otherName]);
    // Хуудас руу дахин нэмэгдэх үед (таб солих г.м.) гүйлгэлт нь эхэнд очдог тул доош нь буулгана.
    if (!list.isConnected) toBottom();
    if (key === last) return;
    const first = last === undefined;
    last = key;
    list.replaceChildren(...msgs.map((m) => {
      const mine = m.dir === mineDir;
      return h('li', { class: 'letter ' + (mine ? 'mine' : 'theirs') },
        h('span', { class: 'letter-who' }, mine ? 'Та' : otherName),
        h('p', { class: 'letter-text' }, m.text),
        h('time', { class: 'letter-time' }, fmtDate(m.createdAt)));
    }));
    list.style.display = msgs.length ? '' : 'none';
    if (first || stick || (newest && newest.dir === mineDir)) toBottom();
    empty.textContent = msgs.length ? '' : out ? 'Одоогоор захидал бичээгүй байна.' : 'Одоогоор захидал ирээгүй байна.';
    empty.style.display = msgs.length ? 'none' : '';
  };
  return el;
}

function targetPlaceholder() {
  return h('article', { class: 'tblock placeholder' },
    h('header', { class: 'tb-head' },
      h('div', { class: 'tb-who' }, svg(GIFT_MINI, 'avatar avatar-cube'), h('h2', { class: 'tb-title' }, 'Таны монита'))),
    h('p', { class: 'tb-empty' }, 'Монита эхлэхэд таны монита энд харагдана.'));
}

function targetSection() {
  if (S.assignment === undefined || (S.targetId && S.target === undefined)) return waiting();
  if (!S.target) return h('p', { class: 'note' }, 'Танд одоогоор монита сонгогдоогүй байна.');
  const key = 'm:' + ((S.assignment && S.assignment.k) || S.targetId);
  return wrapped(key, titleBlock('Таны монита', S.target, { variant: 'target' }), 'Таны монита хэн бэ?');
}

function revealSection() {
  if (S.giverId === undefined || (S.giverId && S.giver === undefined)) return waiting();
  if (!S.giver) return null;
  return wrapped('g:' + S.giverId, titleBlock('Таныг сонгосон хүн', S.giver, { variant: 'giver' }), 'Таныг хэн сонгосон бэ?');
}

// ---------- Бүртгэл ба профайл ----------
// Аль Gmail-ээр нэвтэрснийг харуулж, өөр хаягаар орох боломж өгнө.
function accountSwitch(hint) {
  return h('section', { class: 'account-switch' },
    h('div', null,
      h('p', { class: 'muted small' }, 'Нэвтэрсэн Gmail'),
      h('p', { class: 'account-email' }, S.user.email),
      hint ? h('p', { class: 'muted small' }, hint) : null),
    h('button', { class: 'btn btn-small', type: 'button', onclick: () => signOutNow() }, svg(icons.logout), 'Өөр Gmail-ээр нэвтрэх'));
}

function registerContent() {
  if (S.config.state === 'active') {
    return [
      h('section', { class: 'intro' },
        h('h1', { class: 'h-display' }, 'Монита эхэлсэн байна'),
        h('p', { class: 'lead' }, 'Энэ Gmail хаягаар бүртгэл олдсонгүй. Монита явагдаж байх үед шинээр бүртгүүлэх боломжгүй.')),
      accountSwitch('Хэрэв өөр Gmail-ээр бүртгүүлсэн бол тэр хаягаараа нэвтэрнэ үү.'),
      keep('form:admin', adminCodeForm),
    ];
  }
  return [
    h('header', { class: 'page-head' },
      h('h1', { class: 'h-display' }, 'Бүртгүүлэх'),
      h('p', { class: 'lead' }, 'Монитад оролцохын тулд мэдээллээ бөглөнө үү.')),
    accountSwitch(),
    keep('form:register', () => profileForm(null)),
    keep('form:admin', adminCodeForm),
  ];
}

function profileContent() {
  // Монита явагдаж байх үед засах боломжгүй; админ 1 удаагийн эрх олгосон бол засна.
  const grant = S.config.state === 'active' && S.editGrant;
  const locked = S.config.state === 'active' && !S.editGrant;
  if (locked && S.editing) {
    S.editing = false;
    forget('form:profile');
  }
  const left = [];
  const right = [];
  const pc = keep('photo:control', photoControl);
  pc.sync();
  left.push(pc);
  if (S.editing) left.push(keep('form:profile', () => profileForm(S.profile)));
  else {
    left.push(titleBlock('Миний мэдээлэл', S.profile));
    if (grant) left.push(h('p', { class: 'note' }, 'Админ танд мэдээлэл, профайл зургаа нэг удаа шинэчлэх эрх өглөө. Мэдээллээ хадгалмагц эрх хаагдана.'));
    left.push(locked
      ? h('p', { class: 'note' }, 'Монита явагдаж байх үед мэдээллээ өөрчлөх боломжгүй.')
      : h('div', { class: 'actions' },
        h('button', {
          class: 'btn btn-primary', type: 'button', onclick: () => {
            forget('form:profile');
            S.editing = true;
            render();
          },
        }, 'Мэдээлэл засах')));
  }
  right.push(installPanel());
  if (!S.isAdmin) right.push(keep('form:admin', adminCodeForm));
  const colL = keep('profile:left', () => h('div', { class: 'profile-col' }));
  const colR = keep('profile:right', () => h('div', { class: 'profile-col profile-side' }));
  patch(colL, left);
  patch(colR, right);
  return [
    h('header', { class: 'page-head' }, h('h1', { class: 'h-display' }, 'Профайл')),
    keep('profile:grid', () => h('div', { class: 'profile-grid' }, colL, colR)),
  ];
}

async function saveInitialAvatar(user) {
  const { AVATARS } = await import('./avatars.js?v=70');
  const avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
  if (!avatar) return;

  const database = `projects/${fb.app.options.projectId}/databases/(default)`;
  const token = await user.getIdToken();
  const writes = ['photos', 'thumbs'].map((collection) => ({
    update: {
      name: `${database}/documents/${collection}/${user.uid}`,
      fields: { data: { stringValue: avatar.src } },
    },
    updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
  }));
  // Өөр төхөөрөмжөөс зураг сонгосон бол хоёр бичилт хоёулаа цуцлагдана.
  writes[0].currentDocument = { exists: false };

  function commit() {
    return fetch(`https://firestore.googleapis.com/v1/${database}/documents:commit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
  }

  let response = await commit().catch(() => null);
  if (!response || response.status >= 500) response = await commit();
  if (response.ok) return;

  const result = await response.json().catch(() => null);
  const status = result?.error?.status;
  if (status === 'ALREADY_EXISTS' || (status === 'FAILED_PRECONDITION' && await fb.getPhoto(user.uid))) return;
  throw new Error(`Профайл зураг хадгалагдсангүй (${response.status}).`);
}

async function saveUploadedAvatar(uid, file) {
  const { data, thumb } = await fileToAvatar(file);
  await fb.savePhoto(uid, data, thumb);
}

function photoControl() {
  const pic = h('div', { class: 'photo-pic' });
  const preset = h('button', { class: 'btn btn-small', type: 'button', onclick: openAvatarPicker },
    svg(icons.grid), 'Профайл зураг солих');
  const status = h('p', { class: 'muted small', role: 'status' });
  const actions = h('div', { class: 'actions' }, preset);
  let last;

  const el = h('section', { class: 'photo-control' }, pic, h('div', { class: 'photo-side' }, actions, status));
  el.sync = () => {
    const photo = S.photos[S.user.uid] || null;
    // Админ 1 удаагийн засах эрх олгосон бол зургаа ч солино.
    const locked = S.config.state === 'active' && !S.editGrant;
    const key = [photo, locked, S.profile && S.profile.firstName].join('|');
    if (key === last) return;
    last = key;
    pic.replaceChildren(avatar(S.profile, photo, 'avatar-lg'));
    preset.style.display = locked ? 'none' : '';
    status.textContent = locked ? 'Монита явагдаж байх үед зургаа солих боломжгүй.' : '';
  };
  return el;
}

async function openAvatarPicker() {
  let list;
  try {
    ({ AVATARS: list } = await import('./avatars.js?v=70'));
  } catch (e) {
    toast(errText(e, 'Зургуудыг ачаалж чадсангүй'), 'error');
    return;
  }
  const uid = S.user.uid;
  const current = S.photos[uid];
  const pageSize = 12;
  // Зураг оруулах товч зөвхөн эхний байрлалыг эзэлнэ.
  const pageCount = Math.ceil((list.length + 1) / pageSize);
  const currentSlot = list.findIndex((a) => a.src === current) + 1;
  let page = Math.floor(currentSlot / pageSize);
  let pageAnimation;
  let saving = false;
  let close;
  const grid = h('div', { class: 'avatar-grid', role: 'group', 'aria-label': 'Профайл зургийн сонголтууд' });
  const fileInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) save(() => saveUploadedAvatar(uid, file));
  } });
  const upload = h('button', { class: 'avatar-opt avatar-upload', type: 'button', onclick: () => fileInput.click() },
    svg(icons.upload), h('span', null, 'Зураг оруулах'));
  const status = h('span', { class: 'sr-only', role: 'status' });
  const removePhoto = current ? h('button', {
    class: 'btn btn-small btn-danger',
    type: 'button',
    onclick: async () => {
      if (saving) return;
      const ok = await confirmDialog({ title: 'Профайл зургаа устгах уу?', ok: 'Устгах', danger: true });
      if (ok) await save(() => fb.deletePhoto(uid), 'Зураг устлаа', 'Зураг устгаж чадсангүй');
    },
  }, 'Зураг устгах') : null;
  const pageLabel = h('span', { class: 'avatar-page-label', role: 'status' });
  const previous = h('button', { class: 'btn btn-small', type: 'button', onclick: () => showPage(page - 1) }, 'Өмнөх');
  const next = h('button', { class: 'btn btn-small', type: 'button', onclick: () => showPage(page + 1) }, 'Дараах');

  function updateControls() {
    previous.disabled = saving || page === 0;
    next.disabled = saving || page === pageCount - 1;
    fileInput.disabled = saving;
    if (removePhoto) removePhoto.disabled = saving;
    grid.setAttribute('aria-busy', String(saving));
    for (const button of grid.querySelectorAll('.avatar-opt')) button.disabled = saving;
  }

  async function save(writePhoto, success = 'Профайл зураг хадгалагдлаа', error = 'Зураг хадгалж чадсангүй') {
    if (saving) return;
    saving = true;
    status.textContent = 'Зургийг хадгалж байна…';
    updateControls();
    try {
      await writePhoto();
      toast(success);
      close();
    } catch (e) {
      console.error(e);
      toast(errText(e, e.message || error), 'error');
      saving = false;
      status.textContent = '';
      updateControls();
    }
  }

  function showPage(index) {
    if (saving || index < 0 || index >= pageCount) return;
    const direction = Math.sign(index - page);
    page = index;
    const start = Math.max(0, page * pageSize - 1);
    const end = (page + 1) * pageSize - 1;
    const avatars = list.slice(start, end).map((a) => h('button', {
      class: 'avatar-opt',
      type: 'button',
      'aria-label': a.label || 'Энэ зургийг сонгох',
      'aria-pressed': String(a.src === current),
      onclick: () => save(() => fb.savePhoto(uid, a.src, a.src)),
    }, h('img', { src: a.src, alt: '' })));
    if (page === 0) avatars.unshift(upload);
    pageAnimation?.cancel();
    grid.replaceChildren(...avatars);
    pageLabel.textContent = `${page + 1} / ${pageCount}`;
    updateControls();

    if (direction && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pageAnimation = grid.animate?.([
        { opacity: 0.55, transform: `translateX(${direction * 14}px)` },
        { opacity: 1, transform: 'translateX(0)' },
      ], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
  }

  showPage(page);
  const pager = pageCount > 1
    ? h('div', { class: 'avatar-pages', role: 'group', 'aria-label': 'Бэлэн зургийн хуудсууд' }, previous, pageLabel, next)
    : null;
  const photoActions = removePhoto ? h('div', { class: 'dialog-actions' }, removePhoto) : null;
  close = openDialog(h('div', { class: 'avatar-picker' }, pager, grid, photoActions, fileInput, status),
    { title: 'Профайл зураг сонгох', wide: true });
}

export function normalizeCode(v) {
  return String(v || '').toUpperCase().replace(/\s+/g, '').replace(/В/g, 'B');
}

function studentCodeError(code, existingCode) {
  if (code && code === existingCode) return '';
  const valid = /^B[0-9]{2}2800[0-9]{3}$/.test(code) && !code.endsWith('000');
  return valid ? '' : 'Архитектурын ангийн оюутны код биш байна.';
}

function field(label, control, hint) {
  const err = h('p', { class: 'field-error', role: 'alert' });
  const id = 'f-' + Math.random().toString(36).slice(2, 8);
  control.id = id;
  const wrap = h('div', { class: 'field' }, h('label', { class: 'label', for: id }, label), control, hint ? h('p', { class: 'hint' }, hint) : null, err);
  wrap.setError = (m) => {
    err.textContent = m || '';
    control.setAttribute('aria-invalid', m ? 'true' : 'false');
  };
  return wrap;
}

function profileForm(p) {
  const v = p || {};
  const code = h('input', { class: 'input', name: 'studentCode', value: v.studentCode || '', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  code.addEventListener('input', () => {
    const n = normalizeCode(code.value).slice(0, 12);
    if (n !== code.value) code.value = n;
  });
  const fCode = field('Оюутны код', code, 'Зөвхөн архитектурын ангийн оюутан бүртгүүлнэ.');

  let gender = v.gender || '';
  const gBtns = [['male', 'Эрэгтэй'], ['female', 'Эмэгтэй']].map(([val, label]) => {
    const b = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': gender === val ? 'true' : 'false' }, label);
    b.addEventListener('click', () => {
      gender = val;
      gBtns.forEach((x) => x.setAttribute('aria-checked', 'false'));
      b.setAttribute('aria-checked', 'true');
      fGender.setError('');
    });
    return b;
  });
  const gGroup = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Хүйс' }, gBtns);
  const fGender = field('Хүйс', gGroup);

  const last = h('input', { class: 'input', name: 'lastName', value: v.lastName || '', autocomplete: 'family-name', maxlength: '60' });
  const first = h('input', { class: 'input', name: 'firstName', value: v.firstName || '', autocomplete: 'given-name', maxlength: '60' });
  const fLast = field('Овог', last);
  const fFirst = field('Нэр', first);

  const phone = h('input', { class: 'input', name: 'phone', value: v.phone || '', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', placeholder: '99112233' });
  phone.addEventListener('input', () => {
    const n = phone.value.replace(/\D/g, '').slice(0, 8);
    if (n !== phone.value) phone.value = n;
  });
  const fPhone = field('Утасны дугаар', phone);

  const wishes = h('textarea', { class: 'input textarea', name: 'wishes', rows: '5', maxlength: '1000', placeholder: 'Юу сонирхдог, ямар бэлэг авмаар байгаагаа бичээрэй' });
  wishes.value = v.wishes || '';
  const counter = h('span', { class: 'counter' });
  const updCounter = () => (counter.textContent = `${wishes.value.length}/1000`);
  wishes.addEventListener('input', updCounter);
  updCounter();
  const fWishes = field('Hint', wishes);
  fWishes.append(counter);

  // Дургүй зүйл (заавал биш)
  const dislikes = h('textarea', { class: 'input textarea', name: 'dislikes', rows: '3', maxlength: '500', placeholder: 'Юунд дургүй, ямар бэлэг авмааргүй байгаагаа бичээрэй (заавал биш)' });
  dislikes.value = v.dislikes || '';
  const dCounter = h('span', { class: 'counter' });
  const updD = () => (dCounter.textContent = `${dislikes.value.length}/500`);
  dislikes.addEventListener('input', updD);
  updD();
  const fDislikes = field('Дургүй зүйл', dislikes);
  fDislikes.append(dCounter);

  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, p ? 'Хадгалах' : 'Бүртгүүлэх');
  const formErr = h('p', { class: 'field-error form-error', role: 'alert' });

  // Хувийн мэдээллийн зөвшөөрөл (өмнө нь өгөөгүй бол).
  const needConsent = !p || !p.consentAt;
  const consent = h('input', { type: 'checkbox', class: 'check-input', id: 'consent-' + Math.random().toString(36).slice(2, 7) });
  const consentErr = h('p', { class: 'field-error', role: 'alert' });
  const fConsent = needConsent
    ? h('div', { class: 'field consent' },
      h('div', { class: 'check-row' },
        consent,
        h('label', { for: consent.id }, 'Миний мэдээллийг монита зохион байгуулахад ашиглахыг зөвшөөрч байна.')),
      consentErr)
    : null;
  consent.addEventListener('change', () => consent.checked && (consentErr.textContent = ''));

  const form = h('form', { class: 'form panel', novalidate: true },
    fCode, fGender, h('div', { class: 'row-2' }, fLast, fFirst), fPhone, fWishes, fDislikes, fConsent, formErr,
    h('div', { class: 'actions' },
      p ? h('button', {
        class: 'btn btn-ghost', type: 'button', onclick: () => {
          S.editing = false;
          forget('form:profile');
          render();
        },
      }, 'Болих') : null,
      submit));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    formErr.textContent = '';
    const data = {
      studentCode: normalizeCode(code.value),
      gender,
      lastName: last.value.trim(),
      firstName: first.value.trim(),
      phone: phone.value.trim(),
      wishes: wishes.value.trim(),
      dislikes: dislikes.value.trim().slice(0, 500),
      consent: consent.checked,
    };
    if (needConsent && !consent.checked) consentErr.textContent = 'Үргэлжлүүлэхийн тулд зөвшөөрнө үү.';
    const errs = [
      [fCode, studentCodeError(data.studentCode, p?.studentCode)],
      [fGender, data.gender ? '' : 'Хүйсээ сонгоно уу.'],
      [fLast, data.lastName ? '' : 'Овгоо оруулна уу.'],
      [fFirst, data.firstName ? '' : 'Нэрээ оруулна уу.'],
      [fPhone, /^\d{8}$/.test(data.phone) ? '' : 'Утасны дугаар 8 оронтой байна.'],
      [fWishes, data.wishes ? '' : 'Hint-ээ бичнэ үү.'],
    ];
    errs.forEach(([f, m]) => f.setError(m));
    const firstBad = errs.find(([, m]) => m);
    if (firstBad) {
      const ctl = firstBad[0].querySelector('input, textarea, button');
      ctl && ctl.focus();
      return;
    }
    if (needConsent && !consent.checked) {
      consent.focus();
      return;
    }
    submit.disabled = true;
    try {
      if (!p || p.studentCode !== data.studentCode) {
        const owner = await fb.codeOwner(data.studentCode);
        if (owner && owner !== S.user.uid) {
          fCode.setError('Энэ кодоор бүртгүүлэх боломжгүй.');
          code.focus();
          return;
        }
      }
      const user = S.user;
      await fb.saveProfile(user, data, p, { useGrant: !!p && S.config.state === 'active' && S.editGrant });
      if (!p) {
        burst(submit, { count: 20, spread: 140 });
        saveInitialAvatar(user).catch((err) => {
          console.warn('initial avatar', err);
          if (S.user?.uid === user.uid) toast('Бүртгэл амжилттай. Профайлаас зургаа сонгоорой.');
        });
      }
      toast(p ? 'Хадгаллаа' : 'Бүртгэл амжилттай');
      S.editing = false;
      forget('form:profile');
      forget('form:register');
      render();
    } catch (er) {
      console.error(er);
      let taken = false;
      if (er.code === 'permission-denied' && S.config.state !== 'active') {
        // Нэг кодыг хоёр хүн зэрэг бүртгүүлэх үед хоёр дахь нь энд унана.
        try {
          const owner = await fb.codeOwner(data.studentCode);
          taken = !!owner && owner !== S.user.uid;
        } catch (_) {
          /* */
        }
      }
      if (taken) {
        fCode.setError('Энэ кодоор бүртгүүлэх боломжгүй.');
        code.focus();
      } else if (er.code === 'permission-denied' && S.config.state === 'active') formErr.textContent = 'Монита эхэлсэн тул мэдээлэл өөрчлөх боломжгүй.';
      else if (er.code === 'permission-denied') formErr.textContent = 'Хадгалж чадсангүй. Хуудсаа дахин ачаалаад оролдоно уу.';
      else formErr.textContent = errText(er, 'Хадгалж чадсангүй');
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

function adminCodeForm() {
  const inp = h('input', { class: 'input', name: 'adminCode', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Админ код' });
  const btn = h('button', { class: 'btn btn-ghost', type: 'submit' }, 'Баталгаажуулах');
  const err = h('p', { class: 'field-error', role: 'alert' });
  const form = h('form', { class: 'inline-form' }, inp, btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const code = inp.value.trim().toUpperCase();
    if (!code) return;
    btn.disabled = true;
    try {
      await fb.claimAdmin(S.user, code);
      inp.value = '';
      toast('Админ эрх нээгдлээ');
      location.hash = '#admin';
    } catch (er) {
      err.textContent = er.code === 'permission-denied'
        ? (S.config && S.config.adminLocked ? 'Админ код хаалттай байна. Одоогийн админаас нээлгэнэ үү.' : 'Код буруу байна.')
        : errText(er);
    } finally {
      btn.disabled = false;
    }
  });
  return h('details', { class: 'admin-code' }, h('summary', null, 'Админ код'), form, err);
}

// ---------- Мэдэгдэл ----------
function notificationsContent() {
  const seen = S.seenAtOpen;
  const list = S.notifications;
  return [
    h('header', { class: 'page-head' }, h('h1', { class: 'h-display' }, 'Мэдэгдэл')),
    list.length
      ? h('ol', { class: 'notes' }, list.map((n) =>
        h('li', { class: 'notice' + (toMillis(n.createdAt) > seen ? ' fresh' : '') },
          h('p', { class: 'notice-text' }, n.text),
          h('time', { class: 'notice-time' }, fmtDate(n.createdAt)))))
      : h('p', { class: 'empty' }, 'Одоогоор мэдэгдэл алга.'),
  ];
}

render();
