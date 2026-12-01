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
let lastPrepare = null;
let logId = null;
const VS = {};           // trạng thái trang theo 'pid|slot': { url, title, canBack, canFwd }

async function call(ch, arg) {
  const r = await mt.call(ch, arg);
  if (!r.ok) { toast(r.error, true); throw new Error(r.error); }
  return r.data;
}

function toast(msg, err) {
  const t = $('toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : '');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), err ? 6000 : 2200);
}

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
const GI = { pop: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="1.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.5 5.5h-1a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>', plus: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>', dock: '<svg class="gi" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.5 5.5h13M8 8v4M6 10l2 2 2-2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>' };
const SVC = {
  inbox: { n: 'Hộp thư', c: 'linear-gradient(135deg,#ffa36c,#ff4d7d)', t: '✦' },
  slack: { n: 'Slack', c: 'var(--slack)', svg: SVG.slack },
  discord: { n: 'Discord', c: 'var(--discord)', svg: SVG.discord },
  browser: { n: 'Trình duyệt', short: 'Web', c: 'var(--web)', svg: SVG.browser },
  trello: { n: 'Trello', c: 'var(--trello)', svg: SVG.trello },
  teams: { n: 'Teams', c: 'var(--teams)', svg: SVG.teams },
  git: { n: 'Git', c: 'var(--git)', svg: SVG.git },
  projects: { n: 'Dự án', c: 'var(--proj)', t: '▤' },
  settings: { n: 'Cài đặt', c: 'var(--gear)', t: '⚙' },
  google: { n: 'Gmail', c: 'var(--gmail)', t: 'M' },
};
const WEB_SVCS = ['slack', 'discord', 'browser', 'trello', 'teams'];
const PROFILE_SVCS = ['slack', 'discord', 'browser', 'trello', 'teams', 'git'];
const KIND_NAME = { slack: 'Slack', google: 'Gmail', trello: 'Trello', discord: 'Discord', teams: 'Teams' };
function icon(k, extra = '') { const s = SVC[k] || SVC.settings; return s.svg ? `<span class="ico raw ${extra}">${s.svg}</span>` : `<span class="ico ${extra}" style="background:${s.c}">${s.t}</span>`; }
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

// ------------------------------------------------------------------ main state + layout
async function refresh() {
  S = await call('app:state');
  if (!cur.profileId && S.profiles[0]) cur.profileId = S.profiles[0].id;
  if (cur.profileId && !prof(cur.profileId)) cur.profileId = S.profiles[0] ? S.profiles[0].id : null;
  applyTheme();
  render();
}

function applyTheme() { const t = S && S.settings.theme; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

function render() {
  if (!S) return;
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
    return `<button class="svc ${on === k ? 'on' : ''}" data-s="${k}" title="${esc(SVC[k].n)}" aria-current="${on === k}">${icon(k)}<span class="lbl">${esc(label)}</span>${badge}</button>`;
  };
  $('rail').innerHTML = railSvcs().map(btn).join('') + '<div class="sp"></div>'
    + `<button class="svc ${on === 'settings' ? 'on' : ''}" data-s="settings" id="setBtn" title="Cài đặt">${icon('settings')}<span class="lbl">Cài đặt</span><span class="rcnt upd ${upd ? '' : 'hidden'}" id="updDot" title="Có bản cập nhật">↑</span></button>`;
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
function overlayOpen() { return !$('modal').classList.contains('hidden') || !$('acctPop').classList.contains('hidden') || !$('palette').classList.contains('hidden') || !!document.querySelector('.tabMenu'); }
function syncPeek() {
  const want = overlayOpen() && panel === 'web';
  $('scrim').classList.toggle('hidden', $('acctPop').classList.contains('hidden') && $('palette').classList.contains('hidden') && !document.querySelector('.tabMenu'));
  if (want === peekOn) return peekP;
  peekOn = want;
  peekP = mt.call('app:peek', { w: want ? 1 : 0 });
  return peekP;
}
function openModal(html) { closeAcct(); closePal(); $('modalBox').innerHTML = html; $('modal').classList.remove('hidden'); syncPeek(); }
function closeModal() { $('modal').classList.add('hidden'); return syncPeek(); }
function closeAll() { closeAcct(); closePal(); closeTabMenu(); }

function colorPicker(id, val) {
  return `<div class="colors" id="${id}">${COLORS.map((c) => `<span data-c="${c}" class="${c === val ? 'on' : ''}" style="background:${c}"></span>`).join('')}</div>`;
}
function pickedColor(id) { const on = document.querySelector(`#${id} span.on`); return on ? on.dataset.c : COLORS[0]; }
document.addEventListener('click', (e) => {
  const sw = e.target.closest('.colors span');
  if (sw) { sw.parentElement.querySelectorAll('span').forEach((x) => x.classList.remove('on')); sw.classList.add('on'); }
  const sg = e.target.closest('.seg button');
  if (sg) { sg.parentElement.querySelectorAll('button').forEach((x) => x.classList.remove('on')); sg.classList.add('on'); sg.parentElement.dispatchEvent(new Event('change')); }
});
function segVal(id) { const on = document.querySelector(`#${id} button.on`); return on ? on.dataset.v : null; }
function seg(id, opts, val) { return `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div>`; }

// ------------------------------------------------------------------ account switcher
function openAcct() {
  closePal();
  const r = $('acctBtn').getBoundingClientRect(); const pop = $('acctPop');
  pop.style.left = r.left + 'px'; pop.style.top = (r.bottom + 6) + 'px';
  pop.innerHTML = S.profiles.map((p, i) => `<div class="prow ${p.id === cur.profileId ? 'on' : ''}" data-p="${p.id}" role="button" tabindex="0">${ava(p)}<div class="tx"><div class="n">${esc(p.name)}</div><div class="c">${esc(profileDetail(p) || 'Không có tin mới')}</div></div>${i < 9 ? `<span class="kbd">${MOD} ${i + 1}</span>` : ''}</div>`).join('')
    + `<div class="prow sep" data-act="add" role="button" tabindex="0"><span class="ava" style="background:var(--fill2);color:var(--ink)">${GI.plus}</span><div class="tx"><div class="n">Thêm hồ sơ</div></div></div>`
    + `<div class="prow" data-act="manage" role="button" tabindex="0"><span class="ava" style="background:var(--fill2);color:var(--ink)">⚙</span><div class="tx"><div class="n">Quản lý hồ sơ</div><div class="c">Cài đặt › Hồ sơ</div></div></div>`;
  pop.classList.remove('hidden'); $('acctBtn').setAttribute('aria-expanded', 'true');
  syncPeek();
  const f = pop.querySelector('.prow.on') || pop.querySelector('.prow'); if (f) f.focus();
}
function closeAcct() { if ($('acctPop').classList.contains('hidden')) return; $('acctPop').classList.add('hidden'); $('acctBtn').setAttribute('aria-expanded', 'false'); syncPeek(); }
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
      ${isB ? '<input class="addr" id="addr" placeholder="Gõ địa chỉ hoặc từ khoá rồi Enter" spellcheck="false" autocomplete="off">' : '<span class="wbUrl mute" id="wbUrl"></span>'}
      <div class="quick" id="quick" title="Đổi nhanh tài khoản cho dịch vụ này"></div>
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
  $('wbName').innerHTML = `${icon(k)}<b>${esc(SVC[k].n)}</b><span>· ${esc(p.name)}</span>`;
  const others = S.profiles.filter((q) => hasSvc(q, k));
  $('quick').innerHTML = others.length > 1 ? others.map((q) => { const c = cnt(q.id, k); return `<button class="${q.id === p.id ? 'on' : ''}" data-p="${q.id}" title="${esc(q.name)}">${ava(q)}${esc(q.name.split(/[\s·]+/)[0])}${c.n ? ` <span class="n">${countText(c.n)}</span>` : c.dot ? ' <span class="n">•</span>' : ''}</button>`; }).join('') : '';
  $('quick').querySelectorAll('button').forEach((b) => { b.onclick = () => selectProfile(b.dataset.p); });
  if (isB) renderTabs(p);
  const slot = slotNow(p); const pop = slot && isPopped(p.id, slot);
  $('popBtn').disabled = !slot || pop;
  $('webArea').innerHTML = pop
    ? `<div class="poppedNote"><div class="big">${GI.pop}</div><h3>${esc(isB ? tabTitle(p, slot.slice(4)) : SVC[k].n)} đang mở ở cửa sổ riêng</h3><p class="mute">Đóng cửa sổ đó (hoặc bấm Gắn lại) để trang quay về đây, không phải tải lại.</p><div class="row" style="justify-content:center"><button id="pnFocus">Đưa cửa sổ lên trước</button><button class="pri" id="pnDock">${GI.dock} Gắn lại vào đây</button></div></div>`
    : '<div class="loading" id="webHint">Đang tải…</div>';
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
  $('btabs').innerHTML = b.tabs.map((t) => `<div class="btab ${t.id === b.active ? 'on' : ''} ${t.pinned ? 'pin' : ''}" role="tab" aria-selected="${t.id === b.active}" draggable="true" data-id="${t.id}" title="${esc(t.title || t.url)}${t.popped ? ' (đang ở cửa sổ riêng)' : ''}">${favHtml(t)}<span class="tt">${esc(t.pinned && t.kind !== 'start' ? (t.kind === 'drive' ? 'Drive' : t.kind === 'gmail' ? 'Gmail' : t.title) : (t.title || t.url))}</span>${t.popped ? `<span class="popd" title="Đang ở cửa sổ riêng">${GI.pop}</span>` : ''}${t.pinned ? '' : '<button class="x" data-close="' + t.id + '" title="Đóng tab" aria-label="Đóng tab">×</button>'}</div>`).join('')
    + `<button class="bnew" id="bNew" title="Tab mới (${MOD}+T)" aria-label="Tab mới">${GI.plus}</button>`;
  $('bNew').onclick = () => newTab();
}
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
  closeTabMenu();
  const t = ((S.browser[cur.profileId] || {}).tabs || []).find((q) => q.id === id); if (!t) return;
  const m = document.createElement('div'); m.className = 'pop tabMenu'; m.style.cssText = `left:${Math.min(x, innerWidth - 230)}px;top:${y + 4}px;width:220px;padding:6px`;
  m.innerHTML = [['pop', GI.pop + ' Tách ra cửa sổ riêng', !t.popped], ['pin', t.pinned ? 'Bỏ ghim tab' : 'Ghim tab', t.kind === 'web' || t.kind === 'start'], ['close', 'Đóng tab', !t.pinned]]
    .filter((r) => r[2]).map(([a, l]) => `<div class="prow" data-a="${a}" role="button" tabindex="0">${l}</div>`).join('');
  m.onclick = (e) => {
    const r = e.target.closest('[data-a]'); if (!r) return; closeTabMenu();
    if (r.dataset.a === 'pop') dragOut(id);
    if (r.dataset.a === 'pin') call('br:pin', { profileId: cur.profileId, id, on: !t.pinned }).catch(() => {});
    if (r.dataset.a === 'close') call('br:close', { profileId: cur.profileId, id }).catch(() => {});
  };
  document.body.appendChild(m); syncPeek();
}
function closeTabMenu() { const m = document.querySelector('.tabMenu'); if (m) { m.remove(); syncPeek(); } }

// ------------------------------------------------------------------ Hộp thư chung
let EV = [];
function ago(at) {
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return 'vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút'; if (s < 86400) return Math.floor(s / 3600) + ' giờ';
  if (s < 172800) return 'Hôm qua'; return new Date(at).toLocaleDateString('vi-VN');
}
async function renderInbox() {
  EV = await call('feed:list');
  if (panel !== 'inbox') return;
  const kinds = [['all', 'Tất cả'], ['slack', 'Slack'], ['google', 'Gmail'], ['trello', 'Trello'], ['discord', 'Discord'], ...(anyTeams() ? [['teams', 'Teams']] : [])];
  const match = (e) => inboxFilter === 'all' || (e.k || 'slack') === inboxFilter || e.p === inboxFilter;
  const items = EV.filter(match); const unreadN = EV.filter((e) => !e.read).length;
  const row = (e) => { const p = prof(e.p); const k = e.k || 'slack';
    return `<div class="item ${e.read ? 'read' : ''}" data-ev="${e.id}" role="button" tabindex="0">${icon(k)}<div style="min-width:0"><div class="t">${esc(e.t || '(không tiêu đề)')}</div><div class="p">${esc(KIND_NAME[k] || k)} · ${esc(p ? p.name : '?')}${e.b ? ' — ' + esc(e.b) : ''}</div></div><div class="m">${ago(e.at)}${p ? ava(p) : ''}</div></div>`; };
  const unread = items.filter((e) => !e.read); const read = items.filter((e) => e.read).slice(0, 60);
  $('pInbox').innerHTML = `<div class="head"><h1>Hộp thư chung</h1><span class="sub">${unreadN} tin chưa đọc · mọi hồ sơ</span><span class="grow"></span>
    <button id="fd_read">Đánh dấu đã đọc</button><button class="ghost" id="fd_clear" title="Xoá danh sách tin (không ảnh hưởng tin trong Slack/Gmail…)">Xoá danh sách</button></div>
    <div class="chips">${kinds.map(([k, n]) => `<button class="fchip ${inboxFilter === k ? 'on' : ''}" data-f="${k}">${n}</button>`).join('')}${S.profiles.map((p) => `<button class="fchip ${inboxFilter === p.id ? 'on' : ''}" data-f="${p.id}">${ava(p)}${esc(p.name)}</button>`).join('')}</div>
    <div class="list">${unread.length ? `<div class="group">Mới nhất</div>${unread.map(row).join('')}` : ''}${read.length ? `<div class="group">Đã đọc</div>${read.map(row).join('')}` : ''}
    ${items.length ? '' : '<div class="mute" style="padding:30px 0;text-align:center">Chưa có tin. Tin nhắn riêng, nhắc tên, thư mới của mọi hồ sơ sẽ gom về đây.</div>'}</div>`;
  $('pInbox').querySelectorAll('.fchip').forEach((c) => { c.onclick = () => { inboxFilter = c.dataset.f; renderInbox(); }; });
  $('fd_read').onclick = async () => {
    const a = inboxFilter === 'all' ? {} : prof(inboxFilter) ? { profileId: inboxFilter } : { kind: inboxFilter };
    await call('feed:readAll', a); toast('Đã đánh dấu đã đọc'); await refresh();
  };
  $('fd_clear').onclick = async () => { await call('feed:clear'); await refresh(); };
  $('pInbox').querySelectorAll('[data-ev]').forEach((el) => {
    const open = async () => { const ev = EV.find((x) => x.id === +el.dataset.ev); await call('feed:open', { id: +el.dataset.ev }); if (ev) { cur.profileId = ev.p; cur.tab = ev.k === 'google' ? 'browser' : (ev.k || 'slack'); panel = 'web'; } };
    el.onclick = open; el.onkeydown = (e) => { if (e.key === 'Enter') open(); };
  });
}
function renderFeed() { return renderInbox(); }   // tên cũ (2.x)

// ------------------------------------------------------------------ Cài đặt
const SET_TABS = [['prof', 'Hồ sơ'], ['notif', 'Thông báo'], ['perf', 'Hiệu năng'], ['look', 'Giao diện'], ['keys', 'Phím tắt'], ['upd', 'Cập nhật']];
function renderSettings() {
  const upd = S.update && ['available', 'ready', 'needFull'].includes(S.update.state);
  const body = { prof: setProfiles, notif: setNotif, perf: setPerf, look: setLook, keys: setKeys, upd: setUpdate }[setTab] || setProfiles;
  $('pSet').innerHTML = `<div class="set"><div class="setnav" role="tablist" aria-label="Cài đặt">${SET_TABS.map(([k, n]) => `<button role="tab" class="${setTab === k ? 'on' : ''}" data-t="${k}" aria-selected="${setTab === k}">${n}${k === 'upd' && upd ? '<span class="rcnt upd">↑</span>' : ''}</button>`).join('')}</div><div class="setbody"><div class="inner" id="setBody"></div></div></div>`;
  $('pSet').querySelectorAll('.setnav button').forEach((b) => { b.onclick = () => { setTab = b.dataset.t; if (setTab !== 'prof') editId = null; renderSettings(); }; });
  body();
}
function sw(id, on, attrs = '') { return `<button class="sw ${on ? 'on' : ''}" id="${id}" role="switch" aria-checked="${!!on}" ${attrs}></button>`; }

function setProfiles() {
  if (editId) return profileEditor(editId === 'new' ? null : prof(editId));
  $('setBody').innerHTML = `<h2>Hồ sơ</h2><div class="mute small" style="margin-bottom:10px">Mỗi hồ sơ = 1 bộ tài khoản riêng (Slack, Discord, Trình duyệt, Trello, Teams, cặp nick Git), phiên đăng nhập không lẫn nhau. ${MOD}+1…9 để đổi nhanh.</div>
    <div class="list plist" style="padding:0">${S.profiles.map((p, i) => `<div class="item" data-edit="${p.id}">${ava(p)}<div style="min-width:0"><div class="t">${esc(p.name)}</div><div class="p">${['Slack', 'Discord', 'Trình duyệt', 'Trello', ...(p.teams ? ['Teams'] : []), 'Git'].join(' · ')}${p.gmail ? ' · ' + esc(p.gmail) : ''}</div></div>
      <div class="row"><button class="sm ghost" data-up="${p.id}" ${i ? '' : 'disabled'} title="Lên">↑</button><button class="sm ghost" data-down="${p.id}" ${i < S.profiles.length - 1 ? '' : 'disabled'} title="Xuống">↓</button><button class="sm" data-edit="${p.id}">Sửa</button></div></div>`).join('') || '<div class="mute">Chưa có hồ sơ nào.</div>'}</div>
    <div class="row" style="margin-top:12px"><button class="pri" id="sp_add">${GI.plus} Thêm hồ sơ</button><span class="grow"></span><button id="s_export">Xuất danh sách hồ sơ</button><button id="s_import">Nhập danh sách hồ sơ</button></div>
    <div class="mute small" style="margin-top:6px">Xuất / nhập để chuyển sang máy Mac/Windows khác. File chỉ có tên, workspace, Gmail, nick và cặp Git; <b>không có</b> token, SSH key hay phiên đăng nhập.</div>`;
  $('setBody').querySelectorAll('[data-edit]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); editId = b.dataset.edit; renderSettings(); }; });
  $('setBody').querySelectorAll('[data-up],[data-down]').forEach((b) => { b.onclick = async (e) => { e.stopPropagation(); await call('prof:move', { id: b.dataset.up || b.dataset.down, dir: b.dataset.up ? -1 : 1 }); await refresh(); }; });
  $('sp_add').onclick = () => profileForm(null);
  $('s_export').onclick = async () => { const f = await call('app:export'); if (f) toast('Đã lưu ' + f); };
  $('s_import').onclick = async () => { const r = await call('app:import'); if (r) { toast(`Đã nhập: thêm ${r.added}, cập nhật ${r.updated}`); await refresh(); } };
}

// mở form hồ sơ (tên cũ giữ cho test): 3.0 nằm trong Cài đặt › Hồ sơ
function profileForm(p) { closeAll(); panel = 'settings'; setTab = 'prof'; editId = p && p.id ? p.id : 'new'; render(); setTimeout(() => $('f_name') && $('f_name').focus(), 30); }

async function profileEditor(p) {
  const isNew = !p;
  p = p || { color: COLORS[S.profiles.length % COLORS.length], notify: true };
  try { GS = await call('git:state'); } catch (_) { GS = GS || { accounts: [], profilePairs: {} }; }
  if (setTab !== 'prof') return;
  const gp = (!isNew && GS.profilePairs && GS.profilePairs[p.id]) || {};
  const accOpts = (sel) => GS.accounts.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.label)} (${esc(a.host)} / ${esc(a.user)})</option>`).join('');
  const sec = (k, title, inner) => `<div class="sect"><h3>${icon(k)}${title}</h3>${inner}</div>`;
  $('setBody').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="sm ghost" id="f_back">← Danh sách hồ sơ</button></div>
  <h2>${isNew ? 'Hồ sơ mới' : 'Sửa hồ sơ: ' + esc(p.name)}</h2>
  <div class="sect"><div class="row" style="align-items:flex-start;gap:16px"><div class="logoPrev" id="f_logoPrev"></div><div class="grow">
    <div class="field"><label for="f_name">Tên hồ sơ</label><input id="f_name" value="${esc(p.name || '')}" placeholder="Công ty / Khách A / Cá nhân"></div>
    <div class="row"><button class="sm" id="f_logoPick">Chọn logo…</button><button class="sm ghost" id="f_logoDel">Bỏ logo</button><input type="file" id="f_logoFile" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden"></div>
    <label>Màu (khi không có logo)</label>${colorPicker('f_color', p.color)}</div></div></div>
  <div class="svcGrid">
  ${sec('slack', 'Slack', `<div class="field"><label for="f_slack">Workspace</label><input id="f_slack" value="${esc(p.slackUrl || '')}" placeholder="https://tencongty.slack.com"><span class="hint">Để trống = chọn khi đăng nhập.</span></div>`)}
  ${sec('discord', 'Discord', `<div class="field"><label for="f_discord">Link server/kênh mở sẵn</label><input id="f_discord" value="${esc(p.discordUrl || '')}" placeholder="https://discord.com/channels/..."><span class="hint">Để trống = trang chủ Discord.</span></div>`)}
  ${sec('browser', 'Trình duyệt (Drive, Gmail, web)', `<div class="field"><label for="f_gmail">Gmail đi kèm (Drive/Docs/Gmail mở đúng tài khoản)</label><input id="f_gmail" value="${esc(p.gmail || '')}" placeholder="ten@congty.com"></div>
    <div class="field"><label for="f_start">Trang mở sẵn (mỗi dòng 1 link, thành tab ghim cạnh Drive + Gmail)</label><textarea id="f_start" rows="2" placeholder="https://figma.com/files&#10;https://congty.vn/wiki">${esc((p.startPages || []).join('\n'))}</textarea></div>`)}
  ${sec('trello', 'Trello', `<div class="field"><label for="f_trello">Link bảng hoặc workspace mở sẵn</label><input id="f_trello" value="${esc(p.trelloUrl || '')}" placeholder="https://trello.com/w/tencongty"><span class="hint">Để trống = trang chủ Trello.</span></div>`)}
  ${sec('teams', 'Microsoft Teams', `<div class="toggle" style="border:0;padding-top:0"><span>Bật Teams cho hồ sơ này</span>${sw('f_teams', p.teams)}</div>
    <div class="field" id="f_teamsBox"><label for="f_teamsUrl">Link mở sẵn (tuỳ chọn)</label><input id="f_teamsUrl" value="${esc(p.teamsUrl || '')}" placeholder="https://teams.microsoft.com/v2/"></div>`)}
  ${sec('git', 'Cặp nick Git', isNew ? '<div class="mute small">Lưu hồ sơ trước, rồi thêm nick ở mục Git của hồ sơ.</div>' : GS.accounts.length < 2 ? `<div class="mute small">Cần ít nhất 2 nick Git (nguồn và đích). <a href="#" id="f_gitGo">Mở Git của hồ sơ để thêm nick</a>.</div>` : `<div class="field"><label for="f_src">Nick nguồn (pull về)</label><select id="f_src"><option value="">— chọn —</option>${accOpts(gp.srcAcc)}</select></div><div class="field"><label for="f_dst">Nick đích (push lên, đứng tên commit)</label><select id="f_dst"><option value="">— chọn —</option>${accOpts(gp.dstAcc)}</select></div>`)}
  </div>
  <div class="row" style="margin-top:6px">${isNew ? '' : '<button class="err" id="f_del">Xoá hồ sơ</button>'}<span class="grow"></span><button id="f_cancel">Huỷ</button><button class="pri" id="f_save">Lưu</button></div>`;
  let logo = p.logo || '';
  const showLogo = () => { setAvatar($('f_logoPrev'), { name: $('f_name').value || p.name || '?', color: pickedColor('f_color') || p.color, logo }); $('f_logoDel').classList.toggle('hidden', !logo); };
  showLogo(); $('f_name').addEventListener('input', showLogo); $('f_color').addEventListener('click', () => setTimeout(showLogo));
  const teamsBox = () => $('f_teamsBox').classList.toggle('hidden', !$('f_teams').classList.contains('on'));
  $('f_teams').onclick = () => { $('f_teams').classList.toggle('on'); $('f_teams').setAttribute('aria-checked', $('f_teams').classList.contains('on')); teamsBox(); }; teamsBox();
  $('f_logoPick').onclick = () => $('f_logoFile').click();
  $('f_logoFile').onchange = async (e) => { try { logo = await readLogo(e.target.files[0]); showLogo(); } catch (err) { toast(err.message, true); } e.target.value = ''; };
  $('f_logoDel').onclick = () => { logo = ''; showLogo(); };
  if ($('f_gitGo')) $('f_gitGo').onclick = (e) => { e.preventDefault(); cur.profileId = p.id; selectTab('git'); };
  const back = () => { editId = null; renderSettings(); };
  $('f_back').onclick = back; $('f_cancel').onclick = back;
  $('f_save').onclick = async () => {
    const r = await call('prof:save', { id: p.id, name: $('f_name').value, slackUrl: $('f_slack').value, gmail: $('f_gmail').value, trelloUrl: $('f_trello').value, discordUrl: $('f_discord').value,
      teams: $('f_teams').classList.contains('on'), teamsUrl: $('f_teamsUrl').value, startPages: $('f_start').value.split(/\n+/).map((x) => x.trim()).filter(Boolean),
      color: pickedColor('f_color'), notify: p.notify !== false, notifyApps: p.notifyApps || {}, logo });
    if ($('f_src') && $('f_dst') && $('f_src').value && $('f_dst').value && ($('f_src').value !== gp.srcAcc || $('f_dst').value !== gp.dstAcc)) {
      const g = await call('git:saveProfilePair', { profileId: r.id, srcAcc: $('f_src').value, dstAcc: $('f_dst').value }).catch(() => null);
      if (g && g.moved) toast(`Cặp nick mới áp dụng cho ${g.moved} dự án Git`);
    }
    toast('Đã lưu hồ sơ'); editId = null;
    if (isNew) { cur.profileId = r.id; cur.tab = 'slack'; panel = 'web'; }
    await refresh();
  };
  if (!isNew) $('f_del').onclick = async () => {
    if (!confirm(`Xoá hồ sơ "${p.name}"?`)) return;
    const wipe = confirm('Xoá luôn dữ liệu đăng nhập (Slack, Google, Trello…) của hồ sơ này trên máy?\n(OK = xoá, Cancel = giữ)');
    await call('prof:delete', { id: p.id, wipe }); editId = null; if (cur.profileId === p.id) cur.profileId = null; await refresh();
  };
}

