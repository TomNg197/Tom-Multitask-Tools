'use strict';
/* global mt */
// Tom Multitask 3.0 — giao diện chính. Cột trái = dịch vụ; nút đổi tài khoản (hồ sơ) ở góc trên trái; Hộp thư chung;
// hộp lệnh Ctrl/Cmd+K; Cài đặt chia mục. Trang web (Slack, Discord, tab trình duyệt…) là view gốc do main đặt dưới thanh dịch vụ.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#ff6b6b', '#4dabf7', '#f783ac', '#69db7c', '#7c4dff', '#ff922b', '#20c997', '#5e35b1', '#6d4c41', '#546e7a'];
const IS_MAC = /darwin/.test(new URLSearchParams(location.search).get('os') || '');
const MOD = IS_MAC ? 'Cmd' : 'Ctrl';
// window material (vibrancy / mica / none) + OS from main, for the translucent rail and the macOS title bar area
{ const q = new URLSearchParams(location.search); document.documentElement.dataset.mat = q.get('mat') || 'none'; document.documentElement.dataset.os = q.get('os') || ''; }
let S = null;            // app state
let GS = null;           // git state
let cur = { profileId: null, tab: 'slack' };   // tab = dịch vụ đang chọn của hồ sơ (slack | discord | browser | trello | teams | git)
let panel = 'web';       // inbox | web | git | projects | settings | empty
let setTab = 'prof';     // mục Cài đặt
let editId = null;       // Cài đặt › Hồ sơ: null = danh sách, 'new' = hồ sơ mới, id = đang sửa
let inboxFilter = 'all';
let logId = null;
const VS = {};           // trạng thái trang theo 'pid|slot': { url, title, canBack, canFwd }

async function call(ch, arg) {
  const r = await mt.call(ch, arg);
  if (!r.ok) { toast(r.error, true); throw new Error(r.error); }
  return r.data;
}

// act = { label, fn }: nút trong toast (3.0.1: "Hoàn tác" sau khi xoá tin khỏi Hộp thư)
function toast(msg, err, act) {
  const t = $('toast'); t.textContent = ''; t.className = 'toast' + (err ? ' err' : '');
  const m = document.createElement('span'); m.textContent = msg; t.appendChild(m);
  if (act) {
    const b = document.createElement('button'); b.className = 'tact'; b.id = 'toastAct'; b.type = 'button'; b.textContent = act.label;
    b.onclick = () => { clearTimeout(toast.h); t.classList.add('hidden'); act.fn(); };
    t.appendChild(b);
  }
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), act ? 8000 : err ? 6000 : 2200);
}
// 3.0.1: lỗi của form hiện ngay trong form (dưới các ô, role=alert), không chỉ ở toast 6 giây dưới đáy màn hình
function formErr(id, msg) { const el = $(id); if (el) el.textContent = msg || ''; return el; }
async function callIn(errId, ch, arg) {
  formErr(errId, '');
  const r = await mt.call(ch, arg);
  if (!r.ok) { if (!formErr(errId, r.error)) toast(r.error, true); throw new Error(r.error); }
  return r.data;
}
const errBox = (id) => `<div class="ferr" id="${id}" role="alert"></div>`;

function initials(name) {
  const w = String(name || '?').trim().split(/[\s·]+/).filter(Boolean);
  return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}

function prof(id) { return S && S.profiles.find((p) => p.id === id); }
// avatar of a profile: its logo when it has one, else initials on its colour
function avatarHtml(p) { return p.logo ? `<img class="logo" src="${esc(p.logo)}" alt="">` : esc(initials(p.name)); }
function ava(p, cls = '') { return `<span class="ava ${p.logo ? 'hasLogo' : ''} ${cls}" style="background:${esc(p.color || '#888')}" title="${esc(p.name)}">${avatarHtml(p)}</span>`; }
function setAvatar(el, p) { el.innerHTML = avatarHtml(p); el.style.background = p.logo ? 'var(--panel)' : p.color; el.classList.toggle('hasLogo', !!p.logo); }
// picked file -> square PNG (centre crop), at most 128 px, so the profile file stays small
function readLogo(file) {
  return new Promise((ok, bad) => {
    if (!file || !/^image\//.test(file.type)) return bad(new Error('Chọn một file ảnh (PNG, JPG, WebP…).'));
    // read as data: URL (the page CSP allows data: images, not blob:)
    const fr = new FileReader(); const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight), n = Math.min(128, s) || 128;
      const c = document.createElement('canvas'); c.width = c.height = n;
      c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, n, n);
      ok(c.toDataURL('image/png'));
    };
    img.onerror = () => bad(new Error('Không đọc được ảnh này.'));
    fr.onload = () => { img.src = fr.result; }; fr.onerror = () => bad(new Error('Không đọc được file ảnh.'));
    fr.readAsDataURL(file);
  });
}