function setNotif() {
  const cols = [['slack', 'Slack'], ['google', 'Gmail'], ['trello', 'Trello'], ['discord', 'Discord'], ...(anyTeams() ? [['teams', 'Teams']] : [])];
  $('setBody').innerHTML = `<h2>Thông báo</h2><div class="mute small" style="margin-bottom:10px">Bật = hiện thông báo của máy + chạy ngầm app đó để nhận tin (Slack/Trello/Discord/Teams mỗi app ~150–300 MB RAM). Gmail đếm thư qua feed, gần như không tốn RAM. Mọi tin vẫn gom vào Hộp thư chung.</div>
  <div class="sect" style="padding:6px 14px"><table class="ntable"><thead><tr><th>Hồ sơ</th><th>Báo tin</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
  ${S.profiles.map((p) => `<tr><td>${ava(p)} ${esc(p.name)}</td><td>${sw('', p.notify !== false, `data-n="${p.id}"`)}</td>${cols.map(([k]) => `<td>${k === 'teams' && !p.teams ? '<span class="na">—</span>' : sw('', notifyDefault(p, k), `data-n="${p.id}" data-k="${k}" ${p.notify === false ? 'disabled' : ''}`)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 2}" class="mute">Chưa có hồ sơ.</td></tr>`}
  </tbody></table></div>`;
  $('setBody').querySelectorAll('[data-n]').forEach((b) => {
    b.onclick = async () => { const on = !b.classList.contains('on'); await call('prof:notify', { id: b.dataset.n, app: b.dataset.k, on }); await refresh(); };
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
  <div class="toggle"><span>Tự chạy ngầm khi mở máy (để không lỡ tin)</span>${sw('s_login', S.settings.openAtLogin)}</div>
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
    [`${MOD} + Shift + E`, 'Dịch đoạn bôi đen sang tiếng Anh'], [`${MOD} + T`, 'Tab mới (trong Trình duyệt)'], [`${MOD} + W`, 'Đóng tab (trong Trình duyệt, trừ tab ghim)'], [`${MOD} + L`, 'Tới thanh địa chỉ (trong Trình duyệt)'], ['Esc', 'Đóng bảng / hộp lệnh']];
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
  ${usingAcc ? '' : `<div class="row"><input id="u_token" type="password" autocomplete="off" placeholder="${t.hasOwn ? 'đã lưu, dán token mới để thay' : 'github_pat_…'}" style="flex:1;width:auto"><button id="u_tsave">Lưu token</button>${t.hasOwn ? '<button class="err" id="u_tdel">Xoá</button>' : ''}</div>`}`;
}

function updDot() { const d = $('updDot'); if (d) d.classList.toggle('hidden', !(S && S.update && ['available', 'ready', 'needFull'].includes(S.update.state))); }

// ------------------------------------------------------------------ git
function accLabel(id) { const a = GS.accounts.find((x) => x.id === id); return a ? `${esc(a.label)} <span class="mute">(${esc(a.host)} / ${esc(a.user)})</span>` : '<span style="color:var(--err)">nick đã xoá</span>'; }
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

async function renderGit() {
  GS = await call('git:state');
  if (panel !== 'git') return;
  const pid = cur.profileId; const P = prof(pid);
  const accs = GS.accounts.filter((a) => a.profileId === pid);
  const others = GS.accounts.filter((a) => a.profileId !== pid);
  const pairs = GS.pairs.filter((x) => x.profileId === pid);
  const gp = (GS.profilePairs && GS.profilePairs[pid]) || {}; const hasGp = !!(gp.srcAcc && gp.dstAcc);
  const accOpts = (sel) => GS.accounts.map((a) => { const pr = prof(a.profileId); return `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.label)} (${esc(a.host)} / ${esc(a.user)})${pr && pr.id !== pid ? ' · ' + esc(pr.name) : ''}</option>`; }).join('');
  const busy = GS.task && !GS.task.done;
  const nick = (id) => { const a = GS.accounts.find((x) => x.id === id); return a ? `<span class="nick">⑂ ${esc(a.user)}</span>` : ''; };
  $('pGit').innerHTML = `<div class="head gitHead"><h1>Git</h1><span class="sub">Hồ sơ <b style="color:var(--ink)">${esc(P ? P.name : '')}</b> · đẩy code từ nick nguồn sang nick đích, không để lại dấu vết nguồn</span>${hasGp ? `<span class="grow"></span>${nick(gp.srcAcc)}<span>→</span>${nick(gp.dstAcc)}` : ''}</div><div class="pad">
  ${GS.gitVersion ? '' : '<div class="warnbox">Máy chưa có <b>Git</b>. Mac: chạy <span class="mono">xcode-select --install</span>. Windows: cài Git for Windows (git-scm.com) rồi mở lại app.</div>'}
  <div class="grid2"><div>
    <div class="card"><h2>Nick Git của hồ sơ này <span class="grow"></span><button class="pri sm" id="g_addAcc">+ Thêm nick</button></h2>
    ${accs.length ? accs.map((a) => `<div class="acc"><div class="row"><b>${esc(a.label)}</b><span class="badge">${a.auth === 'ssh' ? 'SSH key' : 'PAT'}</span>${statusBadge(a)}<span class="grow"></span>
      <button class="sm" data-verify="${a.id}">Kiểm tra</button><button class="sm" data-editacc="${a.id}">Sửa</button></div>
      <div class="mute small">${esc(a.host)} · ${esc(a.user)} · ${esc(a.email)}</div>
      ${a.status && !a.status.ok ? `<div class="small" style="color:var(--err)">${esc(a.status.msg)}</div>` : ''}
      ${a.auth === 'ssh' && a.pub ? `<details><summary class="small mute">Public key (dán lên trang SSH keys của nick)</summary><div class="pub mono">${esc(a.pub)}</div><button class="sm" data-copy="${esc(a.pub)}">Copy</button></details>` : ''}</div>`).join('') : '<div class="mute">Chưa có nick nào gắn với hồ sơ này.</div>'}
    ${others.length ? `<div class="mute small" style="margin-top:8px">Nick ở hồ sơ khác vẫn chọn được khi tạo cặp (${others.length} nick).</div>` : ''}</div>
    <div class="card"><h2>Nhật ký <span class="badge ${GS.task ? (GS.task.done ? (GS.task.ok ? 'b-ok' : 'b-err') : '') : ''}" id="g_state">${GS.task ? (GS.task.done ? (GS.task.ok ? 'xong' : 'lỗi') : 'đang chạy…') : 'chưa chạy'}</span><span class="grow"></span><button class="sm" id="g_clearLog">Xoá</button></h2><div id="log"></div></div>
  </div><div>
    <div class="card"><h2>Cặp nick của hồ sơ</h2>
      <div class="row"><div class="grow"><label>Nick nguồn (pull về)</label><select id="g_srcAcc"><option value="">— chọn —</option>${accOpts(gp.srcAcc)}</select></div><div class="arrow" style="align-self:flex-end;padding:0 6px 8px">➜</div>
      <div class="grow"><label>Nick đích (push lên, đứng tên commit)</label><select id="g_dstAcc"><option value="">— chọn —</option>${accOpts(gp.dstAcc)}</select></div></div>
      <div class="row" style="margin-top:8px"><span class="mute small grow">Mọi dự án của hồ sơ dùng cặp nick này. Commit đẩy lên chỉ đứng tên nick đích, không mang nhánh, mã commit, tên hay email nick nguồn.</span><button class="sm pri" id="g_savePair">Lưu cặp nick</button></div></div>
    <div class="card"><h2>Dự án (${pairs.length}) <span class="grow"></span><button class="pri sm" id="g_addPair" ${hasGp ? '' : 'disabled title="Chọn và lưu cặp nick trước"'}>+ Thêm dự án</button></h2>
    ${pairs.length ? pairs.map((p) => { const l = p.last || {}; const pr = GS.prepared[p.id]; const off = hasGp && (p.srcAcc !== gp.srcAcc || p.dstAcc !== gp.dstAcc); const h = p.history || []; return `<div class="pair"><div class="row"><span class="chip" style="background:${esc(p.color)}"></span><b>${esc(p.name)}</b>${off ? '<span class="badge b-err" title="Dự án này đang dùng nick khác với cặp nick của hồ sơ. Bấm Lưu cặp nick để áp dụng cho mọi dự án.">nick khác cặp</span>' : ''}<span class="grow"></span>
      <button class="sm" data-pull="${p.id}" ${busy ? 'disabled' : ''}>Pull</button><button class="sm pri" data-prep="${p.id}" ${busy ? 'disabled' : ''}>Pull + Push</button>${pr && !pr.noChange ? `<button class="sm ok" data-review="${p.id}">Xem & đẩy</button>` : ''}<button class="sm" data-hist="${p.id}">Lịch sử (${h.length})</button><button class="sm" data-editpair="${p.id}">Sửa</button></div>
      <div class="flow"><div class="side"><div class="mono">${esc(p.srcUrl)}</div></div><div class="arrow">➜</div><div class="side"><div class="mono">${esc(p.dstUrl)}</div></div></div>
      <div class="small mute">${branchDesc(p)} · mẫu commit "${esc(p.message)}"</div>
      <div class="small mute">${l.sha ? `Pull gần nhất: <b>${esc(l.branch)}</b> @ ${esc(l.sha.slice(0, 8))} (${new Date(l.pulledAt).toLocaleString()})` : 'Chưa pull lần nào.'}${h[0] ? ` · Đẩy gần nhất ${new Date(h[0].at).toLocaleString()}: "${esc(h[0].message.split('\n')[0].slice(0, 60))}"` : (l.pushedAt ? ` · Đẩy gần nhất ${new Date(l.pushedAt).toLocaleString()}` : '')}${l.pushedSha && l.sha && l.pushedSha !== l.sha ? ' · <b style="color:var(--warn)">nguồn có code mới chưa đẩy</b>' : ''}</div></div>`; }).join('') : `<div class="mute">${hasGp ? 'Chưa có dự án. Mỗi dự án = 1 repo nguồn + 1 repo đích, pull/push bằng cặp nick ở trên.' : 'Chọn cặp nick nguồn → đích ở trên, rồi thêm dự án.'}</div>`}</div>
  </div></div></div>`;
  $('g_addAcc').onclick = () => accountForm(null);
  $('g_addPair').onclick = () => pairForm(null);
  $('g_savePair').onclick = async () => {
    const r = await call('git:saveProfilePair', { profileId: pid, srcAcc: $('g_srcAcc').value, dstAcc: $('g_dstAcc').value });
    toast(r.moved ? `Đã lưu cặp nick, áp dụng cho ${r.moved} dự án` : 'Đã lưu cặp nick'); renderGit();
  };
  document.querySelectorAll('[data-hist]').forEach((b) => { b.onclick = () => showHistory(GS.pairs.find((a) => a.id === b.dataset.hist)); });
  $('g_clearLog').onclick = async () => { await call('git:clearLog'); $('log').innerHTML = ''; };
  document.querySelectorAll('[data-verify]').forEach((b) => { b.onclick = async () => { b.disabled = true; const r = await call('git:verify', { id: b.dataset.verify }); toast(r.ok ? `Đúng nick: ${r.who}` : r.msg, !r.ok); renderGit(); }; });
  document.querySelectorAll('[data-editacc]').forEach((b) => { b.onclick = () => accountForm(GS.accounts.find((a) => a.id === b.dataset.editacc)); });
  document.querySelectorAll('[data-editpair]').forEach((b) => { b.onclick = () => pairForm(GS.pairs.find((a) => a.id === b.dataset.editpair)); });
  document.querySelectorAll('[data-pull]').forEach((b) => { b.onclick = () => runGit(b.dataset.pull, 'pull'); });
  document.querySelectorAll('[data-prep]').forEach((b) => { b.onclick = () => runGit(b.dataset.prep, 'prepare'); });
  document.querySelectorAll('[data-review]').forEach((b) => { b.onclick = () => showConfirm(GS.prepared[b.dataset.review]); });
  document.querySelectorAll('[data-copy]').forEach((b) => { b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('Đã copy public key'); }; });
  const lg = await call('git:log', { all: true });
  lg.lines.forEach(addLine);
}