// ------------------------------------------------------------------ dịch vụ
const SVG = {
  slack: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#fff"/><g transform="translate(2.4 2.4) scale(.8)"><rect x="9.5" y="1.5" width="3.6" height="9.5" rx="1.8" fill="#36C5F0"/><rect x="1.5" y="10.9" width="9.5" height="3.6" rx="1.8" fill="#2EB67D"/><rect x="10.9" y="13" width="3.6" height="9.5" rx="1.8" fill="#ECB22E"/><rect x="13" y="9.5" width="9.5" height="3.6" rx="1.8" fill="#E01E5A"/><circle cx="5.3" cy="9.1" r="1.8" fill="#2EB67D"/><circle cx="14.9" cy="5.3" r="1.8" fill="#36C5F0"/><circle cx="18.7" cy="14.9" r="1.8" fill="#E01E5A"/><circle cx="9.1" cy="18.7" r="1.8" fill="#ECB22E"/></g></svg>',
  discord: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#5865F2"/><path d="M16.9 7.6a11.6 11.6 0 0 0-2.9-.9l-.4.8a10.8 10.8 0 0 0-3.2 0l-.4-.8a11.6 11.6 0 0 0-2.9.9C5.3 10.4 4.8 13.1 5 15.7a11.7 11.7 0 0 0 3.6 1.8l.8-1.2a7.5 7.5 0 0 1-1.2-.6l.3-.2a8.4 8.4 0 0 0 7.1 0l.3.2a7.5 7.5 0 0 1-1.2.6l.8 1.2a11.7 11.7 0 0 0 3.6-1.8c.3-3-.5-5.7-2.2-8.1zM9.6 14.2c-.7 0-1.3-.7-1.3-1.5s.6-1.5 1.3-1.5 1.3.7 1.3 1.5-.6 1.5-1.3 1.5zm4.8 0c-.7 0-1.3-.7-1.3-1.5s.6-1.5 1.3-1.5 1.3.7 1.3 1.5-.6 1.5-1.3 1.5z" fill="#fff"/></svg>',
  browser: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0ea5e9"/><circle cx="12" cy="12" r="7" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M5 12h14M12 5c2.2 2.2 2.2 11.8 0 14M12 5c-2.2 2.2-2.2 11.8 0 14" fill="none" stroke="#fff" stroke-width="1.3"/></svg>',
  trello: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0C66E4"/><rect x="5" y="5" width="5.6" height="12.8" rx="1.4" fill="#fff"/><rect x="13.4" y="5" width="5.6" height="8" rx="1.4" fill="#fff"/></svg>',
  teams: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#5b5fc7"/><circle cx="17" cy="7.6" r="2.1" fill="#fff" opacity=".85"/><rect x="14.6" y="10.4" width="5" height="6.6" rx="2.2" fill="#fff" opacity=".85"/><rect x="4" y="6" width="11" height="12" rx="2" fill="#fff"/><path d="M6.8 9h5.4v1.6h-1.9V15H8.7v-4.4H6.8z" fill="#5b5fc7"/></svg>',
  git: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#F05133"/><path d="M18.6 11.4l-6-6a.9.9 0 0 0-1.2 0L10.2 6.6l1.6 1.6a1.1 1.1 0 0 1 1.4 1.4l1.5 1.5a1.1 1.1 0 1 1-.6.6l-1.4-1.4v3.7a1.1 1.1 0 1 1-.9 0V10.2a1.1 1.1 0 0 1-.6-1.4L9.6 7.2 5.4 11.4a.9.9 0 0 0 0 1.2l6 6a.9.9 0 0 0 1.2 0l6-6a.9.9 0 0 0 0-1.2z" fill="#fff"/></svg>',
};
// 3.0.1: biểu tượng của chính app (Hộp thư, Dự án, Git, Cài đặt…) = nét đơn một màu theo màu chữ; logo thật của Slack/Discord/Trello/Teams giữ nguyên
const LINE = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const LI = {
  inbox: LINE('<path d="M4 13.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5M4 13.5 6.2 6.3A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.3l2.2 7.2M4 13.5h4.5l1 2h5l1-2H20"/>'),
  projects: LINE('<rect x="3.5" y="4" width="4.5" height="12" rx="1.2"/><rect x="9.75" y="4" width="4.5" height="8" rx="1.2"/><rect x="16" y="4" width="4.5" height="15" rx="1.2"/>'),
  git: LINE('<circle cx="7" cy="5.5" r="2"/><circle cx="7" cy="18.5" r="2"/><circle cx="17" cy="7.5" r="2"/><path d="M7 7.5v9M17 9.5c0 4-10 3-10 7"/>'),
  settings: LINE('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'),
  lock: LINE('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  theme: LINE('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'),
  more: LINE('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>'),
};
const GI = { clock: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.6V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>', branch: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><circle cx="4.5" cy="3.5" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="4.5" cy="12.5" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="11.5" cy="5" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M4.5 5.1v5.8M11.5 6.6c0 3-7 2.2-7 4.3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>', pop: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="1.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.5 5.5h-1a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>', plus: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>', dock: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.5 5.5h13M8 8v4M6 10l2 2 2-2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>' };
const SVC = {
  inbox: { n: 'Hộp thư', line: LI.inbox },
  slack: { n: 'Slack', c: 'var(--slack)', svg: SVG.slack },
  discord: { n: 'Discord', c: 'var(--discord)', svg: SVG.discord },
  browser: { n: 'Trình duyệt', short: 'Web', c: 'var(--web)', svg: SVG.browser },
  trello: { n: 'Trello', c: 'var(--trello)', svg: SVG.trello },
  teams: { n: 'Teams', c: 'var(--teams)', svg: SVG.teams },
  git: { n: 'Git', line: LI.git },
  projects: { n: 'Dự án', line: LI.projects },
  settings: { n: 'Cài đặt', line: LI.settings },
  lock: { n: 'Khoá app', line: LI.lock },
  theme: { n: 'Sáng / tối', line: LI.theme },
  google: { n: 'Gmail', c: 'var(--gmail)', t: 'M' },
};
const WEB_SVCS = ['slack', 'discord', 'browser', 'trello', 'teams'];
const PROFILE_SVCS = ['slack', 'discord', 'browser', 'trello', 'teams', 'git'];
const KIND_NAME = { slack: 'Slack', google: 'Gmail', trello: 'Trello', discord: 'Discord', teams: 'Teams' };
function icon(k, extra = '') { const s = SVC[k] || SVC.settings; if (s.line) return `<span class="ico line ${extra}">${s.line}</span>`; return s.svg ? `<span class="ico raw ${extra}">${s.svg}</span>` : `<span class="ico ${extra}" style="background:${s.c}">${s.t}</span>`; }
function anyTeams() { return S && S.profiles.some((p) => p.teams); }
function hasSvc(p, k) { return !!p && (k !== 'teams' || !!p.teams); }
function railSvcs() { return ['inbox', 'slack', 'discord', 'browser', 'trello', ...(anyTeams() ? ['teams'] : []), 'git', 'projects']; }

// ------------------------------------------------------------------ số tin
// 2.7.0: main gửi sẵn bảng số tin theo từng app của từng hồ sơ: badges[pid] = { total, dot, slack: {n, dot}, google, trello, discord, teams }
function cnt(pid, k) { const r = (S.badges || {})[pid]; const c = r && r[k === 'browser' ? 'google' : k]; return c || { n: 0, dot: false }; }
function svcCount(k, pid) {
  if (k === 'inbox') return { n: S.inbox || 0, dot: false };
  if (!WEB_SVCS.includes(k)) return { n: 0, dot: false };
  let n = 0, dot = false;
  for (const p of S.profiles) { if (pid && p.id !== pid) continue; if (!hasSvc(p, k)) continue; const c = cnt(p.id, k); n += c.n; dot = dot || c.dot; }
  return { n, dot };
}
function countText(n) { return n > 99 ? '99+' : String(n); }
function profileDetail(p) {
  const parts = [['slack', 'Slack'], ['discord', 'Discord'], ['google', 'Gmail'], ['trello', 'Trello'], ['teams', 'Teams']].filter(([k]) => k !== 'teams' || p.teams)
    .map(([k, l]) => [l, cnt(p.id, k)]).filter(([, c]) => c.n || c.dot).map(([l, c]) => `${l} ${c.n ? countText(c.n) : '•'}`);
  return parts.join(' · ');
}

// ------------------------------------------------------------------ focus (3.0.1)
// cập nhật số tin (Slack đổi tiêu đề là có) vẽ lại cột trái / Hộp thư / dải tab: giữ nguyên phần tử đang được focus + vị trí cuộn
function focusKey(el) {
  if (!el || !el.dataset) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  for (const k of ['s', 'ev', 'f', 'id', 'p', 'close', 'nav', 'edit', 'push', 'hist', 'pull', 'editpair', 'go', 'n', 'k'])
    if (el.dataset[k] != null) return `${el.tagName.toLowerCase()}[data-${k}="${CSS.escape(el.dataset[k])}"]`;
  return null;
}
function keepFocus(root, fn) {
  const a = document.activeElement; const key = a && a !== root && root.contains(a) ? focusKey(a) : null;
  const top = root.scrollTop; const left = root.scrollLeft;
  fn();
  if (root.scrollTop !== top) root.scrollTop = top;
  if (root.scrollLeft !== left) root.scrollLeft = left;
  if (key) { const n = root.querySelector(key); if (n && document.activeElement !== n) n.focus({ preventScroll: true }); }
}
// hộp thoại / bảng nổi: focus vào trong, Tab không lọt ra sau, đóng thì trả focus về nút đã mở
const OPENER = {};
function focusables(root) { return [...root.querySelectorAll('button,[href],input,select,textarea,[tabindex]')].filter((e) => !e.disabled && e.tabIndex >= 0 && !e.closest('.hidden') && e.getClientRects().length); }
function rememberOpener(k) { const a = document.activeElement; if (a && a !== document.body && !OPENER[k]) OPENER[k] = { el: a, key: focusKey(a) }; }
function giveFocusBack(k) {
  const o = OPENER[k]; delete OPENER[k]; if (!o || LOCKED) return;
  const el = o.el && o.el.isConnected ? o.el : o.key ? document.querySelector(o.key) : null;
  if (el && !el.closest('.hidden')) el.focus({ preventScroll: true });
}
function focusFirst(root) { const f = focusables(root); const el = f.find((e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) || f[0]; if (el) el.focus(); }
function topLayer() {
  if (!$('lock').classList.contains('hidden')) return $('lock');
  if (!$('modal').classList.contains('hidden')) return $('modalBox');
  const tm = document.querySelector('.tabMenu'); if (tm) return tm;
  if (!$('palette').classList.contains('hidden')) return $('palette');
  if (!$('acctPop').classList.contains('hidden')) return $('acctPop');
  if (!$('drawer').classList.contains('hidden')) return $('drawer');
  return null;
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
  const L = topLayer(); if (!L) return;
  const f = focusables(L); if (!f.length) { e.preventDefault(); return; }
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i < 0 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
}, true);

// ------------------------------------------------------------------ main state + layout
async function refresh() {
  S = await call('app:state');
  if (S.locked) { applyTheme(); showLock(S.lock); return; }
  if (LOCKED) hideLock();
  if (S.restored) toast(`Đã khôi phục ${S.restored.profiles} hồ sơ, ${S.restored.accounts} nick Git, ${S.restored.cookies} cookie đăng nhập ✓`);
  if (!cur.profileId && S.profiles[0]) cur.profileId = S.profiles[0].id;
  if (cur.profileId && !prof(cur.profileId)) cur.profileId = S.profiles[0] ? S.profiles[0].id : null;
  applyTheme();
  render();
}

function applyTheme() { const t = S && S.settings.theme; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

function render() {
  if (!S || S.locked) return;
  const p = prof(cur.profileId);
  if (cur.tab === 'google' || cur.tab === 'web') cur.tab = 'browser';   // tên tab cũ (≤ 2.8)
  if (p && cur.tab === 'teams' && !p.teams) cur.tab = 'slack';
  if (!p && (panel === 'web' || panel === 'git')) panel = 'empty';
  else if (p && panel === 'empty') panel = cur.tab === 'git' ? 'git' : 'web';
  renderRail(); renderAcct();
  for (const [id, k] of [['pInbox', 'inbox'], ['pWeb', 'web'], ['pGit', 'git'], ['pSet', 'settings'], ['pProj', 'projects'], ['pEmpty', 'empty']]) $(id).classList.toggle('hidden', panel !== k);
  $('extBtn').classList.toggle('hidden', panel !== 'web');
  if (panel === 'web') renderWeb();
  if (panel === 'git') renderGit();
  if (panel === 'inbox') renderInbox();
  if (panel === 'settings') renderSettings();
  if (panel === 'projects') renderProjects();
  syncMain();
}

function activeSvc() { return panel === 'web' || panel === 'git' ? cur.tab : panel === 'empty' ? null : panel; }

function renderRail() {
  const on = activeSvc();
  const late = (S.projects || []).filter((x) => x.status !== 'done' && dueState(x.due) !== '').length;
  const upd = S.update && ['available', 'ready', 'needFull'].includes(S.update.state);
  const btn = (k) => {
    const c = k === 'projects' ? { n: late, dot: false } : svcCount(k);
    const label = SVC[k].short && k === 'browser' ? 'Trình duyệt' : SVC[k].n;
    const badge = c.n ? `<span class="rcnt" ${k === 'projects' ? `title="${late} dự án quá hạn / sắp tới hạn"` : ''}>${countText(c.n)}</span>` : c.dot ? '<span class="rcnt dot">•</span>' : '';
    const sr = c.n ? (k === 'projects' ? `, ${late} dự án quá hạn hoặc sắp tới hạn` : `, ${c.n} tin chưa đọc`) : c.dot ? ', có tin mới' : '';
    return `<button class="svc ${on === k ? 'on' : ''}" data-s="${k}" title="${esc(SVC[k].n)}" aria-label="${esc(label + sr)}" aria-current="${on === k}">${icon(k)}<span class="lbl">${esc(label)}</span>${badge}</button>`;
  };
  const html = railSvcs().map(btn).join('') + '<div class="sp"></div>'
    + `<button class="svc ${on === 'settings' ? 'on' : ''}" data-s="settings" id="setBtn" title="Cài đặt" aria-current="${on === 'settings'}">${icon('settings')}<span class="lbl">Cài đặt</span><span class="rcnt upd ${upd ? '' : 'hidden'}" id="updDot" title="Có bản cập nhật">↑</span></button>`;
  if (html !== renderRail.last) keepFocus($('rail'), () => { $('rail').innerHTML = html; renderRail.last = html; });
}

function renderAcct() {
  const p = prof(cur.profileId);
  const a = $('acctAva');
  if (p) { setAvatar(a, p); $('acctName').textContent = p.name; } else { a.innerHTML = GI.plus; a.style.background = 'var(--fill2)'; $('acctName').textContent = S.profiles.length ? 'Chọn hồ sơ' : 'Tạo hồ sơ'; }
}

let markNext = false;
let focusNext = false;   // move the keyboard focus into the web view (mouse picks only; keyboard users stay in the lists)
function syncMain() {
  mt.call('app:show', { profileId: cur.profileId, tab: panel === 'web' ? cur.tab : panel === 'git' ? 'git' : 'none', overlay: false, markRead: markNext, focus: focusNext });
  markNext = false; focusNext = false;
}

// đổi tài khoản: ở trong một dịch vụ thì giữ dịch vụ đó (như đổi tài khoản Gmail); ở Hộp thư / Dự án / Cài đặt thì đứng yên
function selectProfile(id, viaKey, again) {
  const p = prof(id);
  if (!p) { if (!again) { cur.profileId = id; return refresh().then(() => selectProfile(id, viaKey, true)); } return; }   // hồ sơ vừa tạo, giao diện chưa kịp nạp
  cur.profileId = id;
  if (panel === 'empty') panel = cur.tab === 'git' ? 'git' : 'web';
  if (cur.tab === 'teams' && !p.teams) cur.tab = 'slack';
  markNext = panel === 'web'; focusNext = !viaKey && panel === 'web';
  closeAcct(); render();
}
// chọn dịch vụ (tên cũ selectTab giữ cho test): dịch vụ web/Git của hồ sơ đang chọn
function selectTab(tab, viaKey) {
  if (tab === 'google' || tab === 'web') tab = 'browser';
  if (tab === 'teams' && !hasSvc(prof(cur.profileId), 'teams')) { const t = S.profiles.find((x) => x.teams); if (t) cur.profileId = t.id; }
  cur.tab = tab; panel = tab === 'git' ? 'git' : 'web'; markNext = true; focusNext = !viaKey; render();
}
function go(svc, pid) {
  if (pid) cur.profileId = pid;
  if (svc === 'inbox' || svc === 'projects' || svc === 'settings') { panel = svc; render(); return; }
  if (!prof(cur.profileId)) { panel = 'empty'; render(); return; }
  selectTab(svc);
}

// ------------------------------------------------------------------ overlays (account popover, palette, modal, tab menu)
// Trang web là view gốc nằm TRÊN giao diện HTML: khi có lớp đè lên, main chụp ảnh trang, gỡ view ra, giao diện hiện ảnh đó (2.7.0)
let peekOn = false; let peekP = Promise.resolve();
function overlayOpen() { return !$('modal').classList.contains('hidden') || !$('drawer').classList.contains('hidden') || !$('acctPop').classList.contains('hidden') || !$('palette').classList.contains('hidden') || !!document.querySelector('.tabMenu'); }
function syncPeek() {
  const want = overlayOpen() && panel === 'web';
  $('scrim').classList.toggle('hidden', $('acctPop').classList.contains('hidden') && $('palette').classList.contains('hidden') && !document.querySelector('.tabMenu'));
  if (want === peekOn) return peekP;
  peekOn = want;
  peekP = mt.call('app:peek', { w: want ? 1 : 0 });
  return peekP;
}
function openModal(html) {
  closeAcct(); closePal(); closeTabMenu();
  if ($('modal').classList.contains('hidden')) rememberOpener('modal');
  $('modalBox').innerHTML = html;
  const h = $('modalBox').querySelector('h3'); if (h) h.id = 'modalTitle';
  $('modal').classList.remove('hidden'); syncPeek();
  focusFirst($('modalBox'));
}
function closeModal() { const was = !$('modal').classList.contains('hidden'); $('modal').classList.add('hidden'); const p = syncPeek(); if (was) giveFocusBack('modal'); return p; }
function closeAll() { closeAcct(); closePal(); closeTabMenu(); closeDrawer(); }

const COLOR_NAMES = ['đỏ', 'xanh dương', 'hồng', 'xanh lá', 'tím', 'cam', 'xanh ngọc', 'tím đậm', 'nâu', 'xám xanh'];
// 3.0.1: ô màu là nút thật (Tab tới được, Enter / Space chọn, có tên cho trình đọc màn hình)
function colorPicker(id, val, label = 'Màu') {
  return `<div class="colors" id="${id}" role="group" aria-label="${esc(label)}">${COLORS.map((c, i) => `<button type="button" data-c="${c}" class="${c === val ? 'on' : ''}" aria-pressed="${c === val}" aria-label="Màu ${COLOR_NAMES[i]}" title="Màu ${COLOR_NAMES[i]}" style="background:${c}"></button>`).join('')}</div>`;
}
function pickedColor(id) { const on = document.querySelector(`#${id} [data-c].on`); return on ? on.dataset.c : COLORS[0]; }
function pick(btn, sel) { btn.parentElement.querySelectorAll(sel).forEach((x) => { x.classList.toggle('on', x === btn); x.setAttribute('aria-pressed', String(x === btn)); }); }
document.addEventListener('click', (e) => {
  const sw = e.target.closest('.colors [data-c]');
  if (sw) pick(sw, '[data-c]');
  const sg = e.target.closest('.seg button');
  if (sg) { pick(sg, 'button'); sg.parentElement.dispatchEvent(new Event('change')); }
});
function segVal(id) { const on = document.querySelector(`#${id} button.on`); return on ? on.dataset.v : null; }
function seg(id, opts, val, label = '') { return `<div class="seg" id="${id}" role="group"${label ? ` aria-label="${esc(label)}"` : ''}>${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === val ? 'on' : ''}" aria-pressed="${v === val}">${l}</button>`).join('')}</div>`; }

// ------------------------------------------------------------------ account switcher
function openAcct() {
  closePal(); rememberOpener('acct');
  const r = $('acctBtn').getBoundingClientRect(); const pop = $('acctPop');
  pop.style.left = r.left + 'px'; pop.style.top = (r.bottom + 6) + 'px';
  pop.innerHTML = S.profiles.map((p, i) => `<div class="prow ${p.id === cur.profileId ? 'on' : ''}" data-p="${p.id}" role="button" tabindex="0">${ava(p)}<div class="tx"><div class="n">${esc(p.name)}</div><div class="c">${esc(profileDetail(p) || 'Không có tin mới')}</div></div>${i < 9 ? `<span class="kbd">${MOD} ${i + 1}</span>` : ''}</div>`).join('')
    + `<div class="prow sep" data-act="add" role="button" tabindex="0"><span class="ava" style="background:var(--fill2);color:var(--ink)">${GI.plus}</span><div class="tx"><div class="n">Thêm hồ sơ</div></div></div>`
    + `<div class="prow" data-act="manage" role="button" tabindex="0"><span class="ava" style="background:var(--fill2);color:var(--ink)">${LI.settings.replace('<svg', '<svg class="gi"')}</span><div class="tx"><div class="n">Quản lý hồ sơ</div><div class="c">Cài đặt › Hồ sơ</div></div></div>`;
  pop.classList.remove('hidden'); $('acctBtn').setAttribute('aria-expanded', 'true');
  syncPeek();
  const f = pop.querySelector('.prow.on') || pop.querySelector('.prow'); if (f) f.focus();
}
function closeAcct() { if ($('acctPop').classList.contains('hidden')) return; $('acctPop').classList.add('hidden'); $('acctBtn').setAttribute('aria-expanded', 'false'); syncPeek(); giveFocusBack('acct'); }
$('acctPop').addEventListener('click', (e) => {
  const r = e.target.closest('.prow'); if (!r) return;
  if (r.dataset.p) { selectProfile(r.dataset.p); toast('Đã đổi sang ' + prof(r.dataset.p).name); return; }
  closeAcct();
  if (r.dataset.act === 'add') profileForm(null);
  if (r.dataset.act === 'manage') { panel = 'settings'; setTab = 'prof'; editId = null; render(); }
});
$('acctPop').addEventListener('keydown', (e) => {
  const rows = [...$('acctPop').querySelectorAll('.prow')]; const i = rows.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]; if (n) n.focus(); }
  if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); const r = rows[i]; if (r.dataset.p) selectProfile(r.dataset.p, true); else r.click(); }
});

// ------------------------------------------------------------------ web services: service bar + browser tabs
function slotNow(p) { if (!p) return null; if (cur.tab !== 'browser') return cur.tab; const b = S.browser && S.browser[p.id]; return b && b.active ? 'tab:' + b.active : null; }
function isPopped(pid, slot) { return (S.popped || []).some((x) => x.profileId === pid && x.slot === slot); }
let barKey = '';
function renderWeb() {
  const p = prof(cur.profileId); if (!p) return;
  const k = cur.tab; const isB = k === 'browser';
  $('pWeb').classList.toggle('isBrowser', isB);
  $('btabs').classList.toggle('hidden', !isB);
  if (barKey !== k) {   // khung thanh dịch vụ chỉ dựng lại khi đổi dịch vụ (ô địa chỉ đang gõ không bị xoá)
    barKey = k;
    $('webbar').innerHTML = `<div class="wbName" id="wbName"></div>
      <div class="navs" id="navs"><button data-nav="back" title="Quay lại" aria-label="Quay lại">←</button><button data-nav="forward" title="Đi tiếp" aria-label="Đi tiếp">→</button><button data-nav="reload" title="Tải lại" aria-label="Tải lại">⟳</button><button data-nav="home" title="Trang chủ" aria-label="Trang chủ">⌂</button></div>
      ${isB ? '<input class="addr" id="addr" aria-label="Địa chỉ trang" placeholder="Gõ địa chỉ hoặc từ khoá rồi Enter" spellcheck="false" autocomplete="off">' : '<span class="wbUrl mute" id="wbUrl"></span>'}
      <div class="quick" id="quick" role="group" aria-label="Đổi nhanh tài khoản cho dịch vụ này" title="Đổi nhanh tài khoản cho dịch vụ này"></div>
      <button class="popBtn" id="popBtn" title="Tách trang này ra cửa sổ riêng (đóng cửa sổ đó là gắn lại)">${GI.pop} Tách cửa sổ</button>`;
    $('navs').querySelectorAll('button').forEach((b) => { b.onclick = () => mt.call('app:nav', { profileId: cur.profileId, kind: cur.tab, action: b.dataset.nav }); });
    $('popBtn').onclick = () => popOutCurrent();
    if (isB) {
      $('addr').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); const v = $('addr').value; if (v.trim()) call('br:go', { profileId: cur.profileId, url: v }).then(() => $('addr').blur()).catch(() => {}); }
        if (e.key === 'Escape') { $('addr').blur(); showViewState(); }
      });
      $('addr').addEventListener('focus', () => $('addr').select());
    }
  }
  const wn = `${icon(k)}<b>${esc(SVC[k].n)}</b><span>· ${esc(p.name)}</span>`; if ($('wbName').__h !== wn) { $('wbName').innerHTML = wn; $('wbName').__h = wn; }
  const others = S.profiles.filter((q) => hasSvc(q, k));
  const qh = others.length > 1 ? others.map((q) => { const c = cnt(q.id, k); return `<button class="${q.id === p.id ? 'on' : ''}" data-p="${q.id}" title="${esc(q.name)}" aria-pressed="${q.id === p.id}" aria-label="${esc(q.name + (c.n ? `, ${c.n} tin chưa đọc` : c.dot ? ', có tin mới' : ''))}">${ava(q)}${esc(q.name.split(/[\s·]+/)[0])}${c.n ? ` <span class="n">${countText(c.n)}</span>` : c.dot ? ' <span class="n">•</span>' : ''}</button>`; }).join('') : '';
  if (qh !== $('quick').__h) keepFocus($('quick'), () => { $('quick').innerHTML = qh; $('quick').__h = qh; });
  $('quick').querySelectorAll('button').forEach((b) => { b.onclick = () => selectProfile(b.dataset.p); });
  if (isB) renderTabs(p);
  const slot = slotNow(p); const pop = slot && isPopped(p.id, slot);
  $('popBtn').disabled = !slot || pop;
  const wa = pop
    ? `<div class="poppedNote"><div class="big">${GI.pop}</div><h3>${esc(isB ? tabTitle(p, slot.slice(4)) : SVC[k].n)} đang mở ở cửa sổ riêng</h3><p class="mute">Đóng cửa sổ đó (hoặc bấm Gắn lại) để trang quay về đây, không phải tải lại.</p><div class="row" style="justify-content:center"><button id="pnFocus">Đưa cửa sổ lên trước</button><button class="pri" id="pnDock">${GI.dock} Gắn lại vào đây</button></div></div>`
    : '<div class="loading" id="webHint">Đang tải…</div>';
  if (wa !== $('webArea').__h) keepFocus($('webArea'), () => { $('webArea').innerHTML = wa; $('webArea').__h = wa; });
  if (pop) { $('pnFocus').onclick = () => call('pop:focus', { profileId: p.id, slot }); $('pnDock').onclick = () => call('pop:dock', { profileId: p.id, slot }); }
  showViewState();
}
function tabTitle(p, id) { const t = ((S.browser[p.id] || {}).tabs || []).find((x) => x.id === id); return t ? (t.title || t.url) : 'Tab'; }
function showViewState() {
  const p = prof(cur.profileId); if (!p || panel !== 'web') return;
  const slot = slotNow(p); const v = VS[p.id + '|' + slot] || {};
  const nav = $('navs'); if (nav) { nav.querySelector('[data-nav=back]').disabled = !v.canBack; nav.querySelector('[data-nav=forward]').disabled = !v.canFwd; }
  if ($('addr') && document.activeElement !== $('addr')) {
    const t = cur.tab === 'browser' && ((S.browser[p.id] || {}).tabs || []).find((x) => 'tab:' + x.id === slot);
    const u = v.url || (t && t.url) || ''; $('addr').value = u === 'about:blank' ? '' : u;
  }
  if ($('wbUrl')) $('wbUrl').textContent = v.url ? v.url.replace(/^https?:\/\//, '').slice(0, 120) : '';
}
function popOutCurrent(at) {
  const p = prof(cur.profileId); if (!p) return;
  return call('pop:out', { profileId: p.id, slot: slotNow(p), at }).then((l) => { S.popped = l; render(); toast('Đã tách ra cửa sổ riêng. Đóng cửa sổ đó là trang về lại đây.'); }).catch(() => {});
}

// trình duyệt: dải tab (ghim: Drive, Gmail, trang mở sẵn) + tab mới; kéo tab ra ngoài cửa sổ = tách cửa sổ
function favHtml(t) {
  if (t.kind === 'drive') return '<span class="fav" style="background:#1fa463">▲</span>';
  if (t.kind === 'gmail') return '<span class="fav" style="background:var(--gmail)">M</span>';
  if (t.icon) return `<span class="fav"><img src="${esc(t.icon)}" alt="" onerror="this.parentNode.textContent='◎'"></span>`;
  return `<span class="fav" style="background:var(--web)">${esc((t.title || '?').trim()[0] || '◎').toUpperCase()}</span>`;
}
let dragTab = null;
function renderTabs(p) {
  const b = (S.browser || {})[p.id]; if (!b) return;
  // 3.0.1: tab dùng được bằng bàn phím: Tab tới tab đang mở (roving tabindex), ← → Home End để đi, Enter / Space để mở,
  // Delete để đóng (trừ tab ghim), Shift+F10 = menu tab; Ctrl+Tab / Ctrl+Shift+Tab đổi tab ở mọi chỗ
  const html = b.tabs.map((t) => `<div class="btab ${t.id === b.active ? 'on' : ''} ${t.pinned ? 'pin' : ''}" role="tab" aria-selected="${t.id === b.active}" tabindex="${t.id === b.active ? 0 : -1}" draggable="true" data-id="${t.id}" title="${esc(t.title || t.url)}${t.popped ? ' (đang ở cửa sổ riêng)' : ''}">${favHtml(t)}<span class="tt">${esc(t.pinned && t.kind !== 'start' ? (t.kind === 'drive' ? 'Drive' : t.kind === 'gmail' ? 'Gmail' : t.title) : (t.title || t.url))}</span>${t.popped ? `<span class="popd" title="Đang ở cửa sổ riêng">${GI.pop}</span>` : ''}${t.pinned ? '' : '<button class="x" data-close="' + t.id + '" title="Đóng tab" aria-label="Đóng tab" tabindex="-1">×</button>'}</div>`).join('')
    + `<button class="bnew" id="bNew" title="Tab mới (${MOD}+T)" aria-label="Tab mới">${GI.plus}</button>`;
  if (html === $('btabs').__h) return;
  keepFocus($('btabs'), () => { $('btabs').innerHTML = html; $('btabs').__h = html; });
  $('bNew').onclick = () => newTab();
}
function cycleTab(dir) {
  if (panel !== 'web' || cur.tab !== 'browser' || overlayOpen()) return;
  const p = prof(cur.profileId); const b = p && S.browser && S.browser[p.id]; if (!b || !b.tabs.length) return;
  const list = b.tabs.filter((t) => !t.popped || t.id === b.active); const i = list.findIndex((t) => t.id === b.active);
  const n = list[(i + dir + list.length) % list.length];
  if (n && n.id !== b.active) { markNext = true; call('br:activate', { profileId: p.id, id: n.id }).catch(() => {}); }
}
$('btabs').addEventListener('keydown', (e) => {
  const t = e.target.closest('.btab'); if (!t || e.target !== t) return;
  const tabs = [...$('btabs').querySelectorAll('.btab')]; const i = tabs.indexOf(t);
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (to !== undefined) { e.preventDefault(); const n = tabs[(to + tabs.length) % tabs.length]; tabs.forEach((x) => { x.tabIndex = x === n ? 0 : -1; }); n.focus(); return; }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); markNext = true; call('br:activate', { profileId: cur.profileId, id: t.dataset.id }).catch(() => {}); return; }
  if (e.key === 'Delete' && !t.classList.contains('pin')) { e.preventDefault(); call('br:close', { profileId: cur.profileId, id: t.dataset.id }).catch(() => {}); return; }
  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = t.getBoundingClientRect(); openTabMenu(t.dataset.id, r.left, r.bottom); }
});
function newTab(url) { return call('br:new', { profileId: cur.profileId, url }).then(() => { setTimeout(() => { if ($('addr') && !url) $('addr').focus(); }, 50); }).catch(() => {}); }
$('btabs').addEventListener('click', (e) => {
  const x = e.target.closest('[data-close]'); const p = prof(cur.profileId); if (!p) return;
  if (x) { e.stopPropagation(); call('br:close', { profileId: p.id, id: x.dataset.close }).catch(() => {}); return; }
  const t = e.target.closest('.btab'); if (t) { markNext = true; call('br:activate', { profileId: p.id, id: t.dataset.id }).catch(() => {}); }
});
$('btabs').addEventListener('auxclick', (e) => {   // chuột giữa: đóng tab (không đóng tab ghim)
  const t = e.target.closest('.btab'); if (!t || e.button !== 1 || t.classList.contains('pin')) return;
  call('br:close', { profileId: cur.profileId, id: t.dataset.id }).catch(() => {});
});
$('btabs').addEventListener('contextmenu', (e) => { const t = e.target.closest('.btab'); if (!t) return; e.preventDefault(); openTabMenu(t.dataset.id, e.clientX, e.clientY); });
$('btabs').addEventListener('dragstart', (e) => { const t = e.target.closest('.btab'); if (!t) return; dragTab = t.dataset.id; t.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'tab:' + t.dataset.id); });
$('btabs').addEventListener('dragover', (e) => { if (dragTab) e.preventDefault(); });
$('btabs').addEventListener('drop', (e) => {
  e.preventDefault(); const t = e.target.closest('.btab'); if (!dragTab || !t || t.dataset.id === dragTab) return;
  const tabs = S.browser[cur.profileId].tabs; const to = tabs.findIndex((x) => x.id === t.dataset.id);
  call('br:move', { profileId: cur.profileId, id: dragTab, to }).catch(() => {}); dragTab = null;
});
$('btabs').addEventListener('dragend', (e) => {
  const id = dragTab; dragTab = null; document.querySelectorAll('.btab.drag').forEach((x) => x.classList.remove('drag'));
  if (!id) return;
  // thả ra ngoài cửa sổ app → tách tab đó thành cửa sổ riêng ngay chỗ thả (Chromium có thể báo toạ độ 0 trên vài máy: khi đó bỏ qua)
  const x = e.screenX, y = e.screenY;
  const out = (x || y) && (x < window.screenX || y < window.screenY || x > window.screenX + window.outerWidth || y > window.screenY + window.outerHeight);
  if (out) dragOut(id, x, y);
});
function dragOut(id, x, y) { return call('pop:out', { profileId: cur.profileId, slot: 'tab:' + id, at: { x, y } }).then((l) => { S.popped = l; render(); }).catch(() => {}); }
function openTabMenu(id, x, y) {
  closeTabMenu(); rememberOpener('tabm');
  const t = ((S.browser[cur.profileId] || {}).tabs || []).find((q) => q.id === id); if (!t) return;
  const m = document.createElement('div'); m.className = 'pop tabMenu'; m.style.cssText = `left:${Math.min(x, innerWidth - 230)}px;top:${y + 4}px;width:220px;padding:6px`;
  m.innerHTML = [['pop', GI.pop + ' Tách ra cửa sổ riêng', !t.popped], ['pin', t.pinned ? 'Bỏ ghim tab' : 'Ghim tab', t.kind === 'web' || t.kind === 'start'], ['close', 'Đóng tab', !t.pinned]]
    .filter((r) => r[2]).map(([a, l]) => `<div class="prow" data-a="${a}" role="menuitem" tabindex="0">${l}</div>`).join('');
  m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Tab');
  m.onkeydown = (e) => {
    const rows = [...m.querySelectorAll('.prow')]; const i = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]; if (n) n.focus(); }
    if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); rows[i].click(); }
  };
  m.onclick = (e) => {
    const r = e.target.closest('[data-a]'); if (!r) return; closeTabMenu();
    if (r.dataset.a === 'pop') dragOut(id);
    if (r.dataset.a === 'pin') call('br:pin', { profileId: cur.profileId, id, on: !t.pinned }).catch(() => {});
    if (r.dataset.a === 'close') call('br:close', { profileId: cur.profileId, id }).catch(() => {});
  };
  document.body.appendChild(m); syncPeek();
  const f = m.querySelector('.prow'); if (f) f.focus();
}
function closeTabMenu() { const m = document.querySelector('.tabMenu'); if (m) { m.remove(); syncPeek(); giveFocusBack('tabm'); } }

// ------------------------------------------------------------------ Hộp thư chung
let EV = [];
function ago(at) {
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return 'vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút'; if (s < 86400) return Math.floor(s / 3600) + ' giờ';
  if (s < 172800) return 'Hôm qua'; return new Date(at).toLocaleDateString('vi-VN');
}
let inboxSig = '';
function inboxFilterArg() { return inboxFilter === 'all' ? {} : prof(inboxFilter) ? { profileId: inboxFilter } : { kind: inboxFilter }; }
function closeInboxMenu(back) {
  const m = $('fd_menu'); if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden'); $('fd_more').setAttribute('aria-expanded', 'false'); if (back) $('fd_more').focus();
}
// force = vẽ lại dù danh sách không đổi (đổi bộ lọc). Chỉ có số tin đổi thì sửa tại chỗ, giữ focus + vị trí cuộn (3.0.1)
async function renderInbox(force) {
  EV = await call('feed:list');
  if (panel !== 'inbox') return;
  const kinds = [['all', 'Tất cả'], ['slack', 'Slack'], ['google', 'Gmail'], ['trello', 'Trello'], ['discord', 'Discord'], ...(anyTeams() ? [['teams', 'Teams']] : [])];
  const match = (e) => inboxFilter === 'all' || (e.k || 'slack') === inboxFilter || e.p === inboxFilter;
  const items = EV.filter(match); const unreadN = EV.filter((e) => !e.read).length;
  const subText = `${unreadN} tin chưa đọc · mọi hồ sơ`;
  const sig = JSON.stringify([inboxFilter, EV.map((e) => e.id + (e.read ? 'r' : '')), S.profiles.map((p) => p.id + p.name + p.color + (p.logo ? 1 : 0)), anyTeams(), Math.floor(Date.now() / 60000)]);
  if (!force && sig === inboxSig && $('inbSub')) { $('inbSub').textContent = subText; return; }
  inboxSig = sig;
  const row = (e) => { const p = prof(e.p); const k = e.k || 'slack';
    return `<div class="item ${e.read ? 'read' : ''}" data-ev="${e.id}" role="button" tabindex="0" aria-label="${esc((e.read ? '' : 'Chưa đọc: ') + (e.t || '(không tiêu đề)') + ' · ' + (KIND_NAME[k] || k) + ' · ' + (p ? p.name : '?') + (e.b ? ' — ' + e.b : '') + ' · ' + ago(e.at))}">${icon(k)}<div style="min-width:0"><div class="t">${esc(e.t || '(không tiêu đề)')}</div><div class="p">${esc(KIND_NAME[k] || k)} · ${esc(p ? p.name : '?')}${e.b ? ' — ' + esc(e.b) : ''}</div></div><div class="m">${ago(e.at)}${p ? ava(p) : ''}</div></div>`; };
  const unread = items.filter((e) => !e.read); const read = items.filter((e) => e.read).slice(0, 60);
  const filtered = inboxFilter !== 'all';
  // không còn tin trong danh sách nhưng trang Slack/Discord… vẫn báo số chưa đọc (tin tới trước khi mở app): nói rõ để khỏi hiểu là "hết tin"
  const pending = WEB_SVCS.map((k) => [k, svcCount(k)]).filter(([, c]) => c.n);
  const empty = pending.length && !filtered
    ? `<div class="mute inbHint">Danh sách chỉ gom tin tới từ lúc mở app. Trên trang vẫn còn: ${pending.map(([k, c]) => `${esc(SVC[k].n)} ${countText(c.n)}`).join(' · ')}.<div class="row">${pending.map(([k]) => `<button class="sm" data-goto="${k}">Mở ${esc(SVC[k].n)}</button>`).join('')}</div></div>`
    : '<div class="mute inbHint">Chưa có tin. Tin nhắn riêng, nhắc tên, thư mới của mọi hồ sơ sẽ gom về đây.</div>';
  keepFocus($('pInbox'), () => {
    $('pInbox').innerHTML = `<div class="inboxWrap"><div class="head"><h1>Hộp thư chung</h1><span class="sub" id="inbSub">${subText}</span><span class="grow"></span>
    <button id="fd_read">Đánh dấu đã đọc</button>
    <div class="more"><button class="tbtn" id="fd_more" aria-haspopup="menu" aria-expanded="false" aria-controls="fd_menu" aria-label="Thao tác khác" title="Thao tác khác">${LI.more}</button>
      <div class="menu hidden" id="fd_menu" role="menu" aria-label="Thao tác khác"><button role="menuitem" class="danger" id="fd_clear" title="Không ảnh hưởng tin trong Slack/Gmail…">${filtered ? 'Xoá các tin đang lọc khỏi danh sách' : 'Xoá danh sách tin'}</button></div></div></div>
    <div class="chips" role="group" aria-label="Lọc tin">${kinds.map(([k, n]) => `<button class="fchip ${inboxFilter === k ? 'on' : ''}" data-f="${k}" aria-pressed="${inboxFilter === k}">${n}</button>`).join('')}${S.profiles.map((p) => `<button class="fchip ${inboxFilter === p.id ? 'on' : ''}" data-f="${p.id}" aria-pressed="${inboxFilter === p.id}">${ava(p)}${esc(p.name)}</button>`).join('')}</div>
    <div class="list">${unread.length ? `<div class="group" id="g_new">Mới nhất</div><div class="rows" role="group" aria-labelledby="g_new">${unread.map(row).join('')}</div>` : ''}${read.length ? `<div class="group" id="g_read">Đã đọc</div><div class="rows" role="group" aria-labelledby="g_read">${read.map(row).join('')}</div>` : ''}
    ${items.length ? '' : empty}</div></div>`;
  });
  $('pInbox').querySelectorAll('.fchip').forEach((c) => { c.onclick = () => { inboxFilter = c.dataset.f; renderInbox(true); }; });
  $('pInbox').querySelectorAll('[data-goto]').forEach((b) => { b.onclick = () => go(b.dataset.goto); });
  $('fd_read').onclick = async () => { await call('feed:readAll', inboxFilterArg()); toast('Đã đánh dấu đã đọc'); await refresh(); };
  $('fd_more').onclick = () => {
    const m = $('fd_menu'); const open = m.classList.contains('hidden');
    m.classList.toggle('hidden', !open); $('fd_more').setAttribute('aria-expanded', String(open)); if (open) $('fd_clear').focus();
  };
  $('fd_menu').onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeInboxMenu(true); } if (e.key === 'Tab') closeInboxMenu(false); };
  // 3.0.1: xoá theo bộ lọc đang chọn, có "Hoàn tác" (không hỏi lại)
  $('fd_clear').onclick = async () => {
    closeInboxMenu(true);
    const removed = await call('feed:clear', inboxFilterArg());
    await refresh();
    if (!removed.length) { toast('Không có tin nào để xoá'); return; }
    toast(`Đã xoá ${removed.length} tin khỏi danh sách`, false, { label: 'Hoàn tác', fn: async () => { await call('feed:restore', { events: removed }); toast(`Đã đưa lại ${removed.length} tin`); await refresh(); } });
  };
  $('pInbox').querySelectorAll('[data-ev]').forEach((el) => {
    const open = async () => { const ev = EV.find((x) => x.id === +el.dataset.ev); await call('feed:open', { id: +el.dataset.ev }); if (ev) { cur.profileId = ev.p; cur.tab = ev.k === 'google' ? 'browser' : (ev.k || 'slack'); panel = 'web'; } };
    el.onclick = open; el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  });
}
document.addEventListener('mousedown', (e) => { if ($('fd_menu') && !e.target.closest('.more')) closeInboxMenu(false); });
function renderFeed() { return renderInbox(); }   // tên cũ (2.x)

// ------------------------------------------------------------------ Cài đặt
const SET_TABS = [['prof', 'Hồ sơ'], ['git', 'Git'], ['vault', 'Két sắt'], ['notif', 'Thông báo'], ['perf', 'Hiệu năng'], ['look', 'Giao diện'], ['keys', 'Phím tắt'], ['upd', 'Cập nhật']];
function renderSettings() {
  const upd = S.update && ['available', 'ready', 'needFull'].includes(S.update.state);
  const vnew = S.vault && !S.vault.on && !S.vault.hintSeen;
  const body = { prof: setProfiles, git: setGit, vault: setVault, notif: setNotif, perf: setPerf, look: setLook, keys: setKeys, upd: setUpdate }[setTab] || setProfiles;
  $('pSet').innerHTML = `<div class="set"><div class="setnav" role="tablist" aria-label="Cài đặt">${SET_TABS.map(([k, n]) => `<button role="tab" class="${setTab === k ? 'on' : ''}" data-t="${k}" aria-selected="${setTab === k}">${n}${k === 'upd' && upd ? '<span class="rcnt upd">↑</span>' : ''}${k === 'vault' && vnew ? '<span class="badge vnew">mới</span>' : ''}</button>`).join('')}</div><div class="setbody"><div class="inner" id="setBody"></div></div></div>`;
  $('pSet').querySelectorAll('.setnav button').forEach((b) => { b.onclick = () => { setTab = b.dataset.t; if (setTab !== 'prof') editId = null; renderSettings(); }; });
  body();
}
function sw(id, on, attrs = '', label = '') { return `<button class="sw ${on ? 'on' : ''}"${id ? ` id="${id}"` : ''} role="switch" aria-checked="${!!on}"${label ? ` aria-label="${esc(label)}"` : ''} ${attrs}></button>`; }

function setProfiles() {
  if (editId) return profileEditor(editId === 'new' ? null : prof(editId));
  const vh = S.vault && !S.vault.on && !S.vault.hintSeen && S.profiles.length;
  $('setBody').innerHTML = `${vh ? `<div class="warnbox vhint" id="v_hint"><span class="grow"><b>Mới: Két sắt.</b> Khoá app bằng mật khẩu chính và sao lưu mã hoá mọi hồ sơ, nick Git, phiên đăng nhập để chuyển sang máy mới. Không bật thì app vẫn chạy như cũ.</span><button class="sm" id="v_hintGo">Xem</button><button class="sm ghost" id="v_hintNo">Để sau</button></div>` : ''}<h2>Hồ sơ</h2><div class="mute small" style="margin-bottom:10px">Mỗi hồ sơ = 1 bộ tài khoản riêng (Slack, Discord, Trình duyệt, Trello, Teams, nick đẩy Git), phiên đăng nhập không lẫn nhau. ${MOD}+1…9 để đổi nhanh.</div>
    <div class="list plist" style="padding:0"><div class="rows">${S.profiles.map((p, i) => `<div class="item" data-edit="${p.id}">${ava(p)}<div style="min-width:0"><div class="t">${esc(p.name)}</div><div class="p">${['Slack', 'Discord', 'Trình duyệt', 'Trello', ...(p.teams ? ['Teams'] : []), 'Git'].join(' · ')}${p.gmail ? ' · ' + esc(p.gmail) : ''}</div></div>
      <div class="row"><button class="sm ghost" data-up="${p.id}" ${i ? '' : 'disabled'} title="Lên" aria-label="Đưa ${esc(p.name)} lên">↑</button><button class="sm ghost" data-down="${p.id}" ${i < S.profiles.length - 1 ? '' : 'disabled'} title="Xuống" aria-label="Đưa ${esc(p.name)} xuống">↓</button><button class="sm" data-edit="${p.id}" aria-label="Sửa ${esc(p.name)}">Sửa</button></div></div>`).join('') || '<div class="item mute">Chưa có hồ sơ nào.</div>'}</div></div>
    <div class="row" style="margin-top:12px"><button class="pri" id="sp_add">${GI.plus} Thêm hồ sơ</button><span class="grow"></span><button id="s_export">Xuất danh sách hồ sơ</button><button id="s_import">Nhập danh sách hồ sơ</button></div>
    <div class="mute small" style="margin-top:6px">Xuất / nhập để chuyển sang máy Mac/Windows khác. File chỉ có tên, workspace, Gmail, nick và cặp Git; <b>không có</b> token, SSH key hay phiên đăng nhập.</div>`;
  $('setBody').querySelectorAll('[data-edit]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); editId = b.dataset.edit; renderSettings(); }; });
  $('setBody').querySelectorAll('[data-up],[data-down]').forEach((b) => { b.onclick = async (e) => { e.stopPropagation(); await call('prof:move', { id: b.dataset.up || b.dataset.down, dir: b.dataset.up ? -1 : 1 }); await refresh(); }; });
  $('sp_add').onclick = () => profileForm(null);
  if ($('v_hintGo')) { $('v_hintGo').onclick = () => { setTab = 'vault'; renderSettings(); }; $('v_hintNo').onclick = async () => { await call('vault:hintSeen'); S.vault.hintSeen = true; renderSettings(); }; }
  $('s_export').onclick = async () => { const f = await call('app:export'); if (f) toast('Đã lưu ' + f); };
  $('s_import').onclick = async () => { const r = await call('app:import'); if (r) { toast(`Đã nhập: thêm ${r.added}, cập nhật ${r.updated}`); await refresh(); } };
}

// mở form hồ sơ (tên cũ giữ cho test): 3.0 nằm trong Cài đặt › Hồ sơ
function profileForm(p) { closeAll(); panel = 'settings'; setTab = 'prof'; editId = p && p.id ? p.id : 'new'; render(); setTimeout(() => $('f_name') && $('f_name').focus(), 30); }

async function profileEditor(p) {
  const isNew = !p;
  p = p || { color: COLORS[S.profiles.length % COLORS.length], notify: true };
  try { GS = await call('git:state'); } catch (_) { GS = GS || { accounts: [], profilePairs: {}, profilePush: {} }; }
  if (setTab !== 'prof') return;
  const push = (!isNew && GS.profilePush && GS.profilePush[p.id]) || '';
  const sec = (k, title, inner) => `<div class="sect"><h3>${icon(k)}${title}</h3>${inner}</div>`;
  $('setBody').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="sm ghost" id="f_back">← Danh sách hồ sơ</button></div>
  <h2>${isNew ? 'Hồ sơ mới' : 'Sửa hồ sơ: ' + esc(p.name)}</h2>
  <div class="sect"><div class="row" style="align-items:flex-start;gap:16px"><div class="logoPrev" id="f_logoPrev"></div><div class="grow">
    <div class="field"><label for="f_name">Tên hồ sơ</label><input id="f_name" value="${esc(p.name || '')}" placeholder="Công ty / Khách A / Cá nhân"></div>
    <div class="row"><button class="sm" id="f_logoPick">Chọn logo…</button><button class="sm ghost" id="f_logoDel">Bỏ logo</button><input type="file" id="f_logoFile" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden"></div>
    <label id="f_colorLbl">Màu (khi không có logo)</label>${colorPicker('f_color', p.color, 'Màu (khi không có logo)')}</div></div></div>
  <div class="svcGrid">
  ${sec('slack', 'Slack', `<div class="field"><label for="f_slack">Workspace</label><input id="f_slack" value="${esc(p.slackUrl || '')}" placeholder="https://tencongty.slack.com"><span class="hint">Để trống = chọn khi đăng nhập.</span></div>`)}
  ${sec('discord', 'Discord', `<div class="field"><label for="f_discord">Link server/kênh mở sẵn</label><input id="f_discord" value="${esc(p.discordUrl || '')}" placeholder="https://discord.com/channels/..."><span class="hint">Để trống = trang chủ Discord.</span></div>`)}
  ${sec('browser', 'Trình duyệt (Drive, Gmail, web)', `<div class="field"><label for="f_gmail">Gmail đi kèm (Drive/Docs/Gmail mở đúng tài khoản)</label><input id="f_gmail" value="${esc(p.gmail || '')}" placeholder="ten@congty.com"></div>
    <div class="field"><label for="f_start">Trang mở sẵn (mỗi dòng 1 link, thành tab ghim cạnh Drive + Gmail)</label><textarea id="f_start" rows="2" placeholder="https://figma.com/files&#10;https://congty.vn/wiki">${esc((p.startPages || []).join('\n'))}</textarea></div>`)}
  ${sec('trello', 'Trello', `<div class="field"><label for="f_trello">Link bảng hoặc workspace mở sẵn</label><input id="f_trello" value="${esc(p.trelloUrl || '')}" placeholder="https://trello.com/w/tencongty"><span class="hint">Để trống = trang chủ Trello.</span></div>`)}
  ${sec('teams', 'Microsoft Teams', `<div class="toggle" style="border:0;padding-top:0"><span>Bật Teams cho hồ sơ này</span>${sw('f_teams', p.teams, '', 'Bật Teams cho hồ sơ này')}</div>
    <div class="field" id="f_teamsBox"><label for="f_teamsUrl">Link mở sẵn (tuỳ chọn)</label><input id="f_teamsUrl" value="${esc(p.teamsUrl || '')}" placeholder="https://teams.microsoft.com/v2/"></div>`)}
  ${sec('git', 'Git', `<div class="field"><label for="f_push">Nick đẩy (đứng tên commit trên repo đích)</label><select id="f_push"><option value="">— chọn —</option>${accOpts(push, GS.pullAcc)}</select>
    <span class="hint">Kéo code luôn bằng nick kéo chung${GS.pullAcc ? ` (<b>${esc((accOf(GS.pullAcc) || {}).user || '')}</b>)` : ''}. <a href="#" id="f_gitGo">Thêm / quản lý nick ở Cài đặt › Git</a>.</span></div>`)}
  </div>
  ${errBox('f_err')}
  <div class="row" style="margin-top:6px">${isNew ? '' : '<button class="err" id="f_del">Xoá hồ sơ</button>'}<span class="grow"></span><button id="f_cancel">Huỷ</button><button class="pri" id="f_save">Lưu</button></div>`;
  let logo = p.logo || '';
  const showLogo = () => { setAvatar($('f_logoPrev'), { name: $('f_name').value || p.name || '?', color: pickedColor('f_color') || p.color, logo }); $('f_logoDel').classList.toggle('hidden', !logo); };
  showLogo(); $('f_name').addEventListener('input', showLogo); $('f_color').addEventListener('click', () => setTimeout(showLogo));
  const teamsBox = () => $('f_teamsBox').classList.toggle('hidden', !$('f_teams').classList.contains('on'));
  $('f_teams').onclick = () => { $('f_teams').classList.toggle('on'); $('f_teams').setAttribute('aria-checked', $('f_teams').classList.contains('on')); teamsBox(); }; teamsBox();
  $('f_logoPick').onclick = () => $('f_logoFile').click();
  $('f_logoFile').onchange = async (e) => { try { logo = await readLogo(e.target.files[0]); showLogo(); } catch (err) { toast(err.message, true); } e.target.value = ''; };
  $('f_logoDel').onclick = () => { logo = ''; showLogo(); };
  if ($('f_gitGo')) $('f_gitGo').onclick = (e) => { e.preventDefault(); editId = null; setTab = 'git'; renderSettings(); };
  const back = () => { editId = null; renderSettings(); };
  $('f_back').onclick = back; $('f_cancel').onclick = back;
  $('f_save').onclick = async () => {
    const r = await callIn('f_err', 'prof:save', { id: p.id, name: $('f_name').value, slackUrl: $('f_slack').value, gmail: $('f_gmail').value, trelloUrl: $('f_trello').value, discordUrl: $('f_discord').value,
      teams: $('f_teams').classList.contains('on'), teamsUrl: $('f_teamsUrl').value, startPages: $('f_start').value.split(/\n+/).map((x) => x.trim()).filter(Boolean),
      color: pickedColor('f_color'), notify: p.notify !== false, notifyApps: p.notifyApps || {}, logo });
    let msg = 'Đã lưu hồ sơ';
    if ($('f_push') && $('f_push').value !== push) {
      const g = await call('git:setPush', { profileId: r.id, accId: $('f_push').value || null }).catch(() => null);
      if (g && g.moved) msg += ` · nick đẩy mới áp dụng cho ${g.moved} dự án Git`;
    }
    toast(msg); editId = null;
    if (isNew) { cur.profileId = r.id; cur.tab = 'slack'; panel = 'web'; }
    await refresh();
  };
  if (!isNew) $('f_del').onclick = async () => {
    if (!confirm(`Xoá hồ sơ "${p.name}"?`)) return;
    const wipe = confirm('Xoá luôn dữ liệu đăng nhập (Slack, Google, Trello…) của hồ sơ này trên máy?\n(OK = xoá, Cancel = giữ)');
    await call('prof:delete', { id: p.id, wipe }); editId = null; if (cur.profileId === p.id) cur.profileId = null; await refresh();
  };
}

// Cài đặt › Git: nick kéo chung (một lần cho mọi hồ sơ) + danh sách nick + ghi chú chuyển dữ liệu (hiện một lần)
async function setGit() {
  try { GS = await call('git:state'); } catch (_) { return; }
  if (setTab !== 'git' || !$('setBody')) return;
  const usedAsPush = (id) => S.profiles.filter((p) => GS.profilePush[p.id] === id).map((p) => p.name);
  const legacy = (GS.legacyPull || []).filter((x) => x.accId !== GS.pullAcc);
  $('setBody').innerHTML = `<h2>Git</h2><div class="mute small" style="margin-bottom:10px">Kéo code từ repo nguồn bằng <b>một nick kéo chung</b> (nick của sếp), đẩy 1 commit sang repo đích bằng <b>nick đẩy riêng của từng hồ sơ</b> (chọn ở Cài đặt › Hồ sơ › Git). Commit chỉ đứng tên nick đẩy.</div>
  ${GS.gitVersion ? '' : '<div class="warnbox">Máy chưa có <b>Git</b>. Mac: chạy <span class="mono">xcode-select --install</span>. Windows: cài Git for Windows (git-scm.com) rồi mở lại app.</div>'}
  ${legacy.length && !GS.legacySeen ? `<div class="warnbox" id="sg_legacy"><b>Từ bản 3.0 mọi hồ sơ dùng chung một nick kéo.</b> App đã chọn <b>${esc((accOf(GS.pullAcc) || {}).label || '—')}</b> (nick nguồn của hồ sơ đầu tiên). Các hồ sơ trước đây kéo bằng nick khác:
    <ul>${legacy.map((x) => { const a = accOf(x.accId); return `<li>${esc(x.profileName || 'hồ sơ đã xoá')}: ${a ? `${esc(a.label)} (${esc(a.user)})` : 'nick đã xoá'}</li>`; }).join('')}</ul>
    Nick cũ vẫn giữ trong danh sách. Nếu repo nguồn của các hồ sơ đó chỉ nick cũ đọc được, hãy cho nick kéo chung quyền đọc repo đó (hoặc đổi nick kéo chung).
    <div class="row" style="margin-top:6px"><span class="grow"></span><button class="sm" id="sg_seen">Đã hiểu</button></div></div>` : ''}
  <div class="sect"><div class="field" style="margin:0"><label for="sg_pull">Nick kéo chung</label><div class="row"><select id="sg_pull" style="max-width:420px"><option value="">— chọn —</option>${accOpts(GS.pullAcc)}</select><button class="pri sm" id="sg_savePull">Lưu</button></div>
    <span class="hint">Chỉ cần quyền đọc (Contents: Read / read_repository) trên các repo nguồn.</span></div></div>
  <div class="sect"><h3>Nick Git (${GS.accounts.length})<span class="grow"></span><button class="pri sm" id="sg_add">${GI.plus} Thêm nick</button></h3>
    ${GS.accounts.map((a) => { const u = usedAsPush(a.id); return `<div class="acc"><div class="row"><b>${esc(a.label)}</b><span class="badge">${a.auth === 'ssh' ? 'SSH key' : 'PAT'}</span>${a.id === GS.pullAcc ? '<span class="badge b-ok">nick kéo chung</span>' : ''}${u.length ? `<span class="badge">nick đẩy · ${esc(u.join(', '))}</span>` : ''}${statusBadge(a)}<span class="grow"></span>
      <button class="sm" data-verify="${a.id}">Kiểm tra</button><button class="sm" data-editacc="${a.id}">Sửa</button></div>
      <div class="mute small">${esc(a.host)} · ${esc(a.user)} · ${esc(a.email)}</div>
      ${a.status && !a.status.ok ? `<div class="small" style="color:var(--err)">${esc(a.status.msg)}</div>` : ''}
      ${a.auth === 'ssh' && a.pub ? `<details><summary class="small mute">Public key (dán lên trang SSH keys của nick)</summary><div class="pub mono">${esc(a.pub)}</div><button class="sm" data-copy="${esc(a.pub)}">Copy</button></details>` : ''}</div>`; }).join('') || '<div class="mute">Chưa có nick nào.</div>'}</div>`;
  if ($('sg_seen')) $('sg_seen').onclick = async () => { await call('git:legacySeen'); setGit(); };
  $('sg_savePull').onclick = async () => { await call('git:setPull', { accId: $('sg_pull').value || null }); toast('Đã lưu nick kéo chung'); setGit(); };
  $('sg_add').onclick = () => accountForm(null);
  $('setBody').querySelectorAll('[data-verify]').forEach((b) => { b.onclick = async () => { b.disabled = true; const r = await call('git:verify', { id: b.dataset.verify }); toast(r.ok ? `Đúng nick: ${r.who}` : r.msg, !r.ok); setGit(); }; });
  $('setBody').querySelectorAll('[data-editacc]').forEach((b) => { b.onclick = () => accountForm(GS.accounts.find((a) => a.id === b.dataset.editacc)); });
  $('setBody').querySelectorAll('[data-copy]').forEach((b) => { b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('Đã copy public key'); }; });
}

function setNotif() {
  const cols = [['slack', 'Slack'], ['google', 'Gmail'], ['trello', 'Trello'], ['discord', 'Discord'], ...(anyTeams() ? [['teams', 'Teams']] : [])];
  $('setBody').innerHTML = `<h2>Thông báo</h2><div class="mute small" style="margin-bottom:10px">Bật = hiện thông báo của máy + chạy ngầm app đó để nhận tin (Slack/Trello/Discord/Teams mỗi app ~150–300 MB RAM). Gmail đếm thư qua feed, gần như không tốn RAM. Mọi tin vẫn gom vào Hộp thư chung.</div>
  <div class="sect" style="padding:6px 14px"><table class="ntable"><thead><tr><th>Hồ sơ</th><th>Báo tin</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
  ${S.profiles.map((p) => `<tr><td>${ava(p)} ${esc(p.name)}</td><td>${sw('', p.notify !== false, `data-n="${p.id}"`, `Báo tin · ${p.name}`)}</td>${cols.map(([k, l]) => `<td>${k === 'teams' && !p.teams ? '<span class="na" aria-label="Hồ sơ chưa bật Teams">—</span>' : sw('', notifyDefault(p, k), `data-n="${p.id}" data-k="${k}" ${p.notify === false ? 'disabled' : ''}`, `Báo tin ${l} · ${p.name}`)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 2}" class="mute">Chưa có hồ sơ.</td></tr>`}
  </tbody></table></div>`;
  $('setBody').querySelectorAll('[data-n]').forEach((b) => {
    b.onclick = async () => { const on = !b.classList.contains('on'); await call('prof:notify', { id: b.dataset.n, app: b.dataset.k, on }); const sb = document.querySelector('.setbody'); const top = sb ? sb.scrollTop : 0; await refresh(); if (document.querySelector('.setbody')) document.querySelector('.setbody').scrollTop = top; const n = $('setBody').querySelector(`[data-n="${b.dataset.n}"]${b.dataset.k ? `[data-k="${b.dataset.k}"]` : ':not([data-k])'}`); if (n) n.focus({ preventScroll: true }); };
  });
}
// giống notifyOn() bên main: chưa chỉnh lần nào thì Slack bật, Gmail bật khi có Gmail; Trello/Discord/Teams phải tick (2.7.1, đỡ RAM)
function notifyDefault(p, k) {
  const a = p.notifyApps || {};
  if (typeof a[k] === 'boolean') return a[k];
  return k === 'slack' || (k === 'google' && !!p.gmail);
}

function setPerf() {
  $('setBody').innerHTML = `<h2>Hiệu năng</h2>
  <div class="field"><label for="s_sleep">Ngủ app không dùng sau</label><select id="s_sleep" style="max-width:240px">${[[0, 'Không ngủ'], [5, '5 phút'], [10, '10 phút'], [20, '20 phút'], [30, '30 phút'], [60, '1 giờ']].map(([v, l]) => `<option value="${v}" ${S.settings.sleepMin === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <span class="hint">Đỡ RAM: app hoặc tab trình duyệt không mở quá thời gian này, không bật báo tin, không đang gọi/phát tiếng thì tắt hẳn; bấm vào lại thì mở lại đúng trang cũ (2–4 giây). Trang đang ở cửa sổ riêng không bao giờ ngủ.</span></div>
  <div class="toggle"><span>Tự chạy ngầm khi mở máy (để không lỡ tin)</span>${sw('s_login', S.settings.openAtLogin, '', 'Tự chạy ngầm khi mở máy')}</div>
  <div class="toggle"><span>Thoát hẳn ${'Tom Multitask'} <span class="mute small">(đóng cửa sổ thì app vẫn chạy ở khay để nhận tin)</span></span><button class="err sm" id="s_quit">Thoát hẳn</button></div>`;
  $('s_sleep').onchange = async (e) => { await call('app:setSleep', { min: +e.target.value }); toast('Đã lưu'); await refresh(); };
  $('s_login').onclick = async () => { await call('app:setLogin', { on: !$('s_login').classList.contains('on') }); await refresh(); };
  $('s_quit').onclick = () => call('app:quit');
}

function setLook() {
  $('setBody').innerHTML = `<h2>Giao diện</h2><div class="field"><label>Chủ đề</label>${seg('th_seg', [['', 'Theo máy'], ['light', 'Sáng'], ['dark', 'Tối']], S.settings.theme || '')}
    <span class="hint">Áp dụng cho khung app và cửa sổ tách ra. Trang web (Slack, Discord…) theo chủ đề này nếu trang có hỗ trợ.</span></div>`;
  $('th_seg').addEventListener('change', () => setTheme(segVal('th_seg')));
}
async function setTheme(t) { S.settings.theme = await call('app:setTheme', { theme: t || '' }); applyTheme(); if (panel === 'settings') renderSettings(); }
function toggleTheme() {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  return setTheme(dark ? 'light' : 'dark');
}

function setKeys() {
  const rows = [[`${MOD} + K`, 'Tìm và chuyển nhanh (khi con trỏ ở khung app)'], [`${MOD} + 1…9`, 'Đổi tài khoản (hồ sơ) thứ 1…9'], [`${MOD} + Shift + 1…9`, 'Đổi dịch vụ theo thứ tự ở cột trái'],
    [`${MOD} + Shift + E`, 'Dịch đoạn bôi đen sang tiếng Anh'], [`${MOD} + Shift + L`, 'Khoá app (khi đã bật Két sắt)'], [`${MOD} + T`, 'Tab mới (trong Trình duyệt)'], [`${MOD} + W`, 'Đóng tab (trong Trình duyệt, trừ tab ghim)'], [`${MOD} + L`, 'Tới thanh địa chỉ (trong Trình duyệt)'], ['Esc', 'Đóng bảng / hộp lệnh']];
  $('setBody').innerHTML = `<h2>Phím tắt</h2><div class="keys">${rows.map(([k, d]) => `<div class="toggle"><span>${d}</span><span class="kbd">${k}</span></div>`).join('')}</div>
  <div class="mute small" style="margin-top:10px">Khi con trỏ đang ở trong trang Slack/Discord, ${MOD}+K là phím tìm kênh của chính trang đó nên app không chiếm; bấm ô tìm ở thanh trên cùng để mở hộp lệnh.</div>`;
}

function setUpdate() {
  $('setBody').innerHTML = `<h2>Cập nhật</h2><div class="card" id="updCard"></div>
  <div class="brandRow"><img src="logo.svg" alt="" width="40" height="40"><div><b>Tom Multitask</b><div class="mute small">${esc(S.version)} · ${esc(S.platform)}</div></div></div>`;
  renderUpdate();
}

// ------------------------------------------------------------------ in-app update
function fmtMB(n) { return (n / 1048576).toFixed(1) + ' MB'; }
function renderUpdate() {
  const box = $('updCard'); const u = S.update; if (!box || !u) return;
  const L = u.latest;
  const head = { idle: '', checking: '<span class="badge">đang kiểm tra…</span>', latest: '<span class="badge b-ok">✓ đang là bản mới nhất</span>',
    available: `<span class="badge b-warn">có bản ${esc(L && L.version)}</span>`, downloading: '<span class="badge">đang tải…</span>',
    ready: '<span class="badge b-ok">đã tải xong, chờ khởi động lại</span>', needFull: '<span class="badge b-warn">cần tải bản đầy đủ</span>',
    bad: '<span class="badge b-err">bản mới lỗi trên máy này</span>', error: '<span class="badge b-err">lỗi</span>' }[u.state] || '';
  const pct = u.total ? Math.min(100, Math.round((u.got / u.total) * 100)) : 0;
  box.innerHTML = `<h2>Cập nhật ${head}</h2>
  <div class="mute small">Đang chạy <b>${esc(u.version)}</b>${u.fromPayload ? ` (bản cập nhật trong app, bộ cài gốc ${esc(u.shellVersion)})` : ''}${u.checkedAt ? ` · kiểm tra lúc ${esc(new Date(u.checkedAt).toLocaleString())}` : ''}</div>
  ${u.notice ? `<div class="warnbox">Bản ${esc(u.notice.from)} ${u.notice.type === 'corrupt' ? 'bị hỏng file' : 'lỗi khi khởi động'} nên app đã tự quay về ${esc(u.notice.to)}.</div>` : ''}
  ${L && u.state !== 'latest' ? `<div style="margin-top:10px"><b>Tom Multitask ${esc(L.version)}</b> <span class="mute small">${esc(String(L.date).slice(0, 10))}</span></div>
    ${L.notes ? `<div class="trSrc" id="u_notes" style="margin-top:6px;max-height:180px">${esc(L.notes)}</div>` : ''}
    ${L.reason ? `<div class="warnbox">${esc(L.reason)}</div>` : ''}` : ''}
  ${u.state === 'downloading' ? `<div class="prog" style="margin-top:10px"><div id="u_bar" style="width:${pct}%"></div></div><div class="mute small" id="u_pct">${pct}% · ${fmtMB(u.got)}${u.total ? ' / ' + fmtMB(u.total) : ''}</div>` : ''}
  ${u.error ? `<div class="warnbox" id="u_err">${esc(u.error)}</div>` : ''}
  <div class="row" style="margin-top:12px">
    ${u.state === 'available' ? '<button class="pri" id="u_dl">Tải bản cập nhật</button>' : ''}
    ${u.state === 'ready' ? '<button class="ok" id="u_restart">Khởi động lại để cập nhật</button>' : ''}
    ${(u.state === 'needFull' || u.state === 'bad') && L && L.fullUrl ? '<button class="pri" id="u_full">Tải bản đầy đủ</button>' : ''}
    ${['checking', 'downloading', 'ready'].includes(u.state) ? '' : '<button id="u_check">Kiểm tra cập nhật</button>'}
  </div>
  <details style="margin-top:10px" ${u.token.source !== 'none' ? 'open' : ''}><summary class="mute small" style="cursor:pointer">GitHub token (không bắt buộc, chỉ cần khi repo app để private)</summary>${tokenBox(u)}</details>
  <label class="chkl"><input type="checkbox" id="u_auto" ${S.settings.autoUpdate ? 'checked' : ''}> Tự kiểm tra bản mới (tối đa 6 giờ một lần)</label>
  <div class="mute small" style="margin-top:6px">Bản cập nhật được kiểm tra mã sha256 trước khi cài; nếu bản mới không chạy được, app tự quay về bản trước. Kênh: <span class="mono">${esc(u.url)}</span></div>`;
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on('u_check', () => call('upd:check').catch(() => {}));
  on('u_dl', () => call('upd:download').catch(() => {}));
  on('u_restart', () => call('upd:restart').catch(() => {}));
  on('u_full', () => call('upd:openFull').catch(() => {}));
  on('u_tsave', async () => { const t = $('u_token').value; $('u_token').value = ''; if (await call('upd:setToken', { token: t }).catch(() => null)) toast('Đã lưu token (mã hoá trong máy)'); });
  on('u_tdel', () => call('upd:clearToken').catch(() => {}));
  if ($('u_tsrc')) $('u_tsrc').onchange = (e) => call('upd:useAcc', { id: e.target.value === 'own' ? null : e.target.value }).catch(() => {});
  $('u_auto').onchange = async (e) => { await call('upd:setAuto', { on: e.target.checked }); S.settings.autoUpdate = e.target.checked; };
}

// optional token for a private repo: own PAT (masked, never shown back) or the PAT of a github.com Git nick
function tokenBox(u) {
  const t = u.token; const usingAcc = t.source === 'acc';
  const opts = [`<option value="own" ${usingAcc ? '' : 'selected'}>Token riêng ${t.hasOwn ? '(đã lưu ••••••••)' : '(chưa có)'}</option>`]
    .concat(u.accs.map((a) => `<option value="${esc(a.id)}" ${t.acc === a.id ? 'selected' : ''}>Dùng token của nick ${esc(a.label)} (${esc(a.user)})</option>`));
  return `<label>GitHub token để cập nhật <span class="mute small">(fine-grained PAT, chỉ đọc Contents của repo app)</span></label>
  <div class="mute small" style="margin-bottom:6px">Repo công khai thì để trống. Chỉ khi kênh cập nhật báo 404/401 app mới dùng token, gửi riêng tới api.github.com, cất mã hoá trong Keychain/DPAPI.</div>
  ${u.accs.length ? `<select id="u_tsrc" style="margin-bottom:6px">${opts.join('')}</select>` : ''}
  ${usingAcc ? '' : `<div class="row"><input id="u_token" type="password" autocomplete="off" aria-label="GitHub token" placeholder="${t.hasOwn ? 'đã lưu, dán token mới để thay' : 'github_pat_…'}" style="flex:1;width:auto"><button id="u_tsave">Lưu token</button>${t.hasOwn ? '<button class="err" id="u_tdel">Xoá</button>' : ''}</div>`}`;
}

function updDot() { const d = $('updDot'); if (d) d.classList.toggle('hidden', !(S && S.update && ['available', 'ready', 'needFull'].includes(S.update.state))); }

// ------------------------------------------------------------------ git (3.0 bước 3: một nick kéo chung + mỗi hồ sơ một nick đẩy)
function accOf(id) { return (GS && GS.accounts.find((x) => x.id === id)) || null; }
function accLabel(id) { const a = accOf(id); return a ? `${esc(a.label)} <span class="mute">(${esc(a.host)} / ${esc(a.user)})</span>` : '<span style="color:var(--err)">chưa chọn</span>'; }
function nickPill(id, empty) { const a = accOf(id); return a ? `<span class="nick" title="${esc(a.label)} · ${esc(a.host)}">${GI.branch} ${esc(a.user)}</span>` : `<span class="nick none">${esc(empty || 'chưa chọn')}</span>`; }
function accOpts(sel, skip) { return GS.accounts.filter((a) => a.id !== skip).map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.label)} (${esc(a.host)} / ${esc(a.user)})</option>`).join(''); }
function statusBadge(a) {
  if (a.auth === 'pat' && !a.hasToken) return '<span class="badge b-warn">chưa có token</span>';
  if (!a.status) return '<span class="badge">chưa kiểm tra</span>';
  if (!a.status.ok) return '<span class="badge b-err">lỗi</span>';
  let exp = '';
  if (a.status.expires) { const days = Math.round((new Date(a.status.expires) - Date.now()) / 864e5); exp = days <= 7 ? ` <span class="badge b-warn">token còn ${days} ngày</span>` : ` <span class="mute small">hết hạn ${esc(String(a.status.expires).slice(0, 10))}</span>`; }
  return `<span class="badge b-ok">✓ ${esc(a.status.who)}</span>${exp}`;
}
function branchDesc(p) {
  const s = p.srcMode === 'fixed' ? `nhánh ${esc(p.srcBranch)}` : p.srcMode === 'pattern' ? `mới nhất khớp ${esc(p.srcBranch)}` : 'nhánh mới nhất';
  const d = p.dstMode === 'fixed' ? `vào ${esc(p.dstBranch)}` : p.dstMode === 'prefix' ? `vào ${esc(p.dstBranch)}&lt;nhánh&gt;` : 'trùng tên nhánh';
  return `${s} → ${d}`;
}
// owner/repo cho gọn (đường dẫn máy: 2 thư mục cuối)
function shortRepo(u) {
  const s = String(u || '').replace(/\.git$/, '').replace(/^[a-z]+:\/\/(?:[^@/]+@)?[^/]+\//i, '').replace(/^git@[^:]+:/, '');
  return s.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
}
function fmtTime(t) { return t ? new Date(t).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''; }
function gitRunning(pairId) { return GS && GS.task && !GS.task.done && (GS.task.pairId === pairId || GS.task.kind === 'statusAll'); }
function pairPill(x) {
  if (gitRunning(x.id)) return { c: '', t: 'đang chạy…' };
  const s = (x.last && x.last.status) || null; const r = GS.resolved && GS.resolved[x.id];
  if (r && r.error) return { c: 'bad', t: 'lỗi', title: r.error };
  if (!s) return { c: '', t: 'chưa kéo' };
  if (s.state === 'error') return { c: 'bad', t: 'lỗi', title: s.error };
  if (s.state === 'synced') return { c: 'ok', t: 'Đã khớp' };
  if (s.state === 'dstNewer') return { c: 'bad', t: 'Đích mới hơn', title: 'Nhánh đích có commit không phải do app đẩy. Đẩy vẫn được (không ghi đè lịch sử), nhưng file trên nhánh đích sẽ thành code nguồn.' };
  return { c: 'warn', t: s.ahead ? `${s.ahead} commit chưa đẩy` : 'Có thay đổi chưa đẩy' };
}

async function renderGit() {
  GS = await call('git:state');
  if (panel !== 'git') return;
  const pid = cur.profileId; const P = prof(pid);
  const pairs = GS.pairs.filter((x) => x.profileId === pid);
  const push = GS.profilePush[pid] || null;
  const busy = GS.task && !GS.task.done;
  $('pGit').innerHTML = `<div class="head"><h1>Git</h1><span class="sub">Kéo code bằng nick của sếp → đẩy 1 commit sang repo đích bằng nick của hồ sơ, không để lại dấu vết nguồn</span><span class="grow"></span>
    <button id="g_pullAll" ${busy || !pairs.length ? 'disabled' : ''}>⟳ Kéo mới tất cả</button></div>
  ${GS.gitVersion ? '' : '<div class="warnbox" style="margin:0 22px 12px">Máy chưa có <b>Git</b>. Mac: chạy <span class="mono">xcode-select --install</span>. Windows: cài Git for Windows (git-scm.com) rồi mở lại app.</div>'}
  <div class="gitpair" id="g_strip"><span class="mute">Nick kéo:</span>${nickPill(GS.pullAcc)}<span class="arr">→</span><span class="mute">Nick đẩy của hồ sơ <b style="color:var(--ink)">${esc(P ? P.name : '')}</b>:</span>${nickPill(push)}
    <button class="sm" id="g_change" style="margin-left:auto">Đổi</button></div>
  <div class="gcards">${pairs.map((x) => { const pl = pairPill(x); const h = x.history || []; const err = (x.last && x.last.status && x.last.status.state === 'error') ? x.last.status.error : ((GS.resolved[x.id] || {}).error || '');
    return `<div class="gcard" data-pair="${x.id}"><div class="row"><h3>${esc(x.name)}</h3>
      <span class="pill ${pl.c}" style="margin-left:auto" ${pl.title ? `title="${esc(pl.title)}"` : ''}>${esc(pl.t)}</span></div>
      <div class="repos"><span class="mono" title="${esc(x.srcUrl)}">${esc(shortRepo(x.srcUrl))}</span><span class="arr">→</span><span class="mono" title="${esc(x.dstUrl)}">${esc(shortRepo(x.dstUrl))}</span></div>
      <div class="mute small">Nhánh: ${branchDesc(x)}${h[0] ? ` · lần đẩy cuối ${esc(fmtTime(h[0].at))}` : ' · chưa đẩy lần nào'}</div>
      ${err ? `<div class="small gerr">${esc(err.split('\n')[0])}</div>` : ''}
      <div class="row"><button class="pri sm" data-push="${x.id}" ${busy ? 'disabled' : ''} aria-label="Đẩy ${esc(x.name)}">⇪ Đẩy</button><button class="sm" data-hist="${x.id}">Lịch sử${h.length ? ` (${h.length})` : ''}</button><button class="sm" data-pull="${x.id}" ${busy ? 'disabled' : ''}>Kéo</button><span class="grow"></span><button class="sm ghost" data-editpair="${x.id}" title="Sửa dự án Git" aria-label="Sửa dự án Git ${esc(x.name)}">Sửa</button></div></div>`; }).join('')}
    <button class="gcard add" id="g_addPair">${GI.plus} Thêm dự án</button></div>
  <details class="glog" ${busy ? 'open' : ''}><summary>Nhật ký <span class="badge ${GS.task ? (GS.task.done ? (GS.task.ok ? 'b-ok' : 'b-err') : '') : ''}" id="g_state">${GS.task ? (GS.task.done ? (GS.task.ok ? 'xong' : 'lỗi') : 'đang chạy…') : 'chưa chạy'}</span></summary><div id="log"></div><div class="row" style="margin-top:6px"><span class="grow"></span><button class="sm ghost" id="g_clearLog">Xoá nhật ký</button></div></details>`;
  $('g_pullAll').onclick = () => call('git:statusAll', { profileId: pid }).then(() => { toast(`Đang kéo mới ${pairs.length} dự án…`); renderGit(); }).catch(() => {});
  $('g_change').onclick = () => nickDrawer();
  $('g_addPair').onclick = () => pairForm(null);
  $('g_clearLog').onclick = async () => { await call('git:clearLog'); $('log').innerHTML = ''; };
  $('pGit').querySelectorAll('[data-push]').forEach((b) => { b.onclick = () => openPush(b.dataset.push); });
  $('pGit').querySelectorAll('[data-hist]').forEach((b) => { b.onclick = () => showHistory(GS.pairs.find((a) => a.id === b.dataset.hist)); });
  $('pGit').querySelectorAll('[data-pull]').forEach((b) => { b.onclick = () => runGit(b.dataset.pull, 'status'); });
  $('pGit').querySelectorAll('[data-editpair]').forEach((b) => { b.onclick = () => pairForm(GS.pairs.find((a) => a.id === b.dataset.editpair)); });
  const lg = await call('git:log', { all: true });
  lg.lines.forEach(addLine);
}

function addLine(l) {
  const box = $('log'); if (box) { const d = document.createElement('div'); d.className = 'k-' + l.k; d.textContent = `${l.t}  ${l.m}`; box.appendChild(d); box.scrollTop = box.scrollHeight; }
  const dl = $('dr_line'); if (dl && l.k !== 'head') dl.textContent = l.m;   // ngăn Đẩy đang chờ: hiện bước đang chạy
}

async function runGit(pairId, kind) {
  await call('git:run', { pairId, kind });
  if (panel === 'git') renderGit();
}

// ---- ngăn kéo bên phải (Đẩy, Lịch sử, Đổi nick, chi tiết dự án)
let drawerKind = null;   // push | hist | nick | proj
let drawerId = null;
function openDrawer(kind, id, head, body) {
  const again = !$('drawer').classList.contains('hidden') && drawerKind === kind && drawerId === id;   // vẽ lại cùng ngăn (sau khi lưu)
  const was = again && $('drawer').contains(document.activeElement) ? focusKey(document.activeElement) : null;
  if ($('drawer').classList.contains('hidden')) rememberOpener('drawer');
  drawerKind = kind; drawerId = id;
  $('dh').innerHTML = `${head}<button class="tbtn dclose" id="d_close" title="Đóng (Esc)" aria-label="Đóng">✕</button>`;
  $('db').innerHTML = body;
  const t = $('dh').querySelector('b'); $('drawer').setAttribute('aria-label', t ? t.textContent : 'Chi tiết');
  $('drawer').classList.remove('hidden'); $('dscrim').classList.remove('hidden');
  $('d_close').onclick = () => closeDrawer();
  syncPeek();
  const n = was && $('drawer').querySelector(was);
  if (n) n.focus({ preventScroll: true }); else if (!again || !$('drawer').contains(document.activeElement)) focusFirst($('drawer'));
}
function closeDrawer() {
  if ($('drawer').classList.contains('hidden')) return;
  $('drawer').classList.add('hidden'); $('dscrim').classList.add('hidden'); drawerKind = null; drawerId = null;
  syncPeek(); giveFocusBack('drawer');
}
function drawerOpen(kind) { return !$('drawer').classList.contains('hidden') && (!kind || drawerKind === kind); }

// ⇪ Đẩy: kéo nguồn + chuẩn bị 1 commit (git:run prepare) → danh sách file + ô nội dung commit + kiểm dấu vết → Đẩy lên
let pushing = false;
async function openPush(pairId) {
  if (!GS || !GS.pairs.some((x) => x.id === pairId)) GS = await call('git:state');
  const x = GS.pairs.find((p) => p.id === pairId); if (!x) return;
  pushing = false;
  openDrawer('push', pairId, `<div class="dt"><b>Đẩy ${esc(x.name)}</b><span class="mute small mono">${esc(shortRepo(x.dstUrl))}</span></div>`,
    `<div class="mute">Đang kéo code nguồn và chuẩn bị commit…</div><div class="prog ind"><div></div></div><div class="mute small mono" id="dr_line"></div>`);
  try { await call('git:run', { pairId, kind: 'prepare' }); } catch (e) { pushError(e.message); return; }
  if (panel === 'git') renderGit();
}
function pushError(msg) {
  if (!drawerOpen('push')) return;
  const id = drawerId;
  $('db').innerHTML = `<div class="warnbox derr" id="c_err">${esc(msg)}</div><div class="row"><span class="grow"></span><button id="c_retry">Thử lại</button></div>`;
  $('c_retry').onclick = () => openPush(id);
}
function fileRows(pr) {
  const cls = { A: 'a', D: 'd', M: 'm', R: 'm', C: 'a', T: 'm' }; const sign = { a: '+', d: '−', m: '~' };
  const rows = (pr.files || []).map((f) => { const [st, ...rest] = f.split('\t'); const k = cls[st[0]] || 'm'; return `<div class="${k}">${sign[k]} ${esc(rest.join(' → '))}</div>`; });
  return rows.join('') + (pr.fileCount > (pr.files || []).length ? `<div class="mute">… và ${pr.fileCount - pr.files.length} file khác</div>` : '');
}
function fillPush(pr) {
  if (!drawerOpen('push') || drawerId !== pr.pairId) return;
  const x = GS.pairs.find((p) => p.id === pr.pairId) || { dstUrl: pr.dstUrl };
  if (pr.noChange) {
    $('db').innerHTML = `<div class="pill ok big">✓ Repo đích đã giống code nguồn, không có gì để đẩy.</div><div class="mute small">Nhánh đích <b>${esc(pr.dstBranch)}</b> · code lấy từ nhánh ${esc(pr.srcBranch)}</div>`;
    return;
  }
  $('db').innerHTML = `<div class="mute">Sẽ tạo <b>1 commit</b> đứng tên <b>${esc(pr.dstUser)}</b> &lt;${esc(pr.dstEmail)}&gt; trên nhánh <b>${esc(pr.dstBranch)}</b>${pr.newBranch ? ' (nhánh mới)' : ''}. Code lấy từ nhánh ${esc(pr.srcBranch)}.</div>
    <div><div class="row"><b>${pr.fileCount} file thay đổi</b><span class="mute small">${esc(pr.stat || '')}</span></div><div class="diff mono" id="c_files">${fileRows(pr)}</div></div>
    <div class="field"><label for="c_msg">Nội dung commit</label><textarea id="c_msg" rows="3" spellcheck="false">${esc(pr.message)}</textarea></div>
    <div><span class="pill" id="c_trace">Đang kiểm dấu vết…</span></div>
    ${pr.lfs ? '<div class="warnbox">Repo nguồn dùng Git LFS: chỉ chép file con trỏ LFS, file lớn sẽ không có trên repo đích.</div>' : ''}
    <div class="mute small">Không mang lịch sử, nhánh, mã commit, tên hay email nick kéo. Không bao giờ ghi đè (force push).</div>
    <div id="c_prog" class="hidden"><div class="prog ind"><div></div></div><div class="mute small mono" id="dr_line">Đang đẩy…</div></div>
    <div class="warnbox derr hidden" id="c_err"></div>
    <button class="pri wide" id="c_push">⇪ Đẩy lên ${esc(shortRepo(x.dstUrl))}</button>`;
  let traceOk = false; let seq = 0;
  const check = async () => {
    const my = ++seq; const msg = $('c_msg').value.trim(); const pill = $('c_trace');
    if (!msg) { traceOk = false; pill.className = 'pill bad'; pill.textContent = '✕ Nội dung commit không được để trống'; $('c_push').disabled = true; return; }
    const r = await mt.call('git:trace', { pairId: pr.pairId, message: msg }); if (my !== seq || !$('c_trace')) return;
    const hits = (r.ok && r.data.hits) || [];
    traceOk = !hits.length;
    pill.className = 'pill ' + (traceOk ? 'ok' : 'bad');
    pill.textContent = traceOk ? '✓ Không có tên/email/repo nguồn trong nội dung' : '✕ Còn dấu vết nguồn: ' + hits.join(', ');
    $('c_push').disabled = !traceOk || pushing;
  };
  $('c_msg').addEventListener('input', () => { clearTimeout(check.h); check.h = setTimeout(check, 250); });
  check();
  $('c_push').onclick = async () => {
    const message = $('c_msg').value.trim();
    if (!message || !traceOk) return;
    pushing = true; $('c_push').disabled = true; $('c_msg').readOnly = true; $('c_prog').classList.remove('hidden'); $('c_err').classList.add('hidden');
    try { await call('git:push', { pairId: pr.pairId, message }); } catch (e) { pushing = false; pushFailed(e.message); }
  };
}
function pushFailed(msg) {
  pushing = false;
  if (!drawerOpen('push') || !$('c_err')) return;
  $('c_prog').classList.add('hidden'); $('c_msg').readOnly = false;
  const id = drawerId;
  $('c_err').innerHTML = `${esc(msg)}${/từ chối|Chưa chuẩn bị/.test(msg) ? '<div class="row" style="margin-top:6px"><span class="grow"></span><button class="sm" id="c_again">Chuẩn bị lại</button></div>' : ''}`;
  $('c_err').classList.remove('hidden'); $('c_push').disabled = false;
  if ($('c_again')) $('c_again').onclick = () => openPush(id);
}
// kéo / đẩy xong (main gửi git:done)
function gitDone(d) {
  if (d.kind === 'prepare' && drawerOpen('push') && drawerId === d.pairId) { if (d.ok && d.prepared) fillPush(d.prepared); else pushError(d.error || 'Chuẩn bị đẩy bị lỗi, xem Nhật ký.'); return; }
  if (d.kind === 'push') {
    const x = GS && GS.pairs.find((p) => p.id === d.pairId);
    if (d.ok) { pushing = false; if (drawerOpen('push') && drawerId === d.pairId) { drawerKind = null; closeDrawer(); } toast(`Đã đẩy ${x ? x.name : ''} lên ${x ? shortRepo(x.dstUrl) : 'repo đích'} ✓`); }
    else if (drawerOpen('push') && drawerId === d.pairId) pushFailed(d.error || 'Đẩy bị lỗi, xem Nhật ký.');
    else toast(d.error || 'Đẩy bị lỗi', true);
    return;
  }
  if (d.kind === 'status' || d.kind === 'statusAll') toast(d.ok ? 'Đã kéo mới ✓' : (d.error || 'Kéo bị lỗi').split('\n')[0], !d.ok);
  else if (!d.ok) toast((d.error || 'Việc Git bị lỗi, xem Nhật ký').split('\n')[0], true);
}

function showHistory(p) {
  if (!p) return;
  const h = p.history || [];
  openDrawer('hist', p.id, `<div class="dt"><b>Lịch sử đẩy · ${esc(p.name)}</b><span class="mute small mono">${esc(shortRepo(p.dstUrl))}</span></div>`,
    h.length ? h.map((x, i) => `<div class="hrow"><div class="row"><b>${esc(fmtTime(x.at))}</b><span class="badge">${esc(x.branch)}</span><span class="mono small mute">${esc((x.commit || '').slice(0, 10))}</span><span class="grow"></span><button class="sm" data-hcopy="${i}">Copy</button></div><div class="hmsg">${esc(x.message)}</div><div class="small mute">${x.files || 0} file thay đổi</div></div>`).join('')
      : '<div class="mute">Chưa đẩy lần nào (lịch sử có từ bản 2.8).</div>');
  $('db').querySelectorAll('[data-hcopy]').forEach((b) => { b.onclick = () => { navigator.clipboard.writeText(h[+b.dataset.hcopy].message); toast('Đã copy nội dung commit'); }; });
}

// "Đổi" trên dải nick: nick kéo chung (mọi hồ sơ) + nick đẩy của hồ sơ đang chọn
function nickDrawer() {
  const pid = cur.profileId; const P = prof(pid); const push = GS.profilePush[pid] || '';
  openDrawer('nick', pid, `<div class="dt"><b>Nick Git</b><span class="mute small">Hồ sơ ${esc(P ? P.name : '')}</span></div>`,
    `<div class="field"><label for="n_pull">Nick kéo (dùng chung cho mọi hồ sơ)</label><select id="n_pull"><option value="">— chọn —</option>${accOpts(GS.pullAcc)}</select><span class="hint">Nick của sếp, chỉ dùng để kéo code từ repo nguồn. Đổi ở đây là đổi cho mọi hồ sơ.</span></div>
    <div class="field"><label for="n_push">Nick đẩy của hồ sơ ${esc(P ? P.name : '')}</label><select id="n_push"><option value="">— chọn —</option>${accOpts(push)}</select><span class="hint">Đứng tên commit đẩy lên repo đích của mọi dự án Git trong hồ sơ này.</span></div>
    ${GS.accounts.length < 2 ? '<div class="warnbox small">Cần ít nhất 2 nick: 1 nick kéo + 1 nick đẩy.</div>' : ''}
    ${errBox('n_err')}
    <div class="row"><button class="sm" id="n_add">${GI.plus} Thêm nick</button><button class="sm ghost" id="n_manage">Quản lý nick ở Cài đặt › Git</button><span class="grow"></span><button class="pri" id="n_save">Lưu</button></div>`);
  $('n_add').onclick = () => accountForm(null);
  $('n_manage').onclick = () => { closeDrawer(); panel = 'settings'; setTab = 'git'; editId = null; render(); };
  $('n_save').onclick = async () => {
    const pull = $('n_pull').value; const pu = $('n_push').value;
    if (pull && pull === pu) { formErr('n_err', 'Nick kéo và nick đẩy phải khác nhau.'); return; }
    try {
      if (pu !== push && push && pull === push) await callIn('n_err', 'git:setPush', { profileId: pid, accId: null });   // đổi chéo: nhả nick đẩy cũ để nó thành nick kéo
      if (pull !== (GS.pullAcc || '')) await callIn('n_err', 'git:setPull', { accId: pull || null });
      if (pu !== push) await callIn('n_err', 'git:setPush', { profileId: pid, accId: pu || null });
    } catch (_) { return; }
    closeDrawer(); toast('Đã lưu nick Git'); renderGit();
  };
}

function accountForm(a) {
  a = a || { auth: 'pat', profileId: cur.profileId };
  openModal(`<h3>${a.id ? 'Sửa nick Git' : 'Thêm nick Git'}</h3>
  <label for="a_label">Tên gợi nhớ</label><input id="a_label" value="${esc(a.label || '')}" placeholder="Github cá nhân / Gitlab công ty">
  <div class="row"><div class="grow"><label for="a_host">Máy chủ</label><input id="a_host" value="${esc(a.host || 'github.com')}" placeholder="github.com / gitlab.com / gitlab.congty.vn"></div>
  <div class="grow"><label for="a_user">Username</label><input id="a_user" value="${esc(a.user || '')}"></div></div>
  <label for="a_email">Email (đứng tên commit khi nick này là nick ĐẨY)</label><input id="a_email" value="${esc(a.email || '')}">
  <label>Cách đăng nhập</label>${seg('a_auth', [['pat', 'Token (PAT)'], ['ssh', 'SSH key']], a.auth, 'Cách đăng nhập')}
  <div id="a_patBox"><label for="a_token">Personal Access Token ${a.hasToken ? '<span class="badge b-ok">đã lưu, để trống = giữ</span>' : ''}</label><input id="a_token" type="password" placeholder="ghp_… / glpat-…">
    <div class="mute small">Quyền tối thiểu: GitHub fine-grained → Contents (Read cho nick kéo, Read and write cho nick đẩy), chỉ chọn repo cần. GitLab → read_repository (+ write_repository cho nick đẩy) + read_user. Token cất trong kho bảo mật của máy (Keychain / DPAPI), không ghi ra file.</div></div>
  <div id="a_sshBox"><label>SSH key</label><div class="row"><span class="mono grow" id="a_keyPath">${esc(a.keyPath || 'Tự tạo key riêng cho nick này (khuyên dùng)')}</span><button class="sm" id="a_pick">Chọn key có sẵn…</button></div>
    <div class="mute small">Lưu xong, app hiện public key để dán lên trang SSH keys của nick. Key chỉ dùng cho nick này, không đụng ~/.ssh/config.</div></div>
  ${errBox('m_err')}
  <div class="row" style="margin-top:16px">${a.id ? '<button class="err" id="a_del">Xoá nick</button>' : ''}<span class="grow"></span><button id="a_cancel">Huỷ</button><button class="pri" id="a_save">Lưu</button></div>`);
  let keyPath = a.keyPath || '';
  const swa = () => { const ssh = segVal('a_auth') === 'ssh'; $('a_patBox').classList.toggle('hidden', ssh); $('a_sshBox').classList.toggle('hidden', !ssh); };
  $('a_auth').addEventListener('change', swa); swa();
  $('a_pick').onclick = async () => { const k = await call('git:chooseKey'); if (k) { keyPath = k; $('a_keyPath').textContent = k; } };
  $('a_cancel').onclick = closeModal;
  const after = async () => { GS = await call('git:state'); if (panel === 'git') await renderGit(); if (panel === 'settings') renderSettings(); if (drawerOpen('nick')) nickDrawer(); };
  $('a_save').onclick = async () => {
    const r = await callIn('m_err', 'git:saveAccount', { id: a.id, profileId: a.profileId || cur.profileId, label: $('a_label').value, host: $('a_host').value, user: $('a_user').value, email: $('a_email').value, auth: segVal('a_auth'), token: $('a_token').value, keyPath });
    closeModal(); toast('Đã lưu nick'); await after();
    if (r.pub) {
      openModal(`<h3>Dán public key này lên nick</h3><div class="mute small">GitHub: Settings → SSH and GPG keys → New SSH key. GitLab: Preferences → SSH Keys.</div><div class="pub mono">${esc(r.pub)}</div><div class="row" style="margin-top:12px"><span class="grow"></span><button id="k_copy">Copy</button><button class="pri" id="k_ok">Xong, kiểm tra nick</button></div>`);
      $('k_copy').onclick = () => { navigator.clipboard.writeText(r.pub); toast('Đã copy'); };
      $('k_ok').onclick = async () => { closeModal(); const v = await call('git:verify', { id: r.id }); toast(v.ok ? `Đúng nick: ${v.who}` : v.msg, !v.ok); after(); };
    }
  };
  if (a.id) $('a_del').onclick = async () => { if (!confirm(`Xoá nick "${a.label}"?`)) return; await callIn('m_err', 'git:deleteAccount', { id: a.id }); closeModal(); after(); };
}

function pairForm(p) {
  p = p || { srcMode: 'newest', dstMode: 'same', message: 'Cập nhật {branch} {date}', color: COLORS[5], profileId: cur.profileId };
  const pid = p.profileId || cur.profileId;
  openModal(`<h3>${p.id ? 'Sửa dự án Git' : 'Dự án Git mới'}</h3>
  <div class="mute small">Kéo bằng nick chung <b>${accLabel(GS.pullAcc)}</b> ➜ đẩy bằng nick của hồ sơ <b>${accLabel(GS.profilePush[pid])}</b></div>
  <label for="p_name">Tên dự án</label><input id="p_name" value="${esc(p.name || '')}" placeholder="Screw Bubble → repo công ty">
  <label>Màu</label>${colorPicker('p_color', p.color, 'Màu dự án')}
  <div class="card" style="margin-top:12px"><h2>Nguồn (kéo về)</h2>
    <label for="p_srcUrl">Repo nguồn</label><input id="p_srcUrl" value="${esc(p.srcUrl || '')}" placeholder="https://github.com/ten/repo hoặc git@github.com:ten/repo.git">
    <label>Lấy nhánh nào</label>${seg('p_srcMode', [['newest', 'Mới nhất (tự động)'], ['fixed', 'Cố định'], ['pattern', 'Mới nhất theo mẫu']], p.srcMode, 'Lấy nhánh nào')}
    <input id="p_srcBranch" aria-label="Tên nhánh nguồn hoặc mẫu" value="${esc(p.srcBranch || '')}" placeholder="main  hoặc  release/*" style="margin-top:6px"></div>
  <div class="card"><h2>Đích (đẩy lên)</h2>
    <label for="p_dstUrl">Repo đích (khác repo nguồn)</label><input id="p_dstUrl" value="${esc(p.dstUrl || '')}" placeholder="https://gitlab.congty.vn/team/repo">
    <label>Đẩy vào nhánh</label>${seg('p_dstMode', [['same', 'Trùng tên nhánh nguồn'], ['fixed', 'Nhánh cố định'], ['prefix', 'Thêm tiền tố']], p.dstMode, 'Đẩy vào nhánh')}
    <input id="p_dstBranch" aria-label="Nhánh đích hoặc tiền tố" value="${esc(p.dstBranch || '')}" placeholder="main  hoặc tiền tố  sync/" style="margin-top:6px">
    <label for="p_msg">Mẫu nội dung commit</label><input id="p_msg" value="${esc(p.message || '')}"><div class="mute small">Điền sẵn khi đẩy (vẫn sửa được trong ngăn Đẩy). Biến: {branch} = nhánh đích, {date} = ngày đẩy. Không có biến nào lấy thông tin nguồn.</div></div>
  ${errBox('m_err')}
  <div class="row" style="margin-top:12px">${p.id ? '<button class="err" id="p_del">Xoá dự án</button>' : ''}<span class="grow"></span><button id="p_cancel">Huỷ</button><button class="pri" id="p_save">Lưu</button></div>`);
  const upd = () => { $('p_srcBranch').classList.toggle('hidden', segVal('p_srcMode') === 'newest'); $('p_dstBranch').classList.toggle('hidden', segVal('p_dstMode') === 'same'); };
  $('p_srcMode').addEventListener('change', upd); $('p_dstMode').addEventListener('change', upd); upd();
  $('p_cancel').onclick = closeModal;
  $('p_save').onclick = async () => {
    await callIn('m_err', 'git:savePair', { id: p.id, profileId: pid, name: $('p_name').value, color: pickedColor('p_color'), srcUrl: $('p_srcUrl').value, srcMode: segVal('p_srcMode'), srcBranch: $('p_srcBranch').value, dstUrl: $('p_dstUrl').value, dstMode: segVal('p_dstMode'), dstBranch: $('p_dstBranch').value, message: $('p_msg').value });
    closeModal(); toast('Đã lưu dự án Git'); renderGit();
  };
  if (p.id) $('p_del').onclick = async () => { if (!confirm(`Xoá dự án "${p.name}"?`)) return; await callIn('m_err', 'git:deletePair', { id: p.id }); closeModal(); renderGit(); };
}
// tên cũ (2.8): bảng xác nhận → nay là ngăn Đẩy
function showConfirm(pr) { if (pr) { if (!drawerOpen('push') || drawerId !== pr.pairId) openDrawer('push', pr.pairId, `<div class="dt"><b>Đẩy</b></div>`, ''); fillPush(pr); } }

// ------------------------------------------------------------------ translation popup
function showTranslate(t) {
  const lang = { en: 'tiếng Anh', vi: 'tiếng Việt' };
  const body = t.state === 'loading' ? '<div class="mute">Đang dịch…</div>'
    : t.state === 'error' ? `<div class="warnbox">${esc(t.error)}</div>`
      : `<div class="trOut" id="tr_out">${esc(t.text)}</div>`;
  openModal(`<h3>Dịch sang ${lang[t.to] || t.to}</h3>
  <div class="mute small" style="margin-bottom:6px">Đoạn gốc${t.from && t.from !== 'auto' ? ` (${esc(t.from)})` : ''}:</div><div class="trSrc">${esc(t.source)}</div>
  <div class="mute small" style="margin:10px 0 6px">Bản dịch (Google Dịch):</div>${body}
  <div class="row" style="margin-top:14px"><button class="sm" id="tr_swap">${t.to === 'en' ? '⇄ Dịch sang tiếng Việt' : '⇄ Dịch sang tiếng Anh'}</button><span class="grow"></span>
  ${t.state === 'error' ? '<button id="tr_web">Mở Google Dịch</button>' : ''}<button id="tr_close">Đóng</button>${t.state === 'done' ? `<button id="tr_copy">Copy</button>${t.editable ? '<button class="pri" id="tr_rep">Thay bằng bản dịch</button>' : ''}` : ''}</div>`);
  $('tr_close').onclick = closeModal;
  $('tr_swap').onclick = () => call('tr:again', { to: t.to === 'en' ? 'vi' : 'en' });
  if (t.state === 'error') $('tr_web').onclick = async () => { await closeModal(); call('tr:open', {}); };
  if (t.state === 'done') {
    $('tr_copy').onclick = () => { navigator.clipboard.writeText(t.text); toast('Đã copy bản dịch'); };
    if (t.editable) $('tr_rep').onclick = async () => { await closeModal(); await call('tr:replace', { text: t.text }); toast('Đã thay vào ô soạn'); };
  }
}

// ------------------------------------------------------------------ Dự án: bảng kanban (3.0 bước 3)
// Cột ↔ trạng thái đã lưu: Chưa làm = todo (+ paused cũ, hiện nhãn "Tạm dừng"), Đang làm = doing, Chờ duyệt = waiting (2.x gọi là "Chờ"), Xong = done.
// Không đổi giá trị cũ nào trong dữ liệu; kéo thẻ sang cột nào thì ghi trạng thái chính của cột đó.
const PJ_STATUS = { todo: 'Chưa làm', doing: 'Đang làm', waiting: 'Chờ duyệt', done: 'Xong', paused: 'Tạm dừng' };
const PJ_COLS = [['todo', 'Chưa làm', ['todo', 'paused']], ['doing', 'Đang làm', ['doing']], ['waiting', 'Chờ duyệt', ['waiting']], ['done', 'Xong', ['done']]];
function pjCol(status) { const c = PJ_COLS.find((x) => x[2].includes(status)); return c ? c[0] : 'doing'; }
function pjColName(status) { return (PJ_COLS.find((x) => x[0] === pjCol(status)) || [])[1] || ''; }
// số ngày từ hôm nay (giờ máy) tới hạn chót: 0 = hôm nay, âm = đã trễ
function dueDays(due) {
  const [y, m, d] = due.split('-').map(Number); const n = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
}
function dueState(due) {
  if (!due) return '';
  const days = dueDays(due);
  return days < 0 ? 'late' : days <= 3 ? 'soon' : '';
}
function dueText(due, done) {
  if (!due) return '';
  const days = dueDays(due);
  const [y, m, d] = due.split('-'); const s = `${d}/${m}/${y}`;
  if (done) return s;
  return days < 0 ? `${s} · trễ` : days === 0 ? `${s} · hôm nay` : days <= 3 ? `${s} · còn ${days} ngày` : s;
}
function duePill(x) {
  if (!x.due) return '';
  const ds = x.status !== 'done' ? dueState(x.due) : '';
  return `<span class="pill ${ds === 'late' ? 'bad' : ds === 'soon' ? 'warn' : x.status === 'done' ? 'ok' : ''}" title="Hạn chót">${GI.clock} ${esc(dueText(x.due, x.status === 'done'))}</span>`;
}
function miniAva(p) { return `<span title="${esc(p.name)}" style="background:${p.logo ? 'var(--panel)' : esc(p.color)}">${p.logo ? `<img class="logo" src="${esc(p.logo)}" alt="">` : esc(initials(p.name))}</span>`; }
function pjById(id) { return (S.projects || []).find((x) => x.id === id); }
let pjDrag = null;
function renderProjects() {
  const all = (S.projects || []).slice().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (b.updatedAt || 0) - (a.updatedAt || 0));
  const card = (x) => {
    const tasks = x.tasks || []; const done = tasks.filter((t) => t.done).length; const profs = (x.profileIds || []).map(prof).filter(Boolean);
    return `<div class="kc" draggable="true" data-id="${x.id}" tabindex="0" role="button" aria-label="${esc(x.name)}">
      <b>${esc(x.name)}</b>
      <div class="row">${duePill(x)}${x.status === 'paused' ? '<span class="pill">Tạm dừng</span>' : ''}${x.owner ? `<span class="mute small">${esc(x.owner)}</span>` : ''}<span class="kava pjAvas">${profs.map(miniAva).join('')}</span></div>
      <div class="pbar" title="${x.progress || 0}%"><i style="width:${x.progress || 0}%"></i></div>
      ${tasks.length ? `<div class="mute small">${done}/${tasks.length} việc · ${x.progress || 0}%</div>` : ''}
    </div>`;
  };
  $('pProj').innerHTML = `<div class="head"><h1>Dự án</h1><span class="sub">Kéo thẻ để đổi trạng thái · bấm thẻ để xem chi tiết</span><span class="grow"></span>
    <span class="mute small" id="pj_last">${S.projSync && S.projSync.lastSync ? 'Đồng bộ lúc ' + new Date(S.projSync.lastSync).toLocaleString('vi-VN') : S.projSync && S.projSync.url ? 'Chưa đồng bộ lần nào' : 'Chỉ lưu trên máy này'}</span>
    <button id="pj_sync" title="Kéo bản mới từ repo, gộp với máy này rồi đẩy lên">⟳ Đồng bộ</button><button class="ghost" id="pj_scfg" title="Cài đặt đồng bộ (repo + nick Git)" aria-label="Cài đặt đồng bộ">⚙</button>
    <button class="pri" id="pj_new">${GI.plus} Dự án</button></div>
    <div class="kan">${PJ_COLS.map(([k, n]) => { const xs = all.filter((x) => pjCol(x.status) === k); return `<div class="kcol" data-col="${k}"><h4>${n}<span>${xs.length}</span></h4>${xs.map(card).join('') || '<div class="kempty">Kéo thẻ vào đây</div>'}</div>`; }).join('')}</div>`;
  $('pj_new').onclick = () => projectForm(null);
  $('pj_scfg').onclick = () => syncForm();
  $('pj_sync').onclick = async () => {
    if (!S.projSync || !S.projSync.url) return syncForm();
    const b = $('pj_sync'); b.disabled = true; b.textContent = '⟳ Đang đồng bộ…';
    try { const r = await call('proj:sync'); toast(`Đã đồng bộ ${r.count} dự án${r.pushed ? ' (đã đẩy lên)' : ''} ✓`); await refresh(); }
    catch (_) { /* call() đã báo lỗi */ } finally { if ($('pj_sync')) { $('pj_sync').disabled = false; $('pj_sync').textContent = '⟳ Đồng bộ'; } }
  };
  $('pProj').querySelectorAll('.kc').forEach((c) => {
    c.ondragstart = (e) => { pjDrag = c.dataset.id; try { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; } catch (_) { /* thẻ giả lập */ } c.classList.add('dragging'); };
    c.ondragend = () => { c.classList.remove('dragging'); setTimeout(() => { pjDrag = null; }, 0); };
    c.onclick = () => openProjDrawer(c.dataset.id);
    c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProjDrawer(c.dataset.id); } };
  });
  $('pProj').querySelectorAll('.kcol').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('drop'); };
    col.ondragleave = (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); };
    col.ondrop = (e) => {
      e.preventDefault(); col.classList.remove('drop');
      let id = ''; try { id = e.dataTransfer.getData('text/plain'); } catch (_) { /* */ }
      moveProject(id || pjDrag, col.dataset.col);
    };
  });
}
async function moveProject(id, colKey) {
  const x = pjById(id); if (!x || pjCol(x.status) === colKey) return;
  const r = await call('proj:patch', { id, status: colKey });
  Object.assign(x, r); renderProjects(); renderRail();
  toast(`"${x.name}" → ${pjColName(colKey)}`);
  if (drawerOpen('proj') && drawerId === id) openProjDrawer(id);
}

// bấm thẻ → ngăn chi tiết bên phải: trạng thái, hạn chót, việc cần làm (tick lưu ngay), ghi chú, link, mở nhanh
function openProjDrawer(id) {
  const x = pjById(id); if (!x) return;
  const linked = (x.profileIds || []).map(prof).filter(Boolean);
  const tasks = x.tasks || [];
  openDrawer('proj', id, `<div class="dt"><b>${esc(x.name)}</b><span class="mute small">${x.owner ? 'Phụ trách: ' + esc(x.owner) : 'Chưa có người phụ trách'}</span></div><span class="pill" id="pd_col">${esc(pjColName(x.status))}</span>`,
    `<div class="row">${duePill(x) || '<span class="pill">Chưa đặt hạn</span>'}<span class="pill">${x.progress || 0}%</span>${linked.length ? `<span class="pjAvas">${linked.map(miniAva).join('')}</span>` : ''}</div>
    <div class="pbar"><i style="width:${x.progress || 0}%"></i></div>
    <div class="field"><label>Trạng thái</label>${seg('pd_status', PJ_COLS.map(([k, n]) => [k, n]), pjCol(x.status), 'Trạng thái')}</div>
    <div class="field"><label for="pd_due">Hạn chót</label><input type="date" id="pd_due" value="${esc(x.due || '')}" style="max-width:200px"></div>
    <div><b>Việc cần làm</b> <span class="mute small">${tasks.filter((t) => t.done).length}/${tasks.length}</span>
      <div class="tlist" id="pd_tasks">${tasks.map((t) => `<label class="titem ${t.done ? 'done' : ''}"><input type="checkbox" data-t="${esc(t.id)}" ${t.done ? 'checked' : ''}><span class="t">${esc(t.text)}</span></label>`).join('') || '<div class="mute small">Chưa có việc.</div>'}</div>
      <input id="pd_newt" aria-label="Việc mới" placeholder="Thêm việc rồi Enter" style="margin-top:6px"></div>
    <div class="field"><label for="pd_note">Ghi chú</label><textarea id="pd_note" rows="4" placeholder="Ghi chú dự án…">${esc(x.note || '')}</textarea></div>
    ${x.link ? `<div><b>Liên kết</b><div class="row" style="margin-top:6px"><button class="sm" id="pd_link" title="${esc(x.link)}">↗ ${esc(x.link.replace(/^https?:\/\//, '').slice(0, 48))}</button></div></div>` : ''}
    ${linked.length ? `<div><b>Mở nhanh</b><div class="plinks">${linked.map((p) => ['slack', 'trello', 'git'].map((k) => `<button class="sm" data-go="${p.id}|${k}">${icon(k, 'xs')} ${SVC[k].n} · ${esc(p.name.length > 16 ? p.name.slice(0, 15) + '…' : p.name)}</button>`).join('')).join('')}</div></div>` : ''}
    <div class="row" style="margin-top:4px"><span class="grow"></span><button id="pd_edit">Sửa đầy đủ…</button></div>`);
  const patch = async (a) => { const r = await call('proj:patch', { id, ...a }); Object.assign(x, r); if (panel === 'projects') renderProjects(); renderRail(); return r; };
  $('pd_status').addEventListener('change', async () => { const k = segVal('pd_status'); if (pjCol(x.status) === k) return; await patch({ status: k }); toast(`"${x.name}" → ${pjColName(k)}`); openProjDrawer(id); });
  $('pd_due').onchange = async () => { await patch({ due: $('pd_due').value }); openProjDrawer(id); };
  $('pd_tasks').addEventListener('change', async (e) => { const t = e.target.dataset.t; if (!t) return; await patch({ task: { id: t, done: e.target.checked } }); e.target.closest('.titem').classList.toggle('done', e.target.checked); });
  $('pd_newt').onkeydown = async (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const v = $('pd_newt').value.trim(); if (!v) return; await patch({ addTask: v }); openProjDrawer(id); setTimeout(() => $('pd_newt') && $('pd_newt').focus(), 30); };
  let noteT = null; const saveNote = () => { clearTimeout(noteT); if (($('pd_note') || {}).value !== undefined && $('pd_note').value !== (x.note || '')) patch({ note: $('pd_note').value }).catch(() => {}); };
  $('pd_note').addEventListener('input', () => { clearTimeout(noteT); noteT = setTimeout(saveNote, 800); });
  $('pd_note').addEventListener('blur', saveNote);
  if ($('pd_link')) $('pd_link').onclick = () => mt.call('app:openExternal', { url: x.link });
  $('db').querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { const [pid, k] = b.dataset.go.split('|'); closeDrawer(); cur.profileId = pid; selectTab(k); }; });
  $('pd_edit').onclick = () => { saveNote(); projectForm(x); };
}

async function syncForm() {
  GS = await call('git:state');
  const c = S.projSync || {};
  const accs = GS.accounts.map((a) => `<option value="${a.id}" ${a.id === c.accId ? 'selected' : ''}>${esc(a.label)} (${esc(a.host)} / ${esc(a.user)})</option>`).join('');
  openModal(`<h3>Đồng bộ dự án giữa các máy</h3>
  <div class="mute small">Dự án được lưu thành file <b>projects.json</b> trong một repo Git riêng (nên để <b>private</b>). Máy nào cùng trỏ vào repo này, bấm Đồng bộ là thấy giống nhau. Hai máy sửa cùng một dự án thì bản sửa sau cùng được giữ. Đã cài thì mỗi lần sửa dự án (kéo thẻ, tick việc…) app tự đồng bộ.</div>
  <label for="s_acc">Nick Git dùng để đọc / ghi repo</label><select id="s_acc"><option value="">— chọn —</option>${accs}</select>
  ${GS.accounts.length ? '' : '<div class="warnbox small">Chưa có nick Git nào. Vào Cài đặt › Git để thêm nick (token hoặc SSH key) trước.</div>'}
  <label for="s_url">Repo (tạo sẵn một repo trống, private)</label><input id="s_url" value="${esc(c.url || '')}" placeholder="https://github.com/ten/tom-projects">
  <label for="s_branch">Nhánh</label><input id="s_branch" value="${esc(c.branch || 'main')}">
  ${errBox('m_err')}
  <div class="row" style="margin-top:16px"><span class="grow"></span><button id="s_cancel">Huỷ</button><button class="pri" id="s_save">Lưu & đồng bộ ngay</button></div>`);
  $('s_cancel').onclick = closeModal;
  $('s_save').onclick = async () => {
    await callIn('m_err', 'proj:syncCfg', { accId: $('s_acc').value, url: $('s_url').value, branch: $('s_branch').value });
    closeModal(); await refresh();
    try { const r = await call('proj:sync'); toast(`Đã đồng bộ ${r.count} dự án ✓`); await refresh(); } catch (_) { /* đã báo */ }
  };
}
function projectForm(x) {
  x = x || { status: 'todo', progress: 0, profileIds: cur.profileId ? [cur.profileId] : [], tasks: [] };
  let tasks = (x.tasks || []).map((t) => ({ ...t }));
  const tHtml = () => tasks.map((t, i) => `<div class="titem ${t.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''} aria-label="${esc(t.text)}"><span class="t">${esc(t.text)}</span><button class="sm ghost" data-del="${i}" title="Xoá việc" aria-label="Xoá việc ${esc(t.text)}">✕</button></div>`).join('');
  const statusOpts = Object.entries(PJ_STATUS).filter(([k]) => k !== 'paused' || x.status === 'paused');
  openModal(`<h3>${x.id ? 'Sửa dự án' : 'Dự án mới'}</h3>
  <label for="j_name">Tên dự án</label><input id="j_name" value="${esc(x.name || '')}" placeholder="Ride a Pet · bản 1.2">
  <label>Trạng thái</label>${seg('j_status', statusOpts, x.status, 'Trạng thái')}
  <div class="row" style="gap:10px"><div class="grow"><label for="j_due">Hạn chót</label><input type="date" id="j_due" value="${esc(x.due || '')}"></div>
  <div class="grow"><label for="j_owner">Người phụ trách</label><input id="j_owner" value="${esc(x.owner || '')}" placeholder="Tên"></div></div>
  <label for="j_prog">Tiến độ: <b id="j_pv">${x.progress || 0}%</b></label><input type="range" id="j_prog" min="0" max="100" step="5" value="${x.progress || 0}">
  <label>Gắn với hồ sơ</label><div class="pchk">${S.profiles.map((p) => `<label><input type="checkbox" class="j_prof" value="${p.id}" ${(x.profileIds || []).includes(p.id) ? 'checked' : ''}>${esc(p.name)}</label>`).join('') || '<span class="mute small">Chưa có hồ sơ nào.</span>'}</div>
  <label for="j_link">Link tài liệu (tuỳ chọn)</label><input id="j_link" value="${esc(x.link || '')}" placeholder="https://… (GDD, sheet, board)">
  <label>Việc cần làm</label><div class="tlist" id="j_tasks">${tHtml()}</div>
  <div class="row" style="margin-top:6px"><input id="j_newt" aria-label="Việc mới" placeholder="Thêm việc rồi Enter" style="flex:1;width:auto"><button id="j_addt">Thêm</button></div>
  <label for="j_note">Ghi chú</label><textarea id="j_note" rows="3">${esc(x.note || '')}</textarea>
  ${errBox('m_err')}
  <div class="row" style="margin-top:16px">${x.id ? '<button class="err" id="j_del">Xoá dự án</button>' : ''}<span class="grow"></span><button id="j_cancel">Huỷ</button><button class="pri" id="j_save">Lưu</button></div>`);
  const redrawTasks = () => { $('j_tasks').innerHTML = tHtml(); };
  $('j_tasks').addEventListener('change', (e) => { const i = e.target.dataset.i; if (i != null) { tasks[i].done = e.target.checked; redrawTasks(); } });
  $('j_tasks').addEventListener('click', (e) => { const i = e.target.dataset.del; if (i != null) { tasks.splice(+i, 1); redrawTasks(); } });
  const addT = () => { const v = $('j_newt').value.trim(); if (!v) return; tasks.push({ text: v, done: false }); $('j_newt').value = ''; redrawTasks(); $('j_newt').focus(); };
  $('j_addt').onclick = addT; $('j_newt').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addT(); } };
  $('j_prog').oninput = () => { $('j_pv').textContent = $('j_prog').value + '%'; };
  $('j_cancel').onclick = closeModal;
  $('j_save').onclick = async () => {
    const st = segVal('j_status');
    const r = await callIn('m_err', 'proj:save', { id: x.id, name: $('j_name').value, status: st, due: $('j_due').value, owner: $('j_owner').value, progress: st === 'done' ? 100 : +$('j_prog').value,
      profileIds: [...document.querySelectorAll('.j_prof:checked')].map((c) => c.value), link: $('j_link').value, note: $('j_note').value, tasks });
    closeModal(); await refresh(); toast('Đã lưu dự án');
    if (drawerOpen('proj') && drawerId === r.id) openProjDrawer(r.id);
  };
  if (x.id) $('j_del').onclick = async () => { if (!confirm(`Xoá dự án "${x.name}"?`)) return; await callIn('m_err', 'proj:delete', { id: x.id }); closeModal(); if (drawerOpen('proj') && drawerId === x.id) closeDrawer(); await refresh(); };
}