function addLine(l) {
  const box = $('log'); if (!box) return;
  const d = document.createElement('div'); d.className = 'k-' + l.k; d.textContent = `${l.t}  ${l.m}`; box.appendChild(d); box.scrollTop = box.scrollHeight;
}

async function runGit(pairId, kind) {
  await call('git:run', { pairId, kind });
  if (panel === 'git') renderGit();
}

function accountForm(a) {
  a = a || { auth: 'pat', profileId: cur.profileId };
  openModal(`<h3>${a.id ? 'Sửa nick Git' : 'Thêm nick Git'}</h3>
  <label>Tên gợi nhớ</label><input id="a_label" value="${esc(a.label || '')}" placeholder="Github cá nhân / Gitlab công ty">
  <div class="row"><div class="grow"><label>Máy chủ</label><input id="a_host" value="${esc(a.host || 'github.com')}" placeholder="github.com / gitlab.com / gitlab.congty.vn"></div>
  <div class="grow"><label>Username</label><input id="a_user" value="${esc(a.user || '')}"></div></div>
  <label>Email (đứng tên commit khi nick này là nick ĐÍCH)</label><input id="a_email" value="${esc(a.email || '')}">
  <label>Cách đăng nhập</label>${seg('a_auth', [['pat', '🔑 Token (PAT)'], ['ssh', '🗝️ SSH key']], a.auth)}
  <div id="a_patBox"><label>Personal Access Token ${a.hasToken ? '<span class="badge b-ok">đã lưu, để trống = giữ</span>' : ''}</label><input id="a_token" type="password" placeholder="ghp_… / glpat-…">
    <div class="mute small">Quyền tối thiểu: GitHub fine-grained → Contents (Read, hoặc Read and write cho nick đích), chỉ chọn repo cần. GitLab → read_repository (+ write_repository cho nick đích) + read_user. Token cất trong kho bảo mật của máy (Keychain / DPAPI), không ghi ra file.</div></div>
  <div id="a_sshBox"><label>SSH key</label><div class="row"><span class="mono grow" id="a_keyPath">${esc(a.keyPath || 'Tự tạo key riêng cho nick này (khuyên dùng)')}</span><button class="sm" id="a_pick">Chọn key có sẵn…</button></div>
    <div class="mute small">Lưu xong, app hiện public key để dán lên trang SSH keys của nick. Key chỉ dùng cho nick này, không đụng ~/.ssh/config.</div></div>
  <div class="row" style="margin-top:16px">${a.id ? '<button class="err" id="a_del">Xoá nick</button>' : ''}<span class="grow"></span><button id="a_cancel">Huỷ</button><button class="pri" id="a_save">Lưu</button></div>`);
  let keyPath = a.keyPath || '';
  const swa = () => { const ssh = segVal('a_auth') === 'ssh'; $('a_patBox').classList.toggle('hidden', ssh); $('a_sshBox').classList.toggle('hidden', !ssh); };
  $('a_auth').addEventListener('change', swa); swa();
  $('a_pick').onclick = async () => { const k = await call('git:chooseKey'); if (k) { keyPath = k; $('a_keyPath').textContent = k; } };
  $('a_cancel').onclick = closeModal;
  $('a_save').onclick = async () => {
    const r = await call('git:saveAccount', { id: a.id, profileId: a.profileId || cur.profileId, label: $('a_label').value, host: $('a_host').value, user: $('a_user').value, email: $('a_email').value, auth: segVal('a_auth'), token: $('a_token').value, keyPath });
    closeModal(); toast('Đã lưu nick'); await renderGit();
    if (r.pub) {
      openModal(`<h3>Dán public key này lên nick</h3><div class="mute small">GitHub: Settings → SSH and GPG keys → New SSH key. GitLab: Preferences → SSH Keys.</div><div class="pub mono">${esc(r.pub)}</div><div class="row" style="margin-top:12px"><span class="grow"></span><button id="k_copy">Copy</button><button class="pri" id="k_ok">Xong, kiểm tra nick</button></div>`);
      $('k_copy').onclick = () => { navigator.clipboard.writeText(r.pub); toast('Đã copy'); };
      $('k_ok').onclick = async () => { closeModal(); const v = await call('git:verify', { id: r.id }); toast(v.ok ? `Đúng nick: ${v.who}` : v.msg, !v.ok); renderGit(); };
    }
  };
  if (a.id) $('a_del').onclick = async () => { if (!confirm(`Xoá nick "${a.label}"?`)) return; await call('git:deleteAccount', { id: a.id }); closeModal(); renderGit(); };
}

function pairForm(p) {
  p = p || { srcMode: 'newest', dstMode: 'same', message: 'Cập nhật {branch} {date}', color: COLORS[5], profileId: cur.profileId };
  const gp = (GS.profilePairs && GS.profilePairs[p.profileId || cur.profileId]) || {};
  openModal(`<h3>${p.id ? 'Sửa dự án' : 'Dự án mới'}</h3>
  <div class="mute small">Pull/push bằng cặp nick của hồ sơ: <b>${accLabel(gp.srcAcc)}</b> ➜ <b>${accLabel(gp.dstAcc)}</b></div>
  <label>Tên dự án</label><input id="p_name" value="${esc(p.name || '')}" placeholder="Screw Bubble → repo công ty">
  <label>Màu</label>${colorPicker('p_color', p.color)}
  <div class="card" style="margin-top:12px"><h2>Nguồn (pull về)</h2>
    <label>Repo nguồn</label><input id="p_srcUrl" value="${esc(p.srcUrl || '')}" placeholder="https://github.com/ten/repo hoặc git@github.com:ten/repo.git">
    <label>Lấy nhánh nào</label>${seg('p_srcMode', [['newest', 'Mới nhất (tự động)'], ['fixed', 'Cố định'], ['pattern', 'Mới nhất theo mẫu']], p.srcMode)}
    <input id="p_srcBranch" value="${esc(p.srcBranch || '')}" placeholder="main  hoặc  release/*" style="margin-top:6px"></div>
  <div class="card"><h2>Đích (push lên)</h2>
    <label>Repo đích</label><input id="p_dstUrl" value="${esc(p.dstUrl || '')}" placeholder="https://gitlab.congty.vn/team/repo">
    <label>Đẩy vào nhánh</label>${seg('p_dstMode', [['same', 'Trùng tên nhánh nguồn'], ['fixed', 'Nhánh cố định'], ['prefix', 'Thêm tiền tố']], p.dstMode)}
    <input id="p_dstBranch" value="${esc(p.dstBranch || '')}" placeholder="main  hoặc tiền tố  sync/" style="margin-top:6px">
    <label>Nội dung commit</label><input id="p_msg" value="${esc(p.message || '')}"><div class="mute small">Mẫu điền sẵn khi đẩy (vẫn sửa được ở bước xác nhận). Biến: {branch} = nhánh đích, {date} = ngày đẩy. Không có biến nào lấy thông tin nguồn.</div></div>
  <div class="row" style="margin-top:12px">${p.id ? '<button class="err" id="p_del">Xoá dự án</button>' : ''}<span class="grow"></span><button id="p_cancel">Huỷ</button><button class="pri" id="p_save">Lưu</button></div>`);
  const upd = () => { $('p_srcBranch').classList.toggle('hidden', segVal('p_srcMode') === 'newest'); $('p_dstBranch').classList.toggle('hidden', segVal('p_dstMode') === 'same'); };
  $('p_srcMode').addEventListener('change', upd); $('p_dstMode').addEventListener('change', upd); upd();
  $('p_cancel').onclick = closeModal;
  $('p_save').onclick = async () => {
    await call('git:savePair', { id: p.id, profileId: p.profileId || cur.profileId, name: $('p_name').value, color: pickedColor('p_color'), srcAcc: gp.srcAcc, srcUrl: $('p_srcUrl').value, srcMode: segVal('p_srcMode'), srcBranch: $('p_srcBranch').value, dstAcc: gp.dstAcc, dstUrl: $('p_dstUrl').value, dstMode: segVal('p_dstMode'), dstBranch: $('p_dstBranch').value, message: $('p_msg').value });
    closeModal(); toast('Đã lưu dự án'); renderGit();
  };
  if (p.id) $('p_del').onclick = async () => { if (!confirm(`Xoá dự án "${p.name}"?`)) return; await call('git:deletePair', { id: p.id }); closeModal(); renderGit(); };
}