// ------------------------------------------------------------------ hộp lệnh Ctrl/Cmd+K
// tìm không dấu: "cong ty" khớp "Công ty", "dd" khớp "đ"; mỗi từ gõ phải khớp (chuỗi con, hoặc các chữ theo thứ tự)
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
function fuzzyScore(label, q) {
  const L = norm(label); const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let score = 0;
  for (const w of words) {
    const i = L.indexOf(w);
    if (i >= 0) { score += 10 + (i === 0 || /[\s·›]/.test(L[i - 1]) ? 6 : 0) - Math.min(i, 40) / 40; continue; }
    let j = 0; for (const ch of L) if (ch === w[j]) j++;
    if (j < w.length) return 0;
    score += 2;
  }
  return score;
}
let pal = []; let palSel = 0;
function palItems() {
  const items = [];
  const p0 = prof(cur.profileId);
  S.profiles.forEach((p) => PROFILE_SVCS.filter((k) => hasSvc(p, k)).forEach((k) => items.push({ l: `${SVC[k].n} · ${p.name}`, k: 'Mở', ic: k, a: () => go(k, p.id) })));
  S.profiles.forEach((p, i) => items.push({ l: `Hồ sơ · ${p.name}`, k: i < 9 ? `${MOD} ${i + 1}` : 'Đổi', ic: null, p, a: () => selectProfile(p.id) }));
  if (p0) items.push({ l: `Tab mới · Trình duyệt · ${p0.name}`, k: `${MOD} T`, ic: 'browser', a: () => { go('browser', p0.id); newTab(); } });
  (S.projects || []).forEach((x) => items.push({ l: 'Dự án · ' + x.name, k: pjColName(x.status), ic: 'projects', a: () => { go('projects'); openProjDrawer(x.id); } }));
  ((GS && GS.pairs) || []).forEach((x) => { const p = prof(x.profileId); if (p) items.push({ l: `Đẩy Git · ${x.name}`, k: p.name, ic: 'git', a: () => { cur.profileId = p.id; selectTab('git'); openPush(x.id); } }); });
  items.push({ l: 'Hộp thư chung', k: 'Đi tới', ic: 'inbox', a: () => go('inbox') });
  items.push({ l: 'Dự án', k: 'Đi tới', ic: 'projects', a: () => go('projects') });
  SET_TABS.forEach(([t, n]) => items.push({ l: `Cài đặt › ${n}`, k: 'Đi tới', ic: 'settings', a: () => { panel = 'settings'; setTab = t; editId = null; render(); } }));
  items.push({ l: 'Thêm hồ sơ', k: 'Lệnh', ic: 'settings', a: () => profileForm(null) });
  if (S.vault && S.vault.on) {
    items.push({ l: 'Khoá app', k: `${MOD} ⇧ L`, ic: 'lock', a: () => call('lock:now').catch(() => {}) });
    items.push({ l: 'Sao lưu két sắt ngay', k: 'Lệnh', ic: 'settings', a: () => { panel = 'settings'; setTab = 'vault'; editId = null; render(); vaultBackupNow(); } });
  }
  items.push({ l: 'Đổi giao diện sáng / tối', k: 'Lệnh', ic: 'theme', a: () => toggleTheme() });
  items.push({ l: 'Kiểm tra cập nhật', k: 'Lệnh', ic: 'settings', a: () => { panel = 'settings'; setTab = 'upd'; render(); call('upd:check').catch(() => {}); } });
  return items;
}
function renderPal() {
  const q = $('palIn').value;
  pal = palItems().map((it) => ({ it, s: fuzzyScore(it.l, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 14).map((x) => x.it);
  palSel = Math.min(palSel, Math.max(0, pal.length - 1));
  $('palRes').innerHTML = pal.map((i, ix) => `<div class="pr ${ix === palSel ? 'sel' : ''}" data-i="${ix}" role="option" aria-selected="${ix === palSel}">${i.p ? ava(i.p) : icon(i.ic || 'settings')}<span class="l">${esc(i.l)}</span><span class="k">${esc(i.k)}</span></div>`).join('') || '<div class="mute" style="padding:12px">Không thấy gì khớp.</div>';
  const sel = $('palRes').querySelector('.pr.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' });
}
async function openPal() {
  closeAcct(); if ($('palette').classList.contains('hidden')) rememberOpener('pal');
  $('palette').classList.remove('hidden'); $('palIn').value = ''; palSel = 0; renderPal(); syncPeek();
  setTimeout(() => $('palIn').focus(), 10);
  try { GS = await call('git:state'); if (!$('palette').classList.contains('hidden')) renderPal(); } catch (_) { /* không có git: bỏ mục Git */ }
}
function closePal() { if ($('palette').classList.contains('hidden')) return; $('palette').classList.add('hidden'); syncPeek(); giveFocusBack('pal'); }
function runPal(i) { const it = pal[i]; if (!it) return; closePal(); it.a(); }
$('palIn').addEventListener('input', () => { palSel = 0; renderPal(); });
$('palIn').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palSel + 1, pal.length - 1); renderPal(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(palSel - 1, 0); renderPal(); }
  if (e.key === 'Enter') { e.preventDefault(); runPal(palSel); }
});
$('palRes').addEventListener('click', (e) => { const r = e.target.closest('.pr'); if (r) runPal(+r.dataset.i); });