function showConfirm(pr) {
  if (!pr) return;
  openModal(`<h3>Xác nhận đẩy lên repo đích</h3>
  ${pr.noChange ? '<div class="warnbox">Repo đích đã giống hệt code nguồn, không có gì để đẩy.</div>' : ''}
  <div class="kv"><div>Nick đích</div><div><b>${esc(pr.dstUser)}</b> · ${esc(pr.dstHost)} ✓ đã kiểm tra</div>
  <div>Repo đích</div><div class="mono">${esc(pr.dstUrl)}</div><div>Nhánh đích</div><div><b>${esc(pr.dstBranch)}</b>${pr.newBranch ? ' (nhánh mới)' : ''}</div>
  <div>Code lấy từ</div><div>nhánh <b>${esc(pr.srcBranch)}</b> @ ${esc(pr.sha.slice(0, 8))} (${esc(String(pr.srcDate).slice(0, 16))})</div>
  <div>Đứng tên</div><div><b>${esc(pr.dstUser)} &lt;${esc(pr.dstEmail)}&gt;</b></div>
  <div>Thay đổi</div><div><b>${esc(pr.stat || '—')}</b> (${pr.fileCount} file)</div></div>
  ${pr.noChange ? '' : `<label>Nội dung commit (sửa được trước khi đẩy)</label><textarea id="c_msg" rows="3" spellcheck="false">${esc(pr.message)}</textarea>`}
  ${pr.lfs ? '<div class="warnbox">Repo nguồn dùng Git LFS: chỉ chép file con trỏ LFS, file lớn sẽ không có trên repo đích.</div>' : ''}
  <div class="mute small">Commit chỉ đứng tên nick đích, không mang lịch sử, nhánh, mã commit, tên hay email nick nguồn. Nội dung commit có dấu vết nguồn sẽ bị chặn. Toàn bộ file trên nhánh đích được thay bằng code nguồn. Không bao giờ ghi đè (force push).</div>
  ${pr.files && pr.files.length ? `<div class="files mono">${pr.files.map(esc).join('<br>')}${pr.fileCount > pr.files.length ? '<br>…' : ''}</div>` : ''}
  <div class="row" style="margin-top:14px"><span class="grow"></span><button id="c_cancel">Huỷ</button>${pr.noChange ? '' : '<button class="ok" id="c_push">Đẩy lên</button>'}</div>`);
  $('c_cancel').onclick = async () => { closeModal(); await call('git:cancel', { pairId: pr.pairId }); if (panel === 'git') renderGit(); };
  if (!pr.noChange) $('c_push').onclick = async () => {
    const message = $('c_msg').value.trim();
    if (!message) { toast('Nội dung commit không được để trống.', true); $('c_msg').focus(); return; }
    closeModal(); await call('git:push', { pairId: pr.pairId, message }); if (panel === 'git') renderGit();
  };
}

function showHistory(p) {
  if (!p) return;
  const h = p.history || [];
  openModal(`<h3>Lịch sử đẩy: ${esc(p.name)}</h3><div class="mute small mono">${esc(p.dstUrl)}</div>
  ${h.length ? `<div class="files" style="max-height:50vh">${h.map((x, i) => `<div class="pair"><div class="row"><b>${new Date(x.at).toLocaleString()}</b><span class="badge">${esc(x.branch)}</span><span class="mono small">${esc((x.commit || '').slice(0, 10))}</span><span class="grow"></span><button class="sm" data-hcopy="${i}">Copy nội dung</button></div><div style="white-space:pre-wrap">${esc(x.message)}</div><div class="small mute">${x.files || 0} file thay đổi</div></div>`).join('')}</div>` : '<div class="mute">Chưa đẩy lần nào (lịch sử có từ bản 2.8).</div>'}
  <div class="row" style="margin-top:12px"><span class="grow"></span><button id="h_close">Đóng</button></div>`);
  $('h_close').onclick = closeModal;
  document.querySelectorAll('[data-hcopy]').forEach((b) => { b.onclick = () => { navigator.clipboard.writeText(h[+b.dataset.hcopy].message); toast('Đã copy nội dung commit'); }; });
}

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
  <button id="tr_close">Đóng</button>${t.state === 'done' ? `<button id="tr_copy">Copy</button>${t.editable ? '<button class="pri" id="tr_rep">Thay bằng bản dịch</button>' : ''}` : ''}</div>`);
  $('tr_close').onclick = closeModal;
  $('tr_swap').onclick = () => call('tr:again', { to: t.to === 'en' ? 'vi' : 'en' });
  if (t.state === 'done') {
    $('tr_copy').onclick = () => { navigator.clipboard.writeText(t.text); toast('Đã copy bản dịch'); };
    if (t.editable) $('tr_rep').onclick = async () => { await closeModal(); await call('tr:replace', { text: t.text }); toast('Đã thay vào ô soạn'); };
  }
}

// ------------------------------------------------------------------ quản lý dự án (2.6.0; bảng kanban ở bước sau)
const PJ_STATUS = { doing: 'Đang làm', waiting: 'Chờ', paused: 'Tạm dừng', done: 'Xong' };
let pjFilter = 'open';
function dueState(due) {
  if (!due) return '';
  const d = new Date(due + 'T23:59:59'); const days = Math.ceil((d - Date.now()) / 86400000);
  return days < 0 ? 'late' : days <= 3 ? 'soon' : '';
}
function dueText(due) {
  if (!due) return '';
  const days = Math.ceil((new Date(due + 'T23:59:59') - Date.now()) / 86400000);
  const [y, m, d] = due.split('-'); const s = `${d}/${m}/${y}`;
  return days < 0 ? `${s} · trễ ${-days} ngày` : days === 0 ? `${s} · hôm nay` : days <= 3 ? `${s} · còn ${days} ngày` : s;
}
function miniAva(p) { return `<span title="${esc(p.name)}" style="background:${p.logo ? 'var(--panel)' : esc(p.color)}">${p.logo ? `<img class="logo" src="${esc(p.logo)}" alt="">` : esc(initials(p.name))}</span>`; }
function renderProjects() {
  const all = (S.projects || []).slice().sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.due || '9999').localeCompare(b.due || '9999') || b.updatedAt - a.updatedAt);
  const list = all.filter((x) => pjFilter === 'all' || (pjFilter === 'open' ? x.status !== 'done' : x.status === 'done'));
  const cards = list.map((x) => {
    const ds = x.status !== 'done' ? dueState(x.due) : ''; const tasks = x.tasks || []; const done = tasks.filter((t) => t.done).length;
    const profs = (x.profileIds || []).map(prof).filter(Boolean);
    return `<div class="pj" data-id="${x.id}" tabindex="0" role="button" aria-label="${esc(x.name)}">
      <div class="row"><h4 class="grow">${esc(x.name)}</h4><span class="pchip ${x.status}">${PJ_STATUS[x.status] || ''}</span></div>
      <div class="mute small">${x.owner ? '👤 ' + esc(x.owner) + ' · ' : ''}${x.due ? `<span class="pchip ${ds === 'late' ? 'late' : ds === 'soon' ? 'waiting' : ''}">⏰ ${esc(dueText(x.due))}</span>` : 'Chưa đặt hạn'}</div>
      <div class="pbar" title="${x.progress}%"><i style="width:${x.progress}%"></i></div>
      <div class="row small mute"><span>${x.progress}%${tasks.length ? ` · ${done}/${tasks.length} việc` : ''}</span><span class="grow"></span><div class="pjAvas">${profs.map(miniAva).join('')}</div></div>
    </div>`; }).join('');
  $('pProj').innerHTML = `<div class="pjHead"><h1 class="grow">Dự án</h1>
    ${seg('pj_filter', [['open', 'Đang theo dõi'], ['done', 'Đã xong'], ['all', 'Tất cả']], pjFilter)}
    <span class="mute small" id="pj_last">${S.projSync && S.projSync.lastSync ? 'Đồng bộ lúc ' + new Date(S.projSync.lastSync).toLocaleString('vi-VN') : S.projSync && S.projSync.url ? 'Chưa đồng bộ lần nào' : 'Chỉ lưu trên máy này'}</span>
    <button id="pj_sync" title="Kéo bản mới từ repo, gộp với máy này rồi đẩy lên">⟳ Đồng bộ</button><button class="ghost" id="pj_scfg" title="Cài đặt đồng bộ (repo + nick Git)" aria-label="Cài đặt đồng bộ">⚙</button>
    <button class="pri" id="pj_new">${GI.plus} Dự án</button></div>
    ${cards ? `<div class="pjGrid">${cards}</div>` : `<div class="empty"><p class="mute">${all.length ? 'Không có dự án nào trong mục này.' : 'Chưa có dự án. Tạo dự án và gắn với hồ sơ để mở nhanh Slack / Trello / Discord / Git của dự án.'}</p></div>`}`;
  $('pj_new').onclick = () => projectForm(null);
  $('pj_scfg').onclick = () => syncForm();
  $('pj_sync').onclick = async () => {
    if (!S.projSync || !S.projSync.url) return syncForm();
    const b = $('pj_sync'); b.disabled = true; b.textContent = '⟳ Đang đồng bộ…';
    try { const r = await call('proj:sync'); toast(`Đã đồng bộ ${r.count} dự án${r.pushed ? ' (đã đẩy lên)' : ''} ✓`); await refresh(); }
    catch (_) { /* call() đã báo lỗi */ } finally { if ($('pj_sync')) { $('pj_sync').disabled = false; $('pj_sync').textContent = '⟳ Đồng bộ'; } }
  };
  $('pj_filter').addEventListener('change', () => { pjFilter = segVal('pj_filter'); renderProjects(); });
  document.querySelectorAll('#pProj .pj').forEach((c) => {
    const open = () => projectForm((S.projects || []).find((x) => x.id === c.dataset.id));
    c.onclick = open; c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  });
}
async function syncForm() {
  GS = await call('git:state');
  const c = S.projSync || {};
  const accs = GS.accounts.map((a) => `<option value="${a.id}" ${a.id === c.accId ? 'selected' : ''}>${esc(a.label)} (${esc(a.host)} / ${esc(a.user)})</option>`).join('');
  openModal(`<h3>Đồng bộ dự án giữa các máy</h3>
  <div class="mute small">Dự án được lưu thành file <b>projects.json</b> trong một repo Git riêng (nên để <b>private</b>). Máy nào cùng trỏ vào repo này, bấm Đồng bộ là thấy giống nhau. Hai máy sửa cùng một dự án thì bản sửa sau cùng được giữ.</div>
  <label>Nick Git dùng để đọc / ghi repo</label><select id="s_acc"><option value="">— chọn —</option>${accs}</select>
  ${GS.accounts.length ? '' : '<div class="warnbox small">Chưa có nick Git nào. Vào Git của một hồ sơ để thêm nick (token hoặc SSH key) trước.</div>'}
  <label>Repo (tạo sẵn một repo trống, private)</label><input id="s_url" value="${esc(c.url || '')}" placeholder="https://github.com/ten/tom-projects">
  <label>Nhánh</label><input id="s_branch" value="${esc(c.branch || 'main')}">
  <div class="row" style="margin-top:16px"><span class="grow"></span><button id="s_cancel">Huỷ</button><button class="pri" id="s_save">Lưu & đồng bộ ngay</button></div>`);
  $('s_cancel').onclick = closeModal;
  $('s_save').onclick = async () => {
    await call('proj:syncCfg', { accId: $('s_acc').value, url: $('s_url').value, branch: $('s_branch').value });
    closeModal(); await refresh();
    try { const r = await call('proj:sync'); toast(`Đã đồng bộ ${r.count} dự án ✓`); await refresh(); } catch (_) { /* đã báo */ }
  };
}
function projectForm(x) {
  x = x || { status: 'doing', progress: 0, profileIds: cur.profileId ? [cur.profileId] : [], tasks: [] };
  let tasks = (x.tasks || []).map((t) => ({ ...t }));
  const tHtml = () => tasks.map((t, i) => `<div class="titem ${t.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''}><span class="t">${esc(t.text)}</span><button class="sm ghost" data-del="${i}" title="Xoá việc">✕</button></div>`).join('');
  const linked = (x.profileIds || []).map(prof).filter(Boolean);
  openModal(`<h3>${x.id ? 'Sửa dự án' : 'Dự án mới'}</h3>
  <label>Tên dự án</label><input id="j_name" value="${esc(x.name || '')}" placeholder="Ride a Pet · bản 1.2">
  <label>Trạng thái</label>${seg('j_status', Object.entries(PJ_STATUS), x.status)}
  <div class="row" style="gap:10px"><div class="grow"><label>Hạn chót</label><input type="date" id="j_due" value="${esc(x.due || '')}"></div>
  <div class="grow"><label>Người phụ trách</label><input id="j_owner" value="${esc(x.owner || '')}" placeholder="Tên"></div></div>
  <label>Tiến độ: <b id="j_pv">${x.progress || 0}%</b></label><input type="range" id="j_prog" min="0" max="100" step="5" value="${x.progress || 0}">
  <label>Gắn với hồ sơ</label><div class="pchk">${S.profiles.map((p) => `<label><input type="checkbox" class="j_prof" value="${p.id}" ${(x.profileIds || []).includes(p.id) ? 'checked' : ''}>${esc(p.name)}</label>`).join('') || '<span class="mute small">Chưa có hồ sơ nào.</span>'}</div>
  ${linked.length ? `<label>Mở nhanh</label><div class="plinks">${linked.map((p) => ['slack', 'trello', 'discord', 'git'].map((k) => `<button class="sm" data-go="${p.id}|${k}">${esc(p.name)} · ${SVC[k].n}</button>`).join('')).join('')}</div>` : ''}
  <label>Link tài liệu (tuỳ chọn)</label><input id="j_link" value="${esc(x.link || '')}" placeholder="https://… (GDD, sheet, board)">
  <label>Việc cần làm</label><div class="tlist" id="j_tasks">${tHtml()}</div>
  <div class="row" style="margin-top:6px"><input id="j_newt" placeholder="Thêm việc rồi Enter" style="flex:1;width:auto"><button id="j_addt">Thêm</button></div>
  <label>Ghi chú</label><textarea id="j_note" rows="3">${esc(x.note || '')}</textarea>
  <div class="row" style="margin-top:16px">${x.id ? '<button class="err" id="j_del">Xoá dự án</button>' : ''}${x.link ? '<button class="ghost" id="j_open">Mở link ↗</button>' : ''}<span class="grow"></span><button id="j_cancel">Huỷ</button><button class="pri" id="j_save">Lưu</button></div>`);
  const redrawTasks = () => { $('j_tasks').innerHTML = tHtml(); };
  $('j_tasks').addEventListener('change', (e) => { const i = e.target.dataset.i; if (i != null) { tasks[i].done = e.target.checked; redrawTasks(); } });
  $('j_tasks').addEventListener('click', (e) => { const i = e.target.dataset.del; if (i != null) { tasks.splice(+i, 1); redrawTasks(); } });
  const addT = () => { const v = $('j_newt').value.trim(); if (!v) return; tasks.push({ text: v, done: false }); $('j_newt').value = ''; redrawTasks(); $('j_newt').focus(); };
  $('j_addt').onclick = addT; $('j_newt').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addT(); } };
  $('j_prog').oninput = () => { $('j_pv').textContent = $('j_prog').value + '%'; };
  document.querySelectorAll('#modalBox [data-go]').forEach((b) => { b.onclick = async () => { const [pid, k] = b.dataset.go.split('|'); await closeModal(); cur.profileId = pid; selectTab(k); }; });
  if ($('j_open')) $('j_open').onclick = () => mt.call('app:openExternal', { url: x.link });
  $('j_cancel').onclick = closeModal;
  $('j_save').onclick = async () => {
    await call('proj:save', { id: x.id, name: $('j_name').value, status: segVal('j_status'), due: $('j_due').value, owner: $('j_owner').value, progress: +$('j_prog').value,
      profileIds: [...document.querySelectorAll('.j_prof:checked')].map((c) => c.value), link: $('j_link').value, note: $('j_note').value, tasks });
    closeModal(); await refresh(); toast('Đã lưu dự án');
  };
  if (x.id) $('j_del').onclick = async () => { if (!confirm(`Xoá dự án "${x.name}"?`)) return; await call('proj:delete', { id: x.id }); closeModal(); await refresh(); };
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
  (S.projects || []).forEach((x) => items.push({ l: 'Dự án · ' + x.name, k: PJ_STATUS[x.status] || '', ic: 'projects', a: () => { go('projects'); projectForm(x); } }));
  ((GS && GS.pairs) || []).forEach((x) => { const p = prof(x.profileId); if (p) items.push({ l: `Đẩy Git · ${x.name}`, k: p.name, ic: 'git', a: () => { cur.profileId = p.id; selectTab('git'); runGit(x.id, 'prepare').catch(() => {}); toast(`Đang pull ${x.name}… xong sẽ hiện bảng xác nhận đẩy`); } }); });
  items.push({ l: 'Hộp thư chung', k: 'Đi tới', ic: 'inbox', a: () => go('inbox') });
  items.push({ l: 'Dự án', k: 'Đi tới', ic: 'projects', a: () => go('projects') });
  SET_TABS.forEach(([t, n]) => items.push({ l: `Cài đặt › ${n}`, k: 'Đi tới', ic: 'settings', a: () => { panel = 'settings'; setTab = t; editId = null; render(); } }));
  items.push({ l: 'Thêm hồ sơ', k: 'Lệnh', ic: 'settings', a: () => profileForm(null) });
  items.push({ l: 'Đổi giao diện sáng / tối', k: 'Lệnh', ic: null, t: '◐', a: () => toggleTheme() });
  items.push({ l: 'Kiểm tra cập nhật', k: 'Lệnh', ic: 'settings', a: () => { panel = 'settings'; setTab = 'upd'; render(); call('upd:check').catch(() => {}); } });
  return items;
}
function renderPal() {
  const q = $('palIn').value;
  pal = palItems().map((it) => ({ it, s: fuzzyScore(it.l, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 14).map((x) => x.it);
  palSel = Math.min(palSel, Math.max(0, pal.length - 1));
  $('palRes').innerHTML = pal.map((i, ix) => `<div class="pr ${ix === palSel ? 'sel' : ''}" data-i="${ix}" role="option" aria-selected="${ix === palSel}">${i.p ? ava(i.p) : i.ic ? icon(i.ic) : `<span class="ico" style="background:var(--gear)">${i.t || '•'}</span>`}<span class="l">${esc(i.l)}</span><span class="k">${esc(i.k)}</span></div>`).join('') || '<div class="mute" style="padding:12px">Không thấy gì khớp.</div>';
  const sel = $('palRes').querySelector('.pr.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' });
}
async function openPal() {
  closeAcct();
  $('palette').classList.remove('hidden'); $('palIn').value = ''; palSel = 0; renderPal(); syncPeek();
  setTimeout(() => $('palIn').focus(), 10);
  try { GS = await call('git:state'); if (!$('palette').classList.contains('hidden')) renderPal(); } catch (_) { /* không có git: bỏ mục Git */ }
}
function closePal() { if ($('palette').classList.contains('hidden')) return; $('palette').classList.add('hidden'); syncPeek(); }
function runPal(i) { const it = pal[i]; if (!it) return; closePal(); it.a(); }
$('palIn').addEventListener('input', () => { palSel = 0; renderPal(); });
$('palIn').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palSel + 1, pal.length - 1); renderPal(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(palSel - 1, 0); renderPal(); }
  if (e.key === 'Enter') { e.preventDefault(); runPal(palSel); }
});
$('palRes').addEventListener('click', (e) => { const r = e.target.closest('.pr'); if (r) runPal(+r.dataset.i); });