// ------------------------------------------------------------------ Két sắt + khoá app (3.0 bước 4)
let LOCKED = false; let touchTried = false;
function showLock(L) {
  LOCKED = true;
  closeAll(); $('modal').classList.add('hidden'); $('toast').classList.add('hidden');
  // xoá nội dung đã vẽ (tên hồ sơ, tin, dự án…) khỏi trang; mở khoá thì vẽ lại từ đầu
  for (const id of ['pInbox', 'pGit', 'pProj', 'pSet', 'rail', 'btabs', 'webbar', 'acctPop', 'db']) { $(id).innerHTML = ''; $(id).__h = null; }
  barKey = ''; renderRail.last = null; inboxSig = ''; $('webArea').__h = null;
  $('acctName').textContent = 'Tom Multitask'; $('acctAva').innerHTML = ''; $('frozen').classList.add('hidden'); $('frozen').removeAttribute('src');
  document.documentElement.classList.add('isLocked');
  $('lock').classList.remove('hidden');
  $('lockTouch').classList.toggle('hidden', !(L && L.touchId));
  $('lockErr').textContent = ''; $('lockGo').disabled = false;
  setTimeout(() => $('lockPw').focus(), 30);
  if (L && L.touchId && !touchTried) { touchTried = true; lockTouch(); }   // mở app trên Mac: hỏi Touch ID luôn
}
function hideLock() { LOCKED = false; touchTried = true; document.documentElement.classList.remove('isLocked'); $('lock').classList.add('hidden'); $('lockPw').value = ''; $('lockErr').textContent = ''; }
async function lockTouch() {
  $('lockErr').textContent = '';
  const r = await mt.call('lock:touch');
  if (!r.ok) $('lockErr').textContent = r.error;
}
$('lockForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('lockPw').value; if (!pw) { $('lockErr').textContent = 'Nhập mật khẩu chính.'; return; }
  $('lockGo').disabled = true; $('lockErr').textContent = 'Đang kiểm…';
  const r = await mt.call('lock:unlock', { password: pw });
  $('lockGo').disabled = false;
  if (!r.ok) { $('lockErr').textContent = r.error; $('lockPw').select(); return; }
  $('lockPw').value = ''; $('lockErr').textContent = '';   // main gửi ui:lock → nạp lại giao diện
});
$('lockTouch').onclick = () => lockTouch();
$('lockForgot').onclick = async (e) => {
  e.preventDefault();
  if (!confirm('Quên mật khẩu chính?\n\nKhông có cách lấy lại mật khẩu. Để mở app, Tom Multitask phải XOÁ trên máy này: mọi phiên đăng nhập (Slack, Google, Trello…), token và SSH key của nick Git. Hồ sơ và dự án vẫn giữ, nhưng phải đăng nhập lại từ đầu.\n\nBản sao lưu trên repo vẫn khoá bằng mật khẩu cũ (không mở được nữa).')) return;
  if (!confirm('Chắc chắn xoá mọi đăng nhập trên máy này để mở app?')) return;
  const r = await mt.call('lock:forget', { confirm: 'XOA' });
  if (!r.ok) { $('lockErr').textContent = r.error; return; }
  await refresh(); toast('Đã mở app. Mọi hồ sơ cần đăng nhập lại; đặt mật khẩu chính mới ở Cài đặt › Két sắt.');
};
mt.on('ui:lock', (L) => {
  if (L && L.locked) { S = { locked: true, lock: L, settings: (S && S.settings) || {} }; showLock(L); return; }
  hideLock(); refresh();
});
mt.on('vault:status', (L) => { if (!S || S.locked) return; S.vault = L; if (panel === 'settings' && setTab === 'vault') vaultStatusOnly(); });