// ------------------------------------------------------------------ events from main
mt.on('ui:select', (id) => { cur.profileId = id; if (panel !== 'git') panel = 'web'; refresh(); });
mt.on('ui:tab', (t) => { cur.tab = t === 'google' || t === 'web' ? 'browser' : t; panel = t === 'git' ? 'git' : 'web'; if (S) render(); });
mt.on('ui:badges', (b) => {
  if (!S) return; S.badges = b.badges || {}; S.news = b.news; S.inbox = b.inbox || 0;
  renderRail(); renderAcct();
  if (panel === 'web') renderWeb(); else if (panel === 'inbox') renderInbox();
  if (!$('acctPop').classList.contains('hidden')) $('acctPop').querySelectorAll('.prow[data-p]').forEach((r) => { const p = prof(r.dataset.p); const c = r.querySelector('.c'); if (p && c) c.textContent = profileDetail(p) || 'Không có tin mới'; });
});
mt.on('ui:browser', (b) => { if (!S || !b) return; S.browser = { ...(S.browser || {}), [b.profileId]: b }; if (panel === 'web' && cur.tab === 'browser' && b.profileId === cur.profileId) renderWeb(); });
mt.on('ui:popped', (l) => { if (!S) return; S.popped = l || []; if (panel === 'web') renderWeb(); });
mt.on('ui:key', (k) => {
  if (!S || !k) return;
  if (k.k === 'profile') { const p = S.profiles[k.n - 1]; if (p) { selectProfile(p.id); toast('Đã đổi sang ' + p.name); } }
  if (k.k === 'tab-t') newTab();
  if (k.k === 'tab-l' && $('addr')) $('addr').focus();
  if (k.k === 'tab-w') { const b = S.browser[cur.profileId]; const t = b && b.tabs.find((x) => x.id === b.active); if (t && !t.pinned) call('br:close', { profileId: cur.profileId, id: t.id }).catch(() => {}); }
});
// có lớp đè lên trang web: main gửi ảnh chụp trang để hiện đúng chỗ cũ (web view tạm gỡ ra, trang không bị co giãn)
mt.on('ui:freeze', (f) => {
  const im = $('frozen');
  if (!f) { im.classList.add('hidden'); im.removeAttribute('src'); return; }
  const b = f.bounds; Object.assign(im.style, { left: b.x + 'px', top: b.y + 'px', width: b.width + 'px', height: b.height + 'px' });
  im.src = f.src; im.classList.remove('hidden');
});
mt.on('ui:event', () => { if (panel === 'inbox') renderInbox(); });
mt.on('ui:viewState', (v) => {
  VS[v.profileId + '|' + v.slot] = v;
  if (v.profileId === cur.profileId && panel === 'web' && slotNow(prof(cur.profileId)) === v.slot) showViewState();
});
mt.on('git:task', (t) => { logId = t.id; const st = $('g_state'); if (st) { st.className = 'badge'; st.textContent = 'đang chạy…'; } });
mt.on('git:line', addLine);
mt.on('ui:translate', showTranslate);
mt.on('ui:update', (u) => {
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
mt.on('git:done', async (d) => {
  if (panel === 'git') await renderGit();
  if (d.kind === 'prepare' && d.ok && d.prepared) showConfirm(d.prepared);
  if (d.kind === 'push' && d.ok) toast('Đã đẩy lên repo đích ✓');
  if (!d.ok) toast('Việc Git bị lỗi, xem Nhật ký', true);
});

// ------------------------------------------------------------------ wiring
$('rail').addEventListener('click', (e) => { const b = e.target.closest('.svc'); if (!b) return; closeAll(); const k = b.dataset.s; if (k === 'settings') editId = null; go(k); });
$('acctBtn').onclick = () => ($('acctPop').classList.contains('hidden') ? openAcct() : closeAcct());
$('openPal').onclick = () => openPal();
$('themeBtn').onclick = () => toggleTheme();
$('extBtn').onclick = () => mt.call('app:nav', { profileId: cur.profileId, kind: cur.tab, action: 'external' });
$('emptyAdd').onclick = () => profileForm(null);
$('scrim').addEventListener('mousedown', () => closeAll());
$('modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
if (IS_MAC) $('palKey').textContent = '⌘';
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    if (!$('palette').classList.contains('hidden') || !$('acctPop').classList.contains('hidden') || document.querySelector('.tabMenu')) { closeAll(); return; }
    if (!$('modal').classList.contains('hidden')) { closeModal(); return; }
  }
  if (!S || !mod || e.altKey) return;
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