const VAULT_WARN = `<div class="warnbox vwarn"><b>Đọc kỹ:</b><ul>
  <li><b>Quên mật khẩu chính = không khôi phục được két sắt.</b> Không ai lấy lại được mật khẩu, kể cả người làm app.</li>
  <li><b>Lộ cả file két lẫn mật khẩu chính = người khác vào được mọi tài khoản đã lưu</b> (Slack, Google, Git…). Repo két phải để <b>Private</b>, đừng gửi mật khẩu qua chat.</li>
  <li>Sang máy mới, <b>Google / Microsoft vẫn có thể bắt đăng nhập lại</b> (họ nhận ra máy lạ). Slack, Trello, Discord thường giữ được.</li></ul></div>`;
const REPO_HINT = 'https://github.com/TomNg197/tom-multitasks-vault.git';
function vaultWhen(t) { return t ? fmtTime(t) : 'chưa sao lưu'; }
function vaultStatusOnly() {
  const L = S.vault || {}; const el = $('v_last'); if (!el) return;
  el.textContent = L.running ? 'đang sao lưu…' : vaultWhen(L.lastBackup);
  const er = $('v_errLine'); if (er) { er.textContent = L.lastError ? 'Lỗi lần sao lưu trước: ' + L.lastError : ''; er.classList.toggle('hidden', !L.lastError); }
  if ($('v_backup')) $('v_backup').disabled = !!L.running || !L.repo;
}
async function vaultBackupNow() {
  const b = $('v_backup'); if (b) b.disabled = true;
  try { const r = await call('vault:backup'); toast(r.queued ? 'Đang sao lưu, chờ chút…' : 'Đã sao lưu két sắt ✓'); } catch (_) { /* toast lỗi đã hiện */ }
  S = await call('app:state').catch(() => S);
  if (panel === 'settings' && setTab === 'vault') setVault();
}
async function setVault() {
  try { GS = await call('git:state'); } catch (_) { GS = GS || { accounts: [] }; }
  if (setTab !== 'vault' || !$('setBody')) return;
  const L = S.vault || {};
  const opt = (list, val, fmt) => list.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${l}</option>`).join('');
  if (!L.on) {
    $('setBody').innerHTML = `<h2>Két sắt</h2><div class="mute small" style="margin-bottom:10px">Khoá app bằng <b>mật khẩu chính</b> và sao lưu <b>mã hoá</b> toàn bộ hồ sơ, nick Git (token, SSH key) và phiên đăng nhập lên một repo Git riêng — sang máy mới chỉ cần link repo + mật khẩu chính. Chưa bật thì app chạy như cũ, không khoá.</div>
    ${VAULT_WARN}
    <div class="sect"><h3>Đặt mật khẩu chính</h3>
      <div class="field"><label for="v_pw">Mật khẩu chính (ít nhất 8 ký tự, nên là một câu dài dễ nhớ)</label><input id="v_pw" type="password" autocomplete="new-password"></div>
      <div class="field"><label for="v_pw2">Nhập lại mật khẩu chính</label><input id="v_pw2" type="password" autocomplete="new-password"></div>
      ${errBox('v_pwErr')}
      <div class="row" style="margin-top:8px"><span class="mute small grow">Mật khẩu không được lưu ở đâu cả. Hãy ghi ra giấy cất kỹ.</span><button class="pri" id="v_on">Bật két sắt</button></div></div>
    <div class="sect"><h3>Máy mới?</h3><div class="row"><span class="mute small grow">Đã có két sắt từ máy cũ: khôi phục hồ sơ, nick Git và đăng nhập về máy này.</span><button id="v_restore">Khôi phục từ két sắt…</button></div></div>`;
    $('v_on').onclick = async () => {
      const pw = $('v_pw').value; if (pw !== $('v_pw2').value) { formErr('v_pwErr', 'Hai lần nhập mật khẩu không khớp.'); $('v_pw2').focus(); return; }
      $('v_on').disabled = true; $('v_on').textContent = 'Đang tạo khoá…';
      try { S.vault = await callIn('v_pwErr', 'vault:setPassword', { password: pw, confirm: $('v_pw2').value }); toast('Đã bật két sắt. Giờ chọn repo để sao lưu.'); } catch (_) { $('v_on').disabled = false; $('v_on').textContent = 'Bật két sắt'; return; }
      await refresh();
    };
    $('v_restore').onclick = () => restoreForm(S.profiles.length > 0);
    return;
  }
  const repo = L.repo || {};
  $('setBody').innerHTML = `<h2>Két sắt</h2>
  <div class="sect"><h3>Trạng thái <span class="badge b-ok">Đang bật</span><span class="grow"></span><button class="sm" id="v_lock">Khoá ngay <span class="kbd">${MOD} ⇧ L</span></button></h3>
    <div class="kv"><div>Lần sao lưu cuối</div><div id="v_last">${L.running ? 'đang sao lưu…' : esc(vaultWhen(L.lastBackup))}</div>
      <div>Repo</div><div>${L.repo ? `<span class="mono">${esc(shortRepo(repo.url))}</span> · nhánh ${esc(repo.branch)} · nick ${esc((accOf(repo.accId) || {}).user || '?')}` : '<span style="color:var(--warn)">chưa cài — chưa sao lưu được</span>'}</div>
      <div>Khoá app</div><div>${L.autoLockMin ? `tự khoá sau ${L.autoLockMin} phút không dùng máy` : 'không tự khoá'}${L.remember ? ' · ghi nhớ trên máy này' : ''}${L.touchId ? ' · Touch ID' : ''}</div></div>
    <div class="small ${L.lastError ? '' : 'hidden'}" id="v_errLine" style="color:var(--err);white-space:pre-wrap">${L.lastError ? 'Lỗi lần sao lưu trước: ' + esc(L.lastError) : ''}</div>
    <div class="row" style="margin-top:8px"><button class="pri" id="v_backup" ${L.repo && !L.running ? '' : 'disabled'}>Sao lưu ngay</button><button id="v_restore">Khôi phục…</button><span class="grow"></span><span class="mute small">Tự sao lưu khi thoát / khoá app${L.everyH ? ` và mỗi ${L.everyH} giờ` : ''} nếu có thay đổi.</span></div></div>
  <div class="sect"><h3>Repo két sắt</h3>
    <div class="field"><label for="v_url">Link repo Git riêng (Private)</label><input id="v_url" value="${esc(repo.url || '')}" placeholder="${REPO_HINT}" spellcheck="false"></div>
    <div class="row" style="align-items:flex-end"><div class="field grow" style="margin:0"><label for="v_acc">Nick Git để đẩy / tải</label><select id="v_acc"><option value="">— chọn —</option>${accOpts(repo.accId)}</select></div>
      <div class="field" style="width:140px;margin:0"><label for="v_branch">Nhánh</label><input id="v_branch" value="${esc(repo.branch || 'main')}"></div><button id="v_saveRepo">Lưu repo</button></div>
    ${errBox('v_repoErr')}
    <span class="hint mute small" style="display:block;margin-top:6px">Repo chỉ chứa 1 file đã mã hoá + README, commit "vault update &lt;ngày&gt;". Nick cần quyền ghi repo này (GitHub: Contents Read and write). Chưa có nick? <a href="#" id="v_gitGo">Thêm ở Cài đặt › Git</a>.</span></div>
  <div class="sect"><h3>Khoá app</h3>
    <div class="toggle"><span>Tự khoá khi không dùng máy</span><select id="v_auto" style="width:170px">${opt([[0, 'Không tự khoá'], [5, '5 phút'], [10, '10 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ'], [120, '2 giờ']], L.autoLockMin)}</select></div>
    <div class="toggle"><span>Tự sao lưu định kỳ <span class="mute small">(ngoài lúc thoát / khoá app)</span></span><select id="v_every" style="width:170px">${opt([[0, 'Không'], [1, 'Mỗi giờ'], [3, 'Mỗi 3 giờ'], [6, 'Mỗi 6 giờ'], [12, 'Mỗi 12 giờ'], [24, 'Mỗi ngày']], L.everyH)}</select></div>
    ${L.rememberAvailable ? `<div class="toggle"><span>Ghi nhớ trên máy này <span class="mute small">— mở app không hỏi mật khẩu; khoá cất trong ${L.mac ? 'Keychain' : L.platform === 'win32' ? 'kho bảo mật của Windows (DPAPI)' : 'kho bảo mật của máy (keyring)'}. Tự khoá / khoá tay vẫn cần mật khẩu${L.mac ? ' hoặc Touch ID' : ''}.</span></span>${sw('v_remember', L.remember, '', 'Ghi nhớ trên máy này')}</div>` : '<div class="toggle"><span class="mute small">Ghi nhớ trên máy này: máy không có kho bảo mật (Keychain / DPAPI) nên luôn hỏi mật khẩu.</span></div>'}
    ${L.mac ? `<div class="toggle"><span>Mở khoá bằng Touch ID</span>${L.touchAvailable ? sw('v_touch', L.touchId, '', 'Mở khoá bằng Touch ID') : '<span class="mute small">máy không có Touch ID</span>'}</div>` : ''}</div>
  <div class="sect"><h3>Đổi mật khẩu chính</h3>
    <div class="row" style="align-items:flex-end"><div class="field grow" style="margin:0"><label for="v_old">Mật khẩu hiện tại</label><input id="v_old" type="password" autocomplete="current-password"></div>
      <div class="field grow" style="margin:0"><label for="v_new">Mật khẩu mới</label><input id="v_new" type="password" autocomplete="new-password"></div>
      <div class="field grow" style="margin:0"><label for="v_new2">Nhập lại</label><input id="v_new2" type="password" autocomplete="new-password"></div><button id="v_change">Đổi</button></div>
    ${errBox('v_chErr')}
    <span class="hint mute small" style="display:block;margin-top:6px">Lần sao lưu sau mã hoá bằng mật khẩu mới. Các bản cũ trong lịch sử repo vẫn mở được bằng mật khẩu cũ.</span></div>
  ${VAULT_WARN}
  <div class="row" style="margin-top:4px"><span class="grow"></span><input id="v_offpw" type="password" aria-label="Mật khẩu chính để tắt két sắt" placeholder="Mật khẩu chính" style="width:200px" autocomplete="current-password"><button class="err sm" id="v_off">Tắt két sắt</button></div>
  <div style="display:flex;justify-content:flex-end">${errBox('v_offErr')}</div>`;
  $('v_lock').onclick = () => call('lock:now').catch(() => {});
  $('v_backup').onclick = () => vaultBackupNow();
  $('v_restore').onclick = () => restoreForm(true);
  $('v_gitGo').onclick = (e) => { e.preventDefault(); setTab = 'git'; renderSettings(); };
  $('v_saveRepo').onclick = async () => { S.vault = await callIn('v_repoErr', 'vault:setRepo', { url: $('v_url').value, accId: $('v_acc').value, branch: $('v_branch').value }); toast('Đã lưu repo két sắt'); setVault(); };
  $('v_auto').onchange = async (e) => { S.vault = await call('vault:setLock', { autoLockMin: +e.target.value }); toast('Đã lưu'); setVault(); };
  $('v_every').onchange = async (e) => { S.vault = await call('vault:setLock', { everyH: +e.target.value }); toast('Đã lưu'); setVault(); };
  if ($('v_remember')) $('v_remember').onclick = async () => { S.vault = await call('vault:remember', { on: !L.remember }); toast(S.vault.remember ? 'Máy này sẽ không hỏi mật khẩu khi mở app' : 'Đã tắt ghi nhớ'); setVault(); };
  if ($('v_touch')) $('v_touch').onclick = async () => { S.vault = await call('vault:touch', { on: !L.touchId }); setVault(); };
  $('v_change').onclick = async () => {
    if ($('v_new').value !== $('v_new2').value) { formErr('v_chErr', 'Hai lần nhập mật khẩu mới không khớp.'); $('v_new2').focus(); return; }
    $('v_change').disabled = true;
    try { S.vault = await callIn('v_chErr', 'vault:setPassword', { old: $('v_old').value, password: $('v_new').value, confirm: $('v_new2').value }); toast('Đã đổi mật khẩu chính ✓'); setVault(); } catch (_) { $('v_change').disabled = false; }
  };
  $('v_off').onclick = async () => {
    if (!confirm('Tắt két sắt? App sẽ không khoá và không tự sao lưu nữa (bản trên repo vẫn giữ).')) return;
    S.vault = await callIn('v_offErr', 'vault:off', { password: $('v_offpw').value }); toast('Đã tắt két sắt'); await refresh();
  };
}

// Khôi phục: máy mới (màn chào) hoặc Cài đặt › Két sắt (ghi đè dữ liệu đang có)
async function restoreForm(replace) {
  if (!GS) { try { GS = await call('git:state'); } catch (_) { GS = { accounts: [] }; } }
  const L = (S && S.vault) || {}; const accs = (GS && GS.accounts) || [];
  openModal(`<h3>Khôi phục từ két sắt</h3>
  <div class="mute small">Tải file két đã mã hoá từ repo Git riêng, mở bằng mật khẩu chính, rồi nạp lại hồ sơ, nick Git, cài đặt và phiên đăng nhập.</div>
  ${replace ? '<div class="warnbox">Hồ sơ, nick Git và cài đặt đang có trên máy này sẽ bị <b>thay</b> bằng bản trong két.</div>' : ''}
  <label for="r_url">Link repo két sắt</label><input id="r_url" value="${esc((L.repo || {}).url || '')}" placeholder="${REPO_HINT}" spellcheck="false">
  ${accs.length ? `<label for="r_acc">Nick Git đọc repo</label><select id="r_acc"><option value="">Nhập nick khác bên dưới</option>${accOpts((L.repo || {}).accId)}</select>` : ''}
  <div class="row" id="r_new"><div class="grow"><label for="r_user">Username Git</label><input id="r_user" autocomplete="off" spellcheck="false"></div><div class="grow"><label for="r_token">Token (PAT, chỉ cần quyền đọc repo két)</label><input id="r_token" type="password" autocomplete="off" placeholder="github_pat_…"></div></div>
  <div class="row"><div style="width:140px"><label for="r_branch">Nhánh</label><input id="r_branch" value="${esc((L.repo || {}).branch || 'main')}"></div><div class="grow"><label for="r_pw">Mật khẩu chính</label><input id="r_pw" type="password" autocomplete="current-password"></div></div>
  <div class="mute small" style="margin-top:8px">Token chỉ dùng để tải về, không lưu. Google / Microsoft có thể vẫn bắt đăng nhập lại trên máy mới.</div>
  <div class="lockErr" id="r_err" role="alert"></div>
  <div class="row" style="margin-top:12px"><span class="grow"></span><button id="r_cancel">Huỷ</button><button class="pri" id="r_go">Khôi phục</button></div>`);
  const sync = () => { if ($('r_acc')) $('r_new').classList.toggle('hidden', !!$('r_acc').value); };
  if ($('r_acc')) $('r_acc').onchange = sync; sync();
  $('r_cancel').onclick = closeModal;
  setTimeout(() => $((L.repo || {}).url ? 'r_pw' : 'r_url').focus(), 30);
  $('r_go').onclick = async () => {
    $('r_go').disabled = true; $('r_err').style.color = 'var(--mute)'; $('r_err').textContent = 'Đang tải và giải mã… (vài giây)';
    const r = await mt.call('vault:restore', { url: $('r_url').value, accId: $('r_acc') ? $('r_acc').value : '', user: $('r_user').value, token: $('r_token').value, branch: $('r_branch').value, password: $('r_pw').value, replace: !!replace });
    $('r_go').disabled = false;
    if (!r.ok) { $('r_err').style.color = ''; $('r_err').textContent = r.error; return; }
    $('r_err').textContent = 'Xong, đang nạp lại app…';   // main nạp lại cửa sổ
  };
}

// ------------------------------------------------------------------ events from main
// đang khoá: bỏ qua mọi sự kiện (mở khoá thì nạp lại toàn bộ trạng thái)
function on(ch, fn) { mt.on(ch, (d) => { if (S && S.locked) return; fn(d); }); }
on('ui:select', (id) => { cur.profileId = id; if (panel !== 'git') panel = 'web'; refresh(); });
on('ui:tab', (t) => { cur.tab = t === 'google' || t === 'web' ? 'browser' : t; panel = t === 'git' ? 'git' : 'web'; if (S) render(); });
on('ui:badges', (b) => {
  if (!S) return; S.badges = b.badges || {}; S.news = b.news; S.inbox = b.inbox || 0;
  renderRail(); renderAcct();
  if (panel === 'web') renderWeb(); else if (panel === 'inbox') renderInbox();
  if (!$('acctPop').classList.contains('hidden')) $('acctPop').querySelectorAll('.prow[data-p]').forEach((r) => { const p = prof(r.dataset.p); const c = r.querySelector('.c'); if (p && c) c.textContent = profileDetail(p) || 'Không có tin mới'; });
});
on('ui:browser', (b) => { if (!S || !b) return; S.browser = { ...(S.browser || {}), [b.profileId]: b }; if (panel === 'web' && cur.tab === 'browser' && b.profileId === cur.profileId) renderWeb(); });
on('ui:popped', (l) => { if (!S) return; S.popped = l || []; if (panel === 'web') renderWeb(); });
on('ui:key', (k) => {
  if (!S || !k) return;
  if (k.k === 'profile') { const p = S.profiles[k.n - 1]; if (p) { selectProfile(p.id); toast('Đã đổi sang ' + p.name); } }
  if (k.k === 'tab-t') newTab();
  if (k.k === 'tab-l' && $('addr')) $('addr').focus();
  if (k.k === 'tab-next' || k.k === 'tab-prev') cycleTab(k.k === 'tab-next' ? 1 : -1);
  if (k.k === 'tab-w') { const b = S.browser[cur.profileId]; const t = b && b.tabs.find((x) => x.id === b.active); if (t && !t.pinned) call('br:close', { profileId: cur.profileId, id: t.id }).catch(() => {}); }
});
// có lớp đè lên trang web: main gửi ảnh chụp trang để hiện đúng chỗ cũ (web view tạm gỡ ra, trang không bị co giãn)
on('ui:freeze', (f) => {
  const im = $('frozen');
  if (!f) { im.classList.add('hidden'); im.removeAttribute('src'); return; }
  const b = f.bounds; Object.assign(im.style, { left: b.x + 'px', top: b.y + 'px', width: b.width + 'px', height: b.height + 'px' });
  im.src = f.src; im.classList.remove('hidden');
});
on('ui:event', () => { if (panel === 'inbox') renderInbox(); });   // danh sách đổi → vẽ lại, giữ focus + vị trí cuộn
on('ui:viewState', (v) => {
  VS[v.profileId + '|' + v.slot] = v;
  if (v.profileId === cur.profileId && panel === 'web' && slotNow(prof(cur.profileId)) === v.slot) showViewState();
});
on('git:task', (t) => { logId = t.id; const st = $('g_state'); if (st) { st.className = 'badge'; st.textContent = 'đang chạy…'; } });
on('git:status', () => { if (panel === 'git') renderGit(); });
on('proj:synced', async (r) => {
  if (!r.ok) { toast('Đồng bộ dự án lỗi: ' + r.error, true); return; }
  const was = JSON.stringify(S.projects); await refresh().catch(() => {});
  if (panel === 'projects' && was !== JSON.stringify(S.projects)) toast(`Đã đồng bộ ${r.count} dự án ✓`);
  if (drawerOpen('proj') && pjById(drawerId) && !(document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName))) openProjDrawer(drawerId);
});
on('git:line', addLine);
on('ui:translate', showTranslate);
on('ui:update', (u) => {
  if (!S) return;
  const was = S.update && S.update.state; S.update = u;
  if (u.open) { panel = 'settings'; setTab = 'upd'; editId = null; render(); return; }
  if (u.state === 'downloading' && was === 'downloading' && $('u_bar')) {   // progress only: no full re-render
    const pct = u.total ? Math.min(100, Math.round((u.got / u.total) * 100)) : 0;
    $('u_bar').style.width = pct + '%'; $('u_pct').textContent = `${pct}% · ${fmtMB(u.got)}${u.total ? ' / ' + fmtMB(u.total) : ''}`;
    return;
  }
  if (panel === 'settings') renderSettings();
  updDot();
});
on('git:done', async (d) => {
  if (panel === 'git') await renderGit().catch(() => {});
  gitDone(d);
});

// ------------------------------------------------------------------ wiring
$('rail').addEventListener('click', (e) => { const b = e.target.closest('.svc'); if (!b) return; closeAll(); const k = b.dataset.s; if (k === 'settings') editId = null; go(k); });
$('acctBtn').onclick = () => ($('acctPop').classList.contains('hidden') ? openAcct() : closeAcct());
$('openPal').onclick = () => openPal();
$('themeBtn').onclick = () => toggleTheme();
$('extBtn').onclick = () => mt.call('app:nav', { profileId: cur.profileId, kind: cur.tab, action: 'external' });
$('emptyAdd').onclick = () => profileForm(null);
$('emptyRestore').onclick = () => restoreForm(false);
$('scrim').addEventListener('mousedown', () => closeAll());
$('dscrim').addEventListener('mousedown', () => closeDrawer());
$('modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
if (IS_MAC) $('palKey').textContent = '⌘';
// 3.0.1: đổi zoom khung app (Ctrl/Cmd + = / −) cũng là một lần đổi kích thước của giao diện → main đặt lại trang web theo zoom mới
let rzT = null; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (S && !S.locked) mt.call('app:relayout'); }, 60); });
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    if (!$('palette').classList.contains('hidden') || !$('acctPop').classList.contains('hidden') || document.querySelector('.tabMenu')) { closeAll(); return; }
    if (!$('modal').classList.contains('hidden')) { closeModal(); return; }
    if (!$('drawer').classList.contains('hidden')) { closeDrawer(); return; }
  }
  if (!S || S.locked || !mod || e.altKey) return;
  // Ctrl + Tab / Ctrl + Shift + Tab: tab trình duyệt kế tiếp / trước đó (3.0.1)
  if (e.key === 'Tab' && e.ctrlKey && panel === 'web' && cur.tab === 'browser' && !overlayOpen()) { e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); return; }
  if (e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); if (S.vault && S.vault.on) call('lock:now').catch(() => {}); else toast('Đặt mật khẩu chính ở Cài đặt › Két sắt để dùng khoá app.'); return; }
  if (!e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if ($('palette').classList.contains('hidden')) openPal(); else closePal(); return; }
  // Ctrl/Cmd + 1…9: chuyển nhanh sang hồ sơ thứ n
  if (!e.shiftKey && /^[1-9]$/.test(e.key)) { const p = S.profiles[+e.key - 1]; if (p) { e.preventDefault(); selectProfile(p.id, true); } return; }
  // Ctrl/Cmd + Shift + 1…9: dịch vụ thứ n ở cột trái
  const m = /^Digit([1-9])$/.exec(e.code);
  if (e.shiftKey && m) { const k = railSvcs()[+m[1] - 1]; if (k) { e.preventDefault(); closeAll(); go(k); } return; }
  if (panel === 'web' && cur.tab === 'browser' && !e.shiftKey && document.activeElement && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && $('modal').classList.contains('hidden')) {
    if (e.key.toLowerCase() === 't') { e.preventDefault(); newTab(); }
    if (e.key.toLowerCase() === 'l' && $('addr')) { e.preventDefault(); $('addr').focus(); }
  }
});
refresh();
