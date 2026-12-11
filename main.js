'use strict';
// Tom Multitask 3 (MetaTools) — one desktop app (macOS / Windows): many profiles, each with its own Slack, Discord,
// mini browser (Drive + Gmail + any tab), Trello, Teams and a git nick pair (pull newest branch -> push one snapshot commit,
// no personal history). 3.0: left rail = services, account switcher on top, global inbox, Ctrl/Cmd+K palette, pop-out windows.
const { app, BrowserWindow, WebContentsView, ipcMain, Tray, Menu, Notification, nativeImage, nativeTheme, shell, session, dialog, safeStorage, screen, powerMonitor, systemPreferences } = require('electron');
const path = require('path');
const fs = require('fs');
const Store = require('./lib/store');
const G = require('./lib/git');
const B = require('./lib/browser');
const { translate, webUrl: trWebUrl, get: trNodeGet } = require('./lib/translate');
const U = require('./lib/updater');
const PS = require('./lib/projsync');
const GA = require('./lib/gitacc');
const V = require('./lib/vault');
const VG = require('./lib/vaultgit');
const WC = require('./lib/webclip');

// 3.0 layout (must match ui/style.css): service rail on the left, title bar on top, then the service bar (+ tab strip for the browser)
const RAIL = 76;
const TOPBAR = 44;
const WEBBAR = 40;
const TABSTRIP = 36;
const POPBAR = 40;         // header of a pop-out window
const IS_MAC = process.platform === 'darwin';
// 2.5.0: tên hiển thị đổi thành "Tom Multitask"; productName trong package.json vẫn là MetaTools để thư mục dữ liệu
// (hồ sơ, phiên đăng nhập, khoá mã hoá, bản cập nhật) giữ nguyên chỗ cũ trên máy đã cài
const APP_NAME = 'Tom Multitask';
const START_HIDDEN = process.argv.includes('--hidden');

// bootstrap.js (packaged entry) already took the single-instance lock and chose bundled code vs a downloaded payload
const BOOT = global.__mtBoot || { shellVersion: app.getVersion(), version: app.getVersion(), payload: null, trial: false, markGood: () => false };
if (process.env.METATOOLS_USERDATA) app.setPath('userData', process.env.METATOOLS_USERDATA);   // tests / portable use
if (!global.__mtBoot && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null;
let tray = null;
let store = null;
let quitting = false;
let flushed = false;
// profileId -> { slot: WebContentsView }. slot = service kind (slack, discord, trello, teams) or 'tab:<id>' (a browser tab)
const views = {};
const unread = {};         // 2.7.0: profileId -> { slack, google, trello, discord, teams: number | '•' } (google = Gmail, đọc từ tiêu đề trang / feed)
const events = [];         // notification feed (3.0: Hộp thư chung): { id, p: profileId, k: kind, t, b, at, read }
let evSeq = 0;
// 3.0.1: Hộp thư nhớ qua lần mở app sau (200 tin gần nhất) để khớp với số tin trên cột trái. File riêng userData/inbox.json
// (không nằm trong config → không vào két sắt / file xuất), mã hoá bằng kho bảo mật của máy (safeStorage) như token Git.
const INBOX_CAP = 200;
let inboxT = null; let inboxLast = null;
function inboxFile() { return path.join(app.getPath('userData'), 'inbox.json'); }
function inboxSeal(txt) {
  try { if (safeStorage.isEncryptionAvailable()) return { enc: 'os', d: safeStorage.encryptString(txt).toString('base64') }; } catch (_) { /* không có kho */ }
  if (process.env.METATOOLS_GIT_TEST === '1') return { enc: 'test', d: Buffer.from(txt).toString('base64') };   // test: như lib/store.js
  return null;   // máy không có kho bảo mật: không ghi nội dung tin ra đĩa
}
function inboxUnseal(o) {
  if (o && o.enc === 'os') return safeStorage.decryptString(Buffer.from(o.d, 'base64'));
  if (o && o.enc === 'test' && process.env.METATOOLS_GIT_TEST === '1') return Buffer.from(o.d, 'base64').toString();
  return null;
}
function saveInboxNow() {
  clearTimeout(inboxT); inboxT = null;
  try {
    const txt = JSON.stringify(events.slice(0, INBOX_CAP));
    if (txt === inboxLast) return;
    const sealed = inboxSeal(txt); const f = inboxFile();
    if (!sealed) { fs.rmSync(f, { force: true }); return; }
    fs.writeFileSync(f + '.tmp', JSON.stringify({ v: 1, ...sealed }), { encoding: 'utf8', mode: 0o600 }); fs.renameSync(f + '.tmp', f);
    inboxLast = txt;
  } catch (e) { console.log('[inbox] save failed:', e.message); }
}
function saveInbox() { if (!inboxT) inboxT = setTimeout(saveInboxNow, 1000); }
function loadInbox() {
  try {
    const txt = inboxUnseal(JSON.parse(fs.readFileSync(inboxFile(), 'utf8'))); if (!txt) return;
    const ids = new Set(store.cfg.profiles.map((p) => p.id));
    const list = JSON.parse(txt).filter((e) => e && ids.has(e.p) && Number.isFinite(e.id)).slice(0, INBOX_CAP);
    events.push(...list); evSeq = Math.max(evSeq, 0, ...list.map((e) => e.id)); inboxLast = txt;
  } catch (_) { /* chưa có file / file hỏng / khác máy: bắt đầu trống */ }
}
// tab = dịch vụ đang chọn (slack | discord | browser | trello | teams | git | none); peek: một lớp HTML (bảng, hộp lệnh, hộp thoại) đang đè lên → web view tạm thay bằng ảnh chụp
let current = { profileId: null, tab: 'slack', overlay: false, peek: 0 };
const gitStatus = {};      // accId -> {ok, who, expires, msg, at}
const prepared = {};       // pairId -> prepare result
let task = null;           // { id, title, lines: [], done, ok }
const logHistory = [];     // last lines of every git task (shown again when the Git tab re-renders)
function pushLog(line) { logHistory.push(line); if (logHistory.length > 600) logHistory.splice(0, logHistory.length - 600); sendUI('git:line', line); }

// Chrome user agent without the Electron / app tokens (Slack treats Electron UA as an unsupported browser)
function cleanUA(ua) {
  return ua.replace(/\sElectron\/\S+/, '').replace(/\sMetaTools\/\S+/i, '').replace(/\smetatools\/\S+/i, '');
}

function iconPath(name) { return path.join(__dirname, 'assets', name); }

// ------------------------------------------------------------------ theme (3.0: Theo máy / Sáng / Tối)
function themeSetting() { const t = store && store.cfg.settings.theme; return t === 'light' || t === 'dark' ? t : ''; }
function applyTheme() {
  if (process.env.METATOOLS_UI_THEME) return;   // UI selftest picks its own
  nativeTheme.themeSource = themeSetting() || 'system';
}
function bgColor() { return nativeTheme.shouldUseDarkColors ? '#141312' : '#f3f1ef'; }

// ------------------------------------------------------------------ window + layout
// Translucent rail (macOS vibrancy / Windows 11 Mica) only when real; the UI gets the choice as ?mat=...
function material() {
  if (process.env.METATOOLS_MATERIAL) return process.env.METATOOLS_MATERIAL;   // tests
  if (IS_MAC) return 'vibrancy';
  if (process.platform === 'win32' && Number(require('os').release().split('.')[2] || 0) >= 22621) return 'mica';
  return 'none';
}

function createWindow() {
  const mat = material();
  const glass = mat === 'vibrancy' || mat === 'mica';
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 600, show: false, title: APP_NAME,
    backgroundColor: glass ? '#00000000' : bgColor(), icon: iconPath('icon.png'),
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 } } : {}),
    ...(mat === 'vibrancy' ? { vibrancy: 'sidebar', visualEffectState: 'followWindow' } : {}),
    ...(mat === 'mica' ? { backgroundMaterial: 'mica' } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'ui', 'index.html'), { query: { mat, os: process.platform } });
  win.once('ready-to-show', () => { if (!START_HIDDEN) win.show(); });
  // a freshly updated payload counts as good once the window is up and nothing crashed for a few seconds
  win.webContents.once('did-finish-load', () => setTimeout(confirmStart, Number(process.env.METATOOLS_UPDATE_GOOD_MS) || 10000));
  win.on('resize', () => layout());
  // 3.0.1: zoom khung app đổi (Ctrl + lăn chuột; Ctrl/Cmd + = đi qua sự kiện resize của giao diện → app:relayout) → đặt lại trang web
  win.webContents.on('zoom-changed', () => setTimeout(() => { layout(); for (const r of Object.values(popped)) popLayout(r); }, 50));
  // khung app (HTML) bị sập thì tự nạp lại (tối đa 3 lần / 5 phút); trang web của các hồ sơ không bị ảnh hưởng
  let uiCrashes = [];
  win.webContents.on('render-process-gone', (e, d) => {
    console.log('[ui] renderer gone:', d.reason, d.exitCode);
    if (d.reason === 'clean-exit' || quitting) return;
    uiCrashes = uiCrashes.filter((t) => Date.now() - t < 300000).concat(Date.now());
    if (uiCrashes.length <= 3) setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 500);
  });
  win.webContents.on('before-input-event', (e, input) => {
    lastActivity = Date.now();
    // 3.0.1: Ctrl + Tab / Ctrl + Shift + Tab trong khung app (Chromium không đưa phím này tới trang): đổi tab trình duyệt
    if (input.type === 'keyDown' && input.control && !input.alt && String(input.key).toLowerCase() === 'tab' && current.tab === 'browser' && !lockState.locked) { e.preventDefault(); sendUI('ui:key', { k: input.shift ? 'tab-prev' : 'tab-next' }); }
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
  win.on('focus', () => sendUI('ui:focus', true));
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!store.cfg.settings.trayHintShown) {
      store.cfg.settings.trayHintShown = true; store.save();
      notify(`${APP_NAME} vẫn đang chạy`, 'App chạy ngầm ở khay hệ thống để nhận tin Slack. Thoát hẳn: chuột phải biểu tượng → Thoát.');
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function showWindow(profileId) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (profileId) sendUI('ui:select', profileId);
}

function sendUI(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

// 3.0.1: khung app (HTML) phóng to theo zoom của chính nó (Ctrl/Cmd + =, hoặc người cần chữ to) → kích thước khung tính bằng CSS px
// phải nhân với hệ số zoom, không thì trang web đè lên cột dịch vụ + thanh dịch vụ (200%: mất dải hồ sơ, thanh địa chỉ, nút Tách cửa sổ)
function zoomOf(wc) { try { const z = wc && !wc.isDestroyed() ? wc.getZoomFactor() : 1; return z > 0 ? z : 1; } catch (_) { return 1; } }
function contentBounds(kind) {
  const [w, h] = win.getContentSize();
  const z = zoomOf(win.webContents);
  const x = Math.round(RAIL * z);
  const top = Math.round((TOPBAR + WEBBAR + (kind === 'browser' ? TABSTRIP : 0)) * z);
  return { x, y: top, width: Math.max(100, w - x), height: Math.max(100, h - top) };
}

// Attach only the visible web view. Idempotent on purpose: the UI calls this on every render (badge counts change
// whenever Slack's title does), and detaching + re-attaching the view that is already shown takes the keyboard focus
// away from it. That broke typing mid-word, which UniKey on Windows shows first: its Backspace + new letters landed
// outside the Slack box (v2.4 fix, test/selftest-ime.js). 3.0: a view popped out into its own window is never touched here.
function layout(focusView) {
  if (!win) return;
  const cv = win.contentView;
  const p = profile(current.profileId);
  let want = null;
  if (p && !lockState.locked && !current.overlay && !current.peek && SERVICE_KINDS.includes(current.tab)) {
    const slot = slotOf(p, current.tab);
    if (slot && !popped[popKey(p.id, slot)]) want = ensureView(p, slot);
  }
  for (const pid of Object.keys(views)) {
    for (const v of Object.values(views[pid])) if (v && v !== want && cv.children.includes(v)) cv.removeChildView(v);
  }
  if (!want) return;
  seen(p.id, slotOf(p, current.tab));
  if (!cv.children.includes(want)) cv.addChildView(want);
  const b = contentBounds(current.tab); const o = want.getBounds();
  if (o.x !== b.x || o.y !== b.y || o.width !== b.width || o.height !== b.height) want.setBounds(b);
  if (focusView) want.webContents.focus();   // the user picked this profile / service: typing goes straight there
}

let peekSeq = 0;
function shownView() {
  const cv = win && win.contentView; if (!cv) return null;
  for (const pid of Object.keys(views)) for (const v of Object.values(views[pid])) if (v && cv.children.includes(v)) return v;
  return null;
}

// ------------------------------------------------------------------ profiles + services
function profile(id) { return store.cfg.profiles.find((p) => p.id === id); }
function partitionOf(p) { return `persist:p-${p.id}`; }

// dịch vụ có web view (Git, Dự án, Hộp thư là giao diện của app)
const SERVICE_KINDS = ['slack', 'discord', 'browser', 'trello', 'teams'];
// ứng dụng có thông báo + số tin chưa đọc riêng (2.7.0); 'google' = Gmail (3.0: nằm trong dịch vụ Trình duyệt, đếm bằng feed)
const NOTIFY_KINDS = ['slack', 'google', 'trello', 'discord', 'teams'];
const KIND_LABEL = { slack: 'Slack', google: 'Gmail', trello: 'Trello', discord: 'Discord', teams: 'Teams', browser: 'Trình duyệt' };
const TRELLO_RE = /^https:\/\/([a-z0-9-]+\.)*(trello\.com|trellocdn\.com)\//i;
const DISCORD_RE = /^https:\/\/([a-z0-9-]+\.)*(discord\.com|discordapp\.com|discord\.gg|discordapp\.net|discord\.media)\//i;
const TEAMS_RE = /^https:\/\/(teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft)\//i;
const LOGIN_RE = /^https:\/\/(accounts\.google\.com|id\.atlassian\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com)\//i;
const GOOGLE_RE = /^https:\/\/([a-z0-9-]+\.)*(google\.com|googleusercontent\.com|gstatic\.com|forms\.gle|goo\.gl)\//i;
const SLACK_RE = /^https:\/\/([a-z0-9-]+\.)*(slack\.com|slack-edge\.com|slack-files\.com|slack-redir\.net)\//i;
const TEAMS_HOME = 'https://teams.microsoft.com/v2/';

function trelloHome(p) { return p.trelloUrl || 'https://trello.com/'; }
function discordHome(p) { return p.discordUrl || 'https://discord.com/app'; }
function teamsHome(p) { return p.teamsUrl || TEAMS_HOME; }
function googleHome(p) { return B.driveUrl(p); }
function kindOfSlot(slot) { return String(slot).startsWith('tab:') ? 'browser' : slot; }
function tabOfSlot(p, slot) { const id = String(slot).slice(4); return browserOf(p).tabs.find((t) => t.id === id) || null; }
function homeOf(p, slot) {
  const kind = kindOfSlot(slot);
  if (kind === 'slack') return p.slackUrl || 'https://app.slack.com/client';
  if (kind === 'trello') return trelloHome(p);
  if (kind === 'discord') return discordHome(p);
  if (kind === 'teams') return teamsHome(p);
  const t = tabOfSlot(p, slot);
  return t ? t.url : googleHome(p);
}
// bật báo tin hệ điều hành cho từng app của hồ sơ; chưa chỉnh lần nào: Slack bật, Gmail bật khi có Gmail; app khác phải tick
function notifyOn(p, kind) {
  if (!p || p.notify === false || !NOTIFY_KINDS.includes(kind)) return false;
  if (kind === 'teams' && !p.teams) return false;
  const a = p.notifyApps || {};
  if (typeof a[kind] === 'boolean') return a[kind];
  // 2.7.1: Trello/Discord chạy ngầm tốn 150–300 MB mỗi cái → mặc định tắt, chỉ chạy ngầm khi sếp tick. Gmail đọc feed, gần như không tốn RAM.
  return kind === 'slack' || (kind === 'google' && !!p.gmail);
}
function hasService(p, kind) { return SERVICE_KINDS.includes(kind) && (kind !== 'teams' || !!p.teams); }

// make Google pick this profile's company account even if several Google accounts are signed in here
function withAuthUser(url, p) {
  if (!p.gmail) return url;
  try {
    const u = new URL(url);
    if (/(^|\.)(docs|drive|mail|sheets|slides)\.google\.com$/i.test(u.hostname) && !u.searchParams.has('authuser')) u.searchParams.set('authuser', p.gmail);
    return u.toString();
  } catch (_) { return url; }
}

function setupSession(p) {
  const ses = session.fromPartition(partitionOf(p));
  if (ses.__mtReady) return ses;
  ses.__mtReady = true;
  ses.setUserAgent(cleanUA(ses.getUserAgent()));
  const allowed = new Set(['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'display-capture', 'speaker-selection']);
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm)));
  ses.setPermissionCheckHandler((wc, perm) => allowed.has(perm));
  try { ses.setSpellCheckerLanguages(['en-US', 'vi']); } catch (_) { try { ses.setSpellCheckerLanguages(['en-US']); } catch (__) { /* no dictionaries */ } }
  return ses;
}

// ------------------------------------------------------------------ browser tabs (3.0)
function browserOf(p) { return B.ensure(store.cfg, p); }
function slotOf(p, kind) {
  if (kind !== 'browser') return hasService(p, kind) ? kind : null;
  const st = browserOf(p); return st.active ? 'tab:' + st.active : null;
}
let saveTimer = null;
// ghi config chậm 1 s nhưng không bị dời mãi (trang khác đang tải liên tục cũng không chặn được việc ghi)
function saveSoon() { if (saveTimer) return; saveTimer = setTimeout(() => { saveTimer = null; store.save(); }, 1000); }
function browserPublic(p) {
  const st = browserOf(p);
  return { profileId: p.id, active: st.active, tabs: st.tabs.map((t) => ({ ...t, popped: !!popped[popKey(p.id, 'tab:' + t.id)], live: !!(views[p.id] && views[p.id]['tab:' + t.id]) })) };
}
function sendBrowser(p) { sendUI('ui:browser', browserPublic(p)); }

function newTab(p, url, opts = {}) {
  const st = browserOf(p);
  if (st.tabs.length >= B.MAX_TABS) throw new Error(`Tối đa ${B.MAX_TABS} tab mỗi hồ sơ. Đóng bớt tab rồi mở lại.`);
  const t = { id: B.tabId(), url: url || 'about:blank', title: url ? B.hostOf(url) : 'Tab mới', pinned: false, kind: 'web' };
  const i = st.tabs.findIndex((x) => x.id === st.active);
  st.tabs.splice(i < 0 ? st.tabs.length : i + 1, 0, t);
  if (opts.activate !== false) st.active = t.id;
  store.save(); sendBrowser(p);
  return t;
}

function closeTab(p, id) {
  const st = browserOf(p); const i = st.tabs.findIndex((t) => t.id === id);
  if (i < 0) return false;
  const slot = 'tab:' + id; const rec = popped[popKey(p.id, slot)];
  if (rec) { rec.closing = true; rec.win.close(); }
  const v = views[p.id] && views[p.id][slot];
  if (v) { if (win && win.contentView.children.includes(v)) win.contentView.removeChildView(v); delete views[p.id][slot]; v.webContents.close(); }
  if (slept[p.id]) delete slept[p.id][slot];
  st.tabs.splice(i, 1);
  if (!st.tabs.length) { const d = B.defaultState(p); st.tabs = d.tabs; st.active = d.active; }
  if (st.active === id) st.active = (st.tabs[i] || st.tabs[i - 1] || st.tabs[0]).id;
  store.save(); sendBrowser(p); layout();
  return true;
}

// mở link trong Trình duyệt của hồ sơ: tab đang có đúng link thì chọn lại, không thì mở tab mới ngay sau tab đang chọn
function openInBrowser(p, url) {
  const st = browserOf(p);
  let t = st.tabs.find((x) => x.url === url);
  if (!t) t = newTab(p, url, { activate: true });
  st.active = t.id; store.save(); sendBrowser(p);
  const slot = 'tab:' + t.id; const rec = popped[popKey(p.id, slot)];
  const v = views[p.id] && views[p.id][slot];
  if (v && v.webContents.getURL() !== url) v.webContents.loadURL(url);
  if (rec) { rec.win.show(); rec.win.focus(); return { action: 'deny' }; }
  showService(p, 'browser');
  return { action: 'deny' };
}

function showService(p, kind) {
  current = { ...current, profileId: p.id, tab: kind, overlay: false };
  sendUI('ui:select', p.id); sendUI('ui:tab', kind);
  layout();
}

function ensureView(p, slot) {
  views[p.id] = views[p.id] || {};
  if (views[p.id][slot]) return views[p.id][slot];
  setupSession(p);
  const kind = kindOfSlot(slot);
  const bg = kind === 'slack' || kind === 'discord' || ((kind === 'trello' || kind === 'teams') && notifyOn(p, kind));
  const v = new WebContentsView({
    webPreferences: {
      partition: partitionOf(p), contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: !bg,   // app báo tin vẫn nhận khi ẩn / nằm khay
      ...WC.WEB_PREFS,   // 3.0.2: menu Dán của Google Docs/Sheets/Slides (không thì Docs đòi cài tiện ích Chrome)
      preload: path.join(__dirname, 'preload-web.js'),   // chặn Notification của trang, app tự báo (đúng hồ sơ, đúng app)
    },
  });
  const wc = v.webContents;
  wc.__mtProfile = p.id;
  wc.__mtKind = kind;
  wc.__mtSlot = slot;
  wc.setWindowOpenHandler(({ url }) => routeLink(p, url, slot));
  const tabRec = () => (kind === 'browser' ? tabOfSlot(p, slot) : null);
  const state = () => {
    const st = { profileId: p.id, kind, slot, url: wc.getURL(), title: wc.getTitle(), canBack: wc.navigationHistory.canGoBack(), canFwd: wc.navigationHistory.canGoForward(), loading: wc.isLoading() };
    sendUI('ui:viewState', st); sendPop(p.id, slot, 'pop:state', st);
    const t = tabRec();
    if (t) {
      const url = wc.getURL(); let changed = false;
      if (url && url !== 'about:blank' && url !== t.url) { t.url = url; changed = true; }
      const title = wc.getTitle(); if (title && title !== t.title && !/^https?:\/\//.test(title)) { t.title = title.slice(0, 200); changed = true; }
      if (changed) { saveSoon(); sendBrowser(p); }
    }
  };
  wc.on('page-title-updated', (e, title) => {
    if (kind === 'slack' || kind === 'discord' || kind === 'teams') setUnread(p.id, kind, parseUnread(title));
    else if (kind === 'browser' && B.isGmail(wc.getURL())) setUnread(p.id, 'google', parseGmailTitle(title));   // tab đang ở Drive thì giữ số của feed Gmail
    state();
  });
  wc.on('page-favicon-updated', (e, icons) => { const t = tabRec(); const ic = (icons || []).find((u) => /^https:\/\//.test(u)); if (t && ic && t.icon !== ic) { t.icon = ic.slice(0, 500); saveSoon(); sendBrowser(p); } });
  for (const ev of ['did-finish-load', 'did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading']) wc.on(ev, state);
  wc.on('context-menu', (e, params) => contextMenu(p, wc, params));
  wc.on('will-navigate', (e, url) => { if (WC.isWebStore(url || e.url)) { e.preventDefault(); webStoreNote(v); } });
  wc.on('before-input-event', (e, input) => {
    lastActivity = Date.now();
    if (input.type !== 'keyDown') return;
    const mod = input.control || input.meta; const key = String(input.key).toLowerCase();
    // Ctrl/Cmd + Shift + L: khoá app (cả trong cửa sổ tách ra)
    if (input.shift && mod && key === 'l' && vaultOn()) { e.preventDefault(); lockNow('key'); return; }
    // Ctrl/Cmd + Shift + E: translate the selected text to English
    if (input.shift && mod && key === 'e') {
      e.preventDefault();
      wc.executeJavaScript(`(() => { const a = document.activeElement; let s = String(getSelection());
        if (!s && a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) s = a.value.slice(a.selectionStart, a.selectionEnd);
        return { s, ed: !!(a && (a.isContentEditable || a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) }; })()`, true)
        .then((r) => { if (r && r.s && r.s.trim()) doTranslate(p, wc, r.s, 'en', r.ed); }).catch(() => {});
      return;
    }
    if (popped[popKey(p.id, slot)] || !mod || input.alt) return;   // phím tắt của cửa sổ chính chỉ chạy khi trang nằm trong cửa sổ chính
    // Ctrl/Cmd + 1…9: đổi hồ sơ (như khi con trỏ ở khung app). Ctrl+K giữ cho trang (Slack/Discord dùng để tìm kênh).
    if (!input.shift && /^[1-9]$/.test(key)) { e.preventDefault(); sendUI('ui:key', { k: 'profile', n: +key }); return; }
    if (kind === 'browser' && !input.shift && (key === 't' || key === 'w' || key === 'l')) { e.preventDefault(); sendUI('ui:key', { k: 'tab-' + key }); }
    // 3.0.1: Ctrl + Tab / Ctrl + Shift + Tab: tab trình duyệt kế tiếp / trước đó (như Chrome)
    if (kind === 'browser' && input.control && key === 'tab') { e.preventDefault(); sendUI('ui:key', { k: input.shift ? 'tab-prev' : 'tab-next' }); }
  });
  const back = slept[p.id] && slept[p.id][slot];
  if (back) delete slept[p.id][slot];
  const t = tabRec();
  wc.loadURL(back || (t ? (t.url === 'about:blank' ? 'about:blank' : withAuthUser(t.url, p)) : homeOf(p, slot))).catch(() => {});
  views[p.id][slot] = v;
  seen(p.id, slot);
  if (kind === 'browser') sendBrowser(p);
  return v;
}

// ------------------------------------------------------------------ ngủ app không dùng (2.7.1)
// Mỗi app web là một trình duyệt riêng (150–300 MB). App nào không hiện trên màn hình quá N phút, không bật báo tin và không
// đang phát tiếng (gọi thoại/huddle) thì đóng hẳn; bấm vào lại thì mở lại đúng trang cũ. N = Cài đặt → "Ngủ app" (0 = tắt).
// 3.0: tab trình duyệt ngủ như một app; view đang tách ra cửa sổ riêng thì không bao giờ ngủ.
const lastSeen = {};   // profileId -> { slot: ms }
const slept = {};      // profileId -> { slot: url lúc ngủ }
function seen(pid, slot) { (lastSeen[pid] = lastSeen[pid] || {})[slot] = Date.now(); }
function sleepMinutes() { const m = store.cfg.settings.sleepMin; return typeof m === 'number' ? m : 10; }
function sleepIdle(now = Date.now()) {
  const min = sleepMinutes(); if (!min) return [];
  const cv = win && win.contentView; const done = [];
  for (const pid of Object.keys(views)) {
    const p = profile(pid); if (!p) continue;
    for (const slot of Object.keys(views[pid])) {
      const v = views[pid][slot]; if (!v) continue;
      const kind = kindOfSlot(slot);
      if (cv && cv.children.includes(v)) continue;                       // đang hiện
      if (popped[popKey(pid, slot)]) continue;                           // đang ở cửa sổ riêng
      if (current.profileId === pid && slotOf(p, current.tab) === slot) continue;   // đang chọn (vd hộp thoại đang đè lên)
      if (kind !== 'browser' && notifyOn(p, kind)) continue;             // app báo tin phải chạy ngầm (Gmail báo tin bằng feed nên ngủ được)
      if (now - ((lastSeen[pid] || {})[slot] || 0) < min * 60000) continue;
      const wc = v.webContents;
      if (wc.isCurrentlyAudible()) continue;                             // đang gọi / phát nhạc
      const url = wc.getURL();
      (slept[pid] = slept[pid] || {})[slot] = url && url !== 'about:blank' ? url : '';
      delete views[pid][slot]; wc.close();
      if (kind === 'slack' || kind === 'discord' || kind === 'teams') { const u = unread[pid]; if (u) delete u[kind]; }   // ngủ rồi thì số trên tiêu đề không còn đúng
      if (kind === 'browser') sendBrowser(p);
      done.push(`${pid}:${slot}`);
    }
  }
  if (done.length) refreshBadge();
  return done;
}

function popupInProfile(p) {
  return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: iconPath('icon.png'), webPreferences: { partition: partitionOf(p), sandbox: true, contextIsolation: true, ...WC.WEB_PREFS } } };
}

function openInService(p, kind, url) {
  const v = ensureView(p, kind);
  v.webContents.loadURL(url);
  const rec = popped[popKey(p.id, kind)];
  if (rec) { rec.win.show(); rec.win.focus(); return { action: 'deny' }; }
  showService(p, kind);
  return { action: 'deny' };
}

// 3.0.2: nút "Cài đặt" tiện ích Chrome trong hộp thoại của Docs → không mở Chrome Web Store, chỉ báo một câu
let webStoreNoteAt = 0, webStoreNotes = 0;
function webStoreNote(v) {
  if (Date.now() - webStoreNoteAt < 3000) return;
  webStoreNoteAt = Date.now(); webStoreNotes++;
  if (process.env.METATOOLS_30_SELFTEST) return;   // selftest đếm, không mở hộp thoại
  const host = v ? hostWindowOf(v.webContents) : win;
  const opts = { type: 'info', buttons: ['Đã hiểu'], noLink: true, ...WC.WEBSTORE_NOTE };
  (host && !host.isDestroyed() ? dialog.showMessageBox(host, opts) : dialog.showMessageBox(opts)).catch(() => {});
}

function routeLink(p, url, fromSlot) {
  const fromKind = kindOfSlot(fromSlot || '');
  if (WC.isWebStore(url)) { webStoreNote(views[p.id] && views[p.id][fromSlot]); return { action: 'deny' }; }
  // sign-in popups ("Continue with Google" on Trello, Microsoft login of Teams...) must stay a popup of the same session
  if (LOGIN_RE.test(url)) return popupInProfile(p);
  if (TRELLO_RE.test(url)) return fromKind === 'trello' ? popupInProfile(p) : openInService(p, 'trello', url);
  // trong Discord: cửa sổ phụ (đăng nhập, gọi video) dùng chung phiên; từ app khác: mở vào Discord của hồ sơ này
  if (DISCORD_RE.test(url)) return fromKind === 'discord' ? popupInProfile(p) : openInService(p, 'discord', url);
  if (TEAMS_RE.test(url)) {
    if (fromKind === 'teams') return popupInProfile(p);
    if (p.teams) return openInService(p, 'teams', url);
  }
  // huddles, file previews... open in a window that shares this profile's session
  if (SLACK_RE.test(url)) return popupInProfile(p);
  // 3.0: Drive/Docs/Gmail và mọi link web khác mở thành tab trong Trình duyệt của hồ sơ (cùng phiên đăng nhập)
  if (GOOGLE_RE.test(url)) return openInBrowser(p, withAuthUser(url, p));
  if (/^https?:\/\//i.test(url)) return openInBrowser(p, url);
  return { action: 'deny' };
}

// ------------------------------------------------------------------ pop-out windows (3.0)
// Mỗi dịch vụ / tab trình duyệt tách được ra cửa sổ riêng: cùng webContents (trang không tải lại), cùng phiên đăng nhập.
// Đóng cửa sổ đó thì view quay về cửa sổ chính. Vị trí cửa sổ nhớ theo hồ sơ + dịch vụ (tab: theo tab, rồi theo hồ sơ).
const popped = {};   // 'pid|slot' -> { win, pid, slot, panel }
function popKey(pid, slot) { return pid + '|' + slot; }
function hostWindowOf(wc) {
  const rec = popped[popKey(wc.__mtProfile, wc.__mtSlot)];
  return rec ? rec.win : win;
}
function sendPop(pid, slot, ch, data) { const rec = popped[popKey(pid, slot)]; if (rec && !rec.win.isDestroyed()) rec.win.webContents.send(ch, data); }
function poppedList() { return Object.values(popped).map((r) => ({ profileId: r.pid, slot: r.slot, kind: kindOfSlot(r.slot) })); }
function popTitle(p, slot) {
  const kind = kindOfSlot(slot); const t = kind === 'browser' ? tabOfSlot(p, slot) : null;
  return `${t ? (t.title || B.hostOf(t.url)) : KIND_LABEL[kind]} · ${p.name} — ${APP_NAME}`;
}
function popLayout(rec) {
  if (!rec || rec.win.isDestroyed()) return;
  const v = views[rec.pid] && views[rec.pid][rec.slot]; if (!v) return;
  const [w, h] = rec.win.getContentSize();
  const z = zoomOf(rec.win.webContents); const top = Math.round(POPBAR * z); const panel = Math.round((rec.panel || 0) * z);
  const b = { x: 0, y: top, width: Math.max(100, w), height: Math.max(100, h - top - panel) }; const o = v.getBounds();
  if (o.x !== b.x || o.y !== b.y || o.width !== b.width || o.height !== b.height) v.setBounds(b);   // không đổi gì thì không đụng tới view (IME)
}
function popBounds(pid, slot, at) {
  const kind = kindOfSlot(slot);
  const saved = store.cfg.popouts[popKey(pid, slot)] || store.cfg.popouts[popKey(pid, kind)];
  let b = saved ? { ...saved } : { width: 1100, height: 760 };
  if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) b = { ...b, x: Math.round(at.x - 120), y: Math.round(at.y - 16) };
  // cửa sổ phải nằm trong một màn hình đang cắm (màn hình phụ đã rút ra thì đưa về màn hình chính)
  if (b.x !== undefined) {
    const d = screen.getDisplayMatching({ x: b.x, y: b.y, width: b.width, height: b.height }).workArea;
    const inside = b.x < d.x + d.width - 80 && b.x + b.width > d.x + 80 && b.y >= d.y - 10 && b.y < d.y + d.height - 60;
    if (!inside) { delete b.x; delete b.y; }
  }
  return b;
}

function popOut(pid, slot, at) {
  const p = profile(pid); if (!p) throw new Error('Không có hồ sơ này.');
  if (!slot) throw new Error('Không có gì để tách.');
  const key = popKey(pid, slot);
  if (popped[key]) { popped[key].win.show(); popped[key].win.focus(); return true; }
  const kind = kindOfSlot(slot);
  if (kind === 'browser' && !tabOfSlot(p, slot)) throw new Error('Tab này đã đóng.');
  if (kind !== 'browser' && !hasService(p, kind)) throw new Error('Hồ sơ chưa bật dịch vụ này.');
  const v = ensureView(p, slot);
  if (win && win.contentView.children.includes(v)) win.contentView.removeChildView(v);
  const pw = new BrowserWindow({
    ...popBounds(pid, slot, at), minWidth: 480, minHeight: 360, show: false, title: popTitle(p, slot), icon: iconPath('icon.png'), backgroundColor: bgColor(),
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 13 } } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload-pop.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  pw.setMenuBarVisibility(false);
  const rec = { win: pw, pid, slot, panel: 0 };
  popped[key] = rec;
  pw.loadFile(path.join(__dirname, 'ui', 'popout.html'), { query: { os: process.platform } });
  pw.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  pw.contentView.addChildView(v);
  popLayout(rec);
  pw.once('ready-to-show', () => { pw.show(); v.webContents.focus(); });
  const remember = () => { if (!pw.isDestroyed() && !pw.isMinimized() && !pw.isFullScreen()) { const b = pw.getBounds(); store.cfg.popouts[key] = b; store.cfg.popouts[popKey(pid, kind)] = b; saveSoon(); } };
  pw.on('resize', () => { popLayout(rec); remember(); });
  pw.on('move', remember);
  pw.on('focus', () => {
    seen(pid, slot);
    if (kind !== 'browser') markRead(pid, kind);
    else if (B.isGmail(v.webContents.getURL())) markRead(pid, 'google');
  });
  pw.on('close', () => {
    // gắn view về cửa sổ chính TRƯỚC khi cửa sổ huỷ (không để webContents bị huỷ theo → trang không tải lại)
    remember();
    try { if (!pw.isDestroyed() && pw.contentView.children.includes(v)) pw.contentView.removeChildView(v); } catch (_) { /* đã gỡ */ }
    delete popped[key];
    if (!rec.closing) { sendUI('ui:popped', poppedList()); if (kind === 'browser') sendBrowser(p); layout(); }
  });
  sendUI('ui:popped', poppedList()); if (kind === 'browser') sendBrowser(p);
  layout();
  return true;
}

function dock(key, show) {
  const rec = popped[key]; if (!rec) return false;
  const p = profile(rec.pid); const kind = kindOfSlot(rec.slot);
  rec.win.close();   // 'close' gắn view lại vào cửa sổ chính
  if (show && p) {
    if (kind === 'browser') { browserOf(p).active = rec.slot.slice(4); store.save(); sendBrowser(p); }
    showService(p, kind); showWindow();
    const v = views[p.id] && views[p.id][rec.slot]; if (v) v.webContents.focus();
  }
  return true;
}

// ------------------------------------------------------------------ right-click menu + translation
function contextMenu(p, wc, params) {
  const items = [];
  const sel = (params.selectionText || '').trim();
  if (params.misspelledWord && params.dictionarySuggestions && params.dictionarySuggestions.length) {
    params.dictionarySuggestions.slice(0, 5).forEach((s) => items.push({ label: s, click: () => wc.replaceMisspelling(s) }));
    items.push({ type: 'separator' });
  }
  if (sel) {
    items.push({ label: 'Dịch sang tiếng Anh  (Ctrl/Cmd+Shift+E)', click: () => doTranslate(p, wc, sel, 'en', params.isEditable) });
    items.push({ label: 'Dịch sang tiếng Việt', click: () => doTranslate(p, wc, sel, 'vi', params.isEditable) });
    items.push({ type: 'separator' });
  }
  if (params.linkURL) {
    if (/^https?:\/\//i.test(params.linkURL)) items.push({ label: 'Mở link trong tab mới (Trình duyệt của hồ sơ)', click: () => openInBrowser(p, params.linkURL) });
    items.push({ label: 'Mở link bằng trình duyệt ngoài', click: () => shell.openExternal(params.linkURL) });
    items.push({ label: 'Copy link', click: () => require('electron').clipboard.writeText(params.linkURL) });
    items.push({ type: 'separator' });
  }
  if (params.isEditable) items.push({ label: 'Cắt', role: 'cut', enabled: !!sel });
  items.push({ label: 'Copy', role: 'copy', enabled: !!sel });
  if (params.isEditable) items.push({ label: 'Dán', role: 'paste' });
  items.push({ label: 'Chọn tất cả', role: 'selectAll' });
  const slot = wc.__mtSlot;
  if (slot && !popped[popKey(p.id, slot)]) items.push({ type: 'separator' }, { label: 'Tách ra cửa sổ riêng', click: () => { try { popOut(p.id, slot); } catch (_) { /* tab đã đóng */ } } });
  Menu.buildFromTemplate(items).popup({ window: hostWindowOf(wc) });
}

let lastTr = null;   // { wc, text, editable, profileId }
function doTranslate(p, wc, text, to, editable) {
  lastTr = { wc, text, editable: !!editable, profileId: p.id, to };
  // trang đang ở cửa sổ riêng: bản dịch hiện ngay trong cửa sổ đó (không kéo cửa sổ chính lên)
  const rec = popped[popKey(wc.__mtProfile, wc.__mtSlot)];
  const send = (d) => (rec && !rec.win.isDestroyed() ? rec.win.webContents.send('pop:translate', d) : sendUI('ui:translate', d));
  send({ state: 'loading', profileId: p.id, source: text.slice(0, 4500), to, editable: !!editable });
  // 3.0.3: gọi qua phiên trình duyệt của hồ sơ trước (đi qua proxy hệ thống + cookie Google đã đăng nhập / đã giải captcha), Node https sau
  const ses = session.fromPartition(partitionOf(p));
  const viaSession = async (url) => {
    // redirect 'manual' của Electron ném lỗi "Redirect was cancelled" → để 'follow' rồi xem có bị chuyển trang không
    const r = await ses.fetch(url, { headers: { 'User-Agent': ses.getUserAgent() } });
    if (r.redirected) return { status: 302, body: '', location: r.url };
    return { status: r.status, body: r.status === 200 ? await r.text() : '', location: '' };
  };
  translate(text, to, [viaSession, trNodeGet]).then((r) => {
    lastTr.result = r.text;
    send({ state: 'done', profileId: p.id, source: r.source, text: r.text, from: r.from, to, editable: !!editable });
  }).catch((e) => send({ state: 'error', profileId: p.id, source: text, to, error: e.message, editable: !!editable }));
}

function destroyViews(pid) {
  for (const key of Object.keys(popped)) if (popped[key].pid === pid) { popped[key].closing = true; popped[key].win.close(); }
  const vs = views[pid];
  if (!vs) return;
  for (const v of Object.values(vs)) {
    if (v) { if (win && win.contentView.children.includes(v)) win.contentView.removeChildView(v); v.webContents.close(); }
  }
  delete views[pid];
  sendUI('ui:popped', poppedList());
}

// ------------------------------------------------------------------ unread + notifications
function parseUnread(title) {
  const m = (title || '').match(/^\s*(\*|!|\((\d+)\)|\[(\d+)\])/);
  if (!m) return 0;
  const n = m[2] || m[3];
  return n ? parseInt(n, 10) : '•';
}

// Gmail: "Hộp thư đến (12) - ten@congty.com - Gmail" / "Inbox (12) - …"
function parseGmailTitle(title) { const m = (title || '').match(/\((\d+)\)/); return m ? parseInt(m[1], 10) : 0; }

function setUnread(pid, kind, val) {
  const u = unread[pid] = unread[pid] || {};
  if (u[kind] === val) return;
  u[kind] = val;
  refreshBadge();
}

function newCount(pid, kind) { return events.filter((e) => e.p === pid && !e.read && (!kind || (e.k || 'slack') === kind)).length; }

// số hiển thị của một app trong một hồ sơ: số trên tiêu đề trang, hoặc số tin mới app đã báo (lấy cái lớn hơn)
function countOf(pid, kind) {
  const u = (unread[pid] || {})[kind];
  const n = Math.max(typeof u === 'number' ? u : 0, newCount(pid, kind));
  return { n, dot: !n && u === '•' };
}
function badgeTable() {
  const out = {};
  for (const p of store.cfg.profiles) {
    const row = { total: 0, dot: false };
    for (const k of NOTIFY_KINDS) { const c = (k === 'teams' && !p.teams) ? { n: 0, dot: false } : countOf(p.id, k); row[k] = c; row.total += c.n; row.dot = row.dot || c.dot; }
    out[p.id] = row;
  }
  return out;
}

function refreshBadge() {
  const table = badgeTable();
  let total = 0; let dot = false;
  for (const r of Object.values(table)) { total += r.total; dot = dot || r.dot; }
  if (IS_MAC || process.platform === 'linux') app.setBadgeCount(total);
  if (win && process.platform === 'win32') {
    win.setOverlayIcon(total || dot ? nativeImage.createFromPath(iconPath('badge.png')) : null, total ? `${total} tin chưa đọc` : '');
  }
  if (tray) { tray.setToolTip(total ? `${APP_NAME}: ${total} tin chưa đọc` : APP_NAME); updateTrayMenu(); }
  saveInbox();
  sendUI('ui:badges', { badges: table, news: Object.fromEntries(store.cfg.profiles.map((p) => [p.id, newCount(p.id)])), inbox: events.filter((e) => !e.read).length });
}

const shownNotes = [];   // vài thông báo gần nhất (selftest kiểm không lộ nội dung khi đang khoá)
function notify(title, body, onClick) {
  shownNotes.unshift({ title, body, at: Date.now() }); shownNotes.length = Math.min(shownNotes.length, 20);
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: iconPath('icon.png'), silent: false });
  if (onClick) n.on('click', onClick);
  n.show();
}

function markRead(pid, kind) {
  let changed = false;
  events.forEach((e) => { if (e.p === pid && (e.k || 'slack') === kind && !e.read) { e.read = true; changed = true; } });
  if (changed) refreshBadge();
  return changed;
}

// mở một app của hồ sơ từ thông báo / Hộp thư: Gmail = tab Gmail trong Trình duyệt; view đang ở cửa sổ riêng thì đưa cửa sổ đó lên
function openApp(pid, kind) {
  const p = profile(pid); if (!p) return;
  if (kind === 'google') {
    const st = browserOf(p); let t = st.tabs.find((x) => x.kind === 'gmail') || st.tabs.find((x) => B.isGmail(x.url));
    if (!t) t = newTab(p, B.gmailUrl(p));
    st.active = t.id; store.save(); sendBrowser(p);
    const rec = popped[popKey(pid, 'tab:' + t.id)];
    if (rec) { rec.win.show(); rec.win.focus(); return; }
    current = { ...current, profileId: pid, tab: 'browser', overlay: false };
    showWindow(pid); sendUI('ui:tab', 'browser'); layout(); refreshBadge();
    return;
  }
  const rec = popped[popKey(pid, kind)];
  if (rec) { rec.win.show(); rec.win.focus(); markRead(pid, kind); return; }
  current = { ...current, profileId: pid, tab: kind, overlay: false };
  showWindow(pid); sendUI('ui:tab', kind); layout(); refreshBadge();
}

// tin mới của một app trong một hồ sơ: ghi vào Hộp thư chung + hiện thông báo hệ điều hành (nếu app đó đang bật báo tin)
function pushEvent(pid, kind, t, b) {
  const p = profile(pid);
  if (!p) return null;
  const ev = { id: ++evSeq, p: pid, k: kind, t: String(t || '').slice(0, 200), b: String(b || '').slice(0, 500), at: Date.now(), read: false };
  events.unshift(ev); events.length = Math.min(events.length, 500);
  refreshBadge();
  sendUI('ui:event', ev);
  const svc = kind === 'google' ? 'browser' : kind;
  const slot = slotOf(p, svc); const rec = slot && popped[popKey(pid, slot)];
  const looking = (rec && rec.win.isVisible() && rec.win.isFocused() && (kind !== 'google' || B.isGmail(views[pid] && views[pid][slot] ? views[pid][slot].webContents.getURL() : '')))
    || (win && win.isVisible() && win.isFocused() && current.profileId === pid && current.tab === svc && !current.overlay && (kind !== 'google' || B.isGmail((tabOfSlot(p, slot || '') || {}).url)));
  if (notifyOn(p, kind) && lockState.locked) {
    // đang khoá: không hiện tên hồ sơ, người gửi hay nội dung tin
    notify(APP_NAME, `Có tin mới (${KIND_LABEL[kind] || 'tin'}). Mở khoá để xem.`, () => showWindow());
  } else if (notifyOn(p, kind) && !looking) {
    notify(`${p.name} · ${KIND_LABEL[kind] || kind}${ev.t ? ' · ' + ev.t : ''}`, ev.b, () => { ev.read = true; openApp(pid, kind); });
  }
  return ev;
}

ipcMain.on('web:notify', (e, data) => {
  let kind = e.sender.__mtKind;
  // trình duyệt: chỉ tab Gmail báo tin (web bất kỳ không được đẩy tin vào Hộp thư)
  if (kind === 'browser') { if (!B.isGmail(e.sender.getURL())) return; kind = 'google'; }
  if (!data || !NOTIFY_KINDS.includes(kind)) return;
  pushEvent(e.sender.__mtProfile, kind, data.t, data.b);
});

// ------------------------------------------------------------------ Gmail: đếm thư chưa đọc + báo thư mới qua feed Atom
// Không cần mở Gmail: feed nhẹ, dùng cookie đăng nhập Google của chính hồ sơ (session riêng). Chưa đăng nhập thì feed trả 401 → bỏ qua.
const gmailSeen = {};   // profileId -> Set(id thư đã thấy)
function parseGmailFeed(xml) {
  const full = (String(xml).match(/<fullcount>(\d+)<\/fullcount>/) || [])[1];
  const un = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
  const pick = (body, tag) => un((body.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`)) || [])[1]);
  const entries = [];
  for (const m of String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const body = m[1]; const author = (body.match(/<author>([\s\S]*?)<\/author>/) || [])[1] || '';
    entries.push({ id: pick(body, 'id'), title: pick(body, 'title'), summary: pick(body, 'summary'), from: pick(author, 'name') || pick(author, 'email') });
  }
  return { count: full === undefined ? null : parseInt(full, 10), entries };
}
function gmailFeedUrl(p) {
  if (process.env.METATOOLS_GMAIL_FEED) return process.env.METATOOLS_GMAIL_FEED.replace('{gmail}', encodeURIComponent(p.gmail || '0'));   // tests
  return `https://mail.google.com/mail/u/${p.gmail ? encodeURIComponent(p.gmail) : '0'}/feed/atom`;
}
function gmailOpenIn(pid) {   // một tab Gmail của hồ sơ đang chạy: trang tự báo tin
  return Object.entries(views[pid] || {}).some(([slot, v]) => kindOfSlot(slot) === 'browser' && B.isGmail(v.webContents.getURL()));
}
async function gmailPoll(p) {
  try {
    const r = await setupSession(p).fetch(gmailFeedUrl(p), { credentials: 'include', redirect: 'manual', cache: 'no-store' });
    if (!r.ok) return;
    const f = parseGmailFeed(await r.text());
    if (f.count === null) return;
    setUnread(p.id, 'google', f.count);
    const first = !gmailSeen[p.id]; const seenIds = gmailSeen[p.id] = gmailSeen[p.id] || new Set();
    const gmailOpen = gmailOpenIn(p.id);
    for (const e of f.entries.slice().reverse()) {
      if (!e.id || seenIds.has(e.id)) continue;
      seenIds.add(e.id);
      if (!first && !gmailOpen) pushEvent(p.id, 'google', e.from ? `${e.from}: ${e.title}` : e.title, e.summary);
    }
  } catch (_) { /* mất mạng / chưa đăng nhập: lần sau thử lại */ }
}
function gmailPollAll() {
  for (const p of store.cfg.profiles) if (p.notify !== false && (p.gmail || notifyOn(p, 'google'))) gmailPoll(p);
}

// chạy ngầm các app đang bật báo tin (Slack, Trello, Discord, Teams) để tin tới mà không phải mở từng cái; Gmail đọc qua feed
function warmUp(p) { for (const k of ['slack', 'trello', 'discord', 'teams']) if (notifyOn(p, k)) ensureView(p, k); }

// ------------------------------------------------------------------ tray
function updateTrayMenu() {
  if (!tray) return;
  const items = lockState.locked ? [] : store.cfg.profiles.map((p) => {
    const c = NOTIFY_KINDS.map((k) => [k, countOf(p.id, k)]); const n = c.reduce((a, [, x]) => a + x.n, 0); const dot = c.some(([, x]) => x.dot);
    const first = (c.find(([, x]) => x.n || x.dot) || ['slack'])[0];   // bấm tên hồ sơ: mở app đang có tin
    return { label: `${p.name}${n ? `  (${n})` : dot ? '  •' : ''}`, click: () => openApp(p.id, first) };
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Mở ${APP_NAME}`, click: () => showWindow() },
    { type: 'separator' }, ...items, { type: 'separator' },
    ...(vaultOn() && !lockState.locked ? [{ label: 'Khoá app', click: () => lockNow('tray') }] : []),
    { label: upd.state === 'ready' ? `Khởi động lại để cập nhật ${upd.check.manifest.version}` : 'Kiểm tra cập nhật…', click: () => (upd.state === 'ready' ? restartToUpdate() : openUpdatePanel()) },
    { label: `Thoát ${APP_NAME}`, click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  const img = nativeImage.createFromPath(iconPath(IS_MAC ? 'trayTemplate.png' : 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(iconPath('icon.png')).resize({ width: 16, height: 16 }) : img);
  tray.setToolTip(APP_NAME);
  tray.on('click', () => showWindow());
  updateTrayMenu();
}

// ------------------------------------------------------------------ IPC: app + profiles
const PROFILE_FIELDS = ['name', 'color', 'slackUrl', 'gmail', 'trelloUrl', 'discordUrl', 'teams', 'teamsUrl', 'startPages', 'notify', 'notifyApps', 'logo'];

// profile logo: a small square picture the UI already cropped/resized (data URL). Anything else is dropped.
const LOGO_MAX = 400 * 1024;
function cleanLogo(v) {
  v = typeof v === 'string' ? v.trim() : '';
  if (!v) return '';
  if (v.length > LOGO_MAX || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new Error('Logo phải là ảnh PNG/JPEG/WebP nhỏ hơn 300 KB.');
  return v;
}

function cleanTrelloUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//.test(u)) u = 'https://' + u;
  u = u.replace(/^http:/, 'https:');
  if (!TRELLO_RE.test(u.endsWith('/') ? u : u + '/')) throw new Error('Địa chỉ Trello phải dạng https://trello.com/... (bảng hoặc workspace)');
  return u;
}

function cleanDiscordUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//.test(u)) u = 'https://' + u;
  u = u.replace(/^http:/, 'https:');
  if (!DISCORD_RE.test(u.endsWith('/') ? u : u + '/')) throw new Error('Địa chỉ Discord phải dạng https://discord.com/channels/... hoặc https://discord.gg/...');
  return u;
}

function cleanTeamsUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//.test(u)) u = 'https://' + u;
  u = u.replace(/^http:/, 'https:');
  if (!TEAMS_RE.test(u.endsWith('/') ? u : u + '/')) throw new Error('Địa chỉ Teams phải dạng https://teams.microsoft.com/...');
  return u;
}

function cleanSlackUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//.test(u)) u = 'https://' + u;
  if (!SLACK_RE.test(u.endsWith('/') ? u : u + '/')) throw new Error('Địa chỉ phải là workspace Slack, ví dụ https://tencongty.slack.com');
  return u;
}

function publicState() {
  if (lockState.locked) return { locked: true, lock: lockPublic(), version: BOOT.version, platform: process.platform, settings: { theme: themeSetting() } };
  const restored = lastRestore; lastRestore = null;
  return {
    vault: lockPublic(), restored,
    version: BOOT.version, shellVersion: BOOT.shellVersion, platform: process.platform,
    profiles: store.cfg.profiles, projects: store.cfg.projects, projSync: store.cfg.projSync, current, badges: badgeTable(),
    news: Object.fromEntries(store.cfg.profiles.map((p) => [p.id, newCount(p.id)])), inbox: events.filter((e) => !e.read).length,
    browser: Object.fromEntries(store.cfg.profiles.map((p) => [p.id, browserPublic(p)])), popped: poppedList(),
    settings: { openAtLogin: app.getLoginItemSettings().openAtLogin, autoUpdate: store.cfg.settings.autoUpdate !== false, sleepMin: sleepMinutes(), theme: themeSetting() },
    update: updPublic(),
  };
}

// ---- dự án: đồng bộ qua repo Git (2.6.0). 3.0 bước 3: sửa dự án (kéo thẻ, tick việc…) tự đồng bộ sau 1,5 giây nếu đã cài repo
const PROJ_STATUS = ['todo', 'doing', 'waiting', 'done', 'paused'];   // 'todo' mới ở 3.0 (cột Chưa làm); 'waiting' = Chờ duyệt
const projSyncState = { running: false, again: false, error: '', at: 0 };
let projSyncTimer = null;
async function runProjSync() {
  const c = store.cfg.projSync || {};
  const acc = store.cfg.gitAccounts.find((x) => x.id === c.accId);
  if (!acc || !c.url) throw new Error('Chưa cài đặt đồng bộ: bấm ⚙ cạnh nút Đồng bộ để chọn repo + nick Git.');
  if (projSyncState.running) { projSyncState.again = true; return { count: store.cfg.projects.length, pushed: false, queued: true }; }
  projSyncState.running = true;
  try {
    // gửi bản chụp: sửa dự án trong lúc đang đồng bộ (kéo thẻ liên tục) không bị kết quả đồng bộ ghi đè mất
    const startedAt = Date.now();
    const snap = JSON.parse(JSON.stringify({ projects: store.cfg.projects, tombstones: store.cfg.projTomb }));
    const r = await PS.sync({ acc, token: store.getToken(acc.id), url: c.url, branch: c.branch, workDir: path.join(app.getPath('userData'), 'proj-sync'), device: require('os').hostname() }, snap);
    const fin = PS.merge({ projects: r.projects, tombstones: r.tombstones }, { projects: store.cfg.projects, tombstones: store.cfg.projTomb });
    if (store.cfg.projects.some((x) => (x.updatedAt || 0) >= startedAt) || Object.values(store.cfg.projTomb).some((t) => t >= startedAt)) projSyncState.again = true;
    store.cfg.projects = fin.projects; store.cfg.projTomb = fin.tombstones; store.cfg.projSync = { ...c, lastSync: Date.now() }; store.save();
    Object.assign(projSyncState, { error: '', at: Date.now() });
    return { count: r.projects.length, pushed: r.pushed, lastSync: store.cfg.projSync.lastSync };
  } catch (e) {
    projSyncState.error = e.message || String(e); throw e;
  } finally {
    projSyncState.running = false;
    if (projSyncState.again) { projSyncState.again = false; projSyncSoon(); }
  }
}
function projSyncSoon() {
  const c = store.cfg.projSync || {};
  if (!c.url || !c.accId) return;   // chưa cài đồng bộ: chỉ lưu trên máy
  clearTimeout(projSyncTimer);
  projSyncTimer = setTimeout(() => {
    runProjSync().then((r) => { if (!r.queued) sendUI('proj:synced', { ok: true, ...r }); })
      .catch((e) => sendUI('proj:synced', { ok: false, error: e.message || String(e) }));
  }, Number(process.env.METATOOLS_PROJSYNC_MS) || 1500);
}

// ------------------------------------------------------------------ két sắt + khoá app (3.0 bước 4)
// Mật khẩu chính → khoá (lib/vault.js, scrypt). Máy chỉ cất kcv (mã kiểm mật khẩu) trong config, KHÔNG cất mật khẩu hay khoá,
// trừ khi bật "Ghi nhớ trên máy này" / Touch ID: khoá cất bằng safeStorage (Keychain / DPAPI). Khoá nằm trong RAM khi app đã mở.
// Đang khoá: gỡ mọi trang web khỏi cửa sổ (không huỷ), ẩn cửa sổ tách ra, chặn lệnh của giao diện, thông báo không có nội dung.
// Sao lưu: bản chụp cấu hình + token/SSH key + cookie từng hồ sơ → mã hoá → repo Git riêng (lib/vaultgit.js).
const VAULT_REMEMBER = '__vaultKey';     // khoá cất bằng safeStorage cho "Ghi nhớ trên máy này"
const VAULT_TOUCH = '__vaultTouch';      // khoá cất bằng safeStorage, chỉ lấy ra sau khi Touch ID xác nhận
const LOCK_UNIT = Number(process.env.METATOOLS_LOCK_UNIT_MS) || 60000;   // selftest rút "phút" ngắn lại
const LOCK_FREE = new Set(['app:state', 'lock:state', 'lock:unlock', 'lock:touch', 'lock:forget', 'app:peek', 'app:quit']);
const lockState = { locked: false, key: null, fails: 0, waitUntil: 0, hiddenPops: [] };
const vaultRun = { running: false };
let lastRestore = null;   // kết quả khôi phục, giao diện báo một lần sau khi nạp lại
let lastActivity = Date.now();

function vcfg() { const s = store.cfg.settings; if (!s.vault || typeof s.vault !== 'object') s.vault = {}; return s.vault; }
function vaultOn() { const v = vcfg(); return !!(v.on && v.kcv && v.salt && v.kdf); }
function autoLockMin() { const m = vcfg().autoLockMin; return typeof m === 'number' ? m : 30; }
function backupHours() { const h = vcfg().everyH; return typeof h === 'number' ? h : 6; }
function rememberAvailable() {
  if (process.env.METATOOLS_GIT_TEST === '1') return true;   // test: lib/store.js có kho giả
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    // Linux không có keyring: safeStorage chỉ "mã hoá" bằng khoá cố định → không cho ghi nhớ
    if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend && safeStorage.getSelectedStorageBackend() === 'basic_text') return false;
    return true;
  } catch (_) { return false; }
}
function touchAvailable() { try { return IS_MAC && systemPreferences.canPromptTouchID(); } catch (_) { return false; } }
function storedKey(name) { const k = V.unpackKey(store.getToken(name)); return k && V.checkKey(k, vcfg().kcv) ? k : null; }

function lockPublic() {
  const v = vcfg();
  return {
    on: vaultOn(), locked: lockState.locked, autoLockMin: autoLockMin(), everyH: backupHours(),
    remember: !!v.remember && store.hasToken(VAULT_REMEMBER), rememberAvailable: rememberAvailable(),
    touchId: !!v.touchId && store.hasToken(VAULT_TOUCH), touchAvailable: touchAvailable(), mac: IS_MAC, platform: process.platform,
    repo: v.repo && v.repo.url ? { url: v.repo.url, accId: v.repo.accId, branch: v.repo.branch || 'main' } : null,
    lastBackup: v.lastBackup || 0, lastError: v.lastError || '', running: vaultRun.running, waitUntil: lockState.waitUntil,
    hintSeen: !!store.cfg.settings.vaultHintSeen,
  };
}

function lockNow(reason) {
  if (!vaultOn() || lockState.locked) return false;
  lockState.locked = true;
  lockState.hiddenPops = [];
  for (const [k, r] of Object.entries(popped)) if (!r.win.isDestroyed() && r.win.isVisible()) { r.win.hide(); lockState.hiddenPops.push(k); }
  current = { ...current, peek: 0, overlay: false };
  layout();
  sendUI('ui:freeze', null);
  sendUI('ui:lock', lockPublic());
  updateTrayMenu();
  if (reason !== 'start') vaultBackupSoon('lock');
  return true;
}

function unlockWith(key) {
  lockState.key = key; lockState.locked = false; lockState.fails = 0; lockState.waitUntil = 0;
  lastActivity = Date.now();
  for (const k of lockState.hiddenPops) { const r = popped[k]; if (r && !r.win.isDestroyed()) r.win.showInactive(); }
  lockState.hiddenPops = [];
  sendUI('ui:lock', lockPublic());
  layout(); updateTrayMenu(); refreshBadge();
  return true;
}

async function unlockPassword(pw) {
  if (!lockState.locked) return true;
  if (Date.now() < lockState.waitUntil) throw new Error(`Sai nhiều lần. Chờ ${Math.ceil((lockState.waitUntil - Date.now()) / 1000)} giây rồi thử lại.`);
  const v = vcfg();
  const key = await V.deriveKey(String(pw || ''), v.salt, v.kdf).catch(() => null);
  if (!key || !V.checkKey(key, v.kcv)) {
    lockState.fails++;
    if (lockState.fails >= 5) lockState.waitUntil = Date.now() + Math.min(300, 15 * 2 ** (lockState.fails - 5)) * 1000;
    throw new Error('Sai mật khẩu chính.');
  }
  return unlockWith(key);
}

async function unlockTouch() {
  if (!lockState.locked) return true;
  if (!touchAvailable() || !vcfg().touchId) throw new Error('Touch ID chưa bật trên máy này. Nhập mật khẩu chính.');
  try { await systemPreferences.promptTouchID('mở khoá Tom Multitask'); } catch (_) { throw new Error('Touch ID không xác nhận (đã huỷ hoặc không khớp).'); }
  const k = storedKey(VAULT_TOUCH);
  if (!k) throw new Error('Không đọc được khoá Touch ID trên máy này. Nhập mật khẩu chính.');
  return unlockWith(k);
}

function idleMs() {
  if (process.env.METATOOLS_LOCK_UNIT_MS) return Date.now() - lastActivity;   // selftest: tính theo phím bấm trong app
  try { return powerMonitor.getSystemIdleTime() * 1000; } catch (_) { return 0; }
}
function lockTick() {
  const m = autoLockMin();
  if (!m || !vaultOn() || lockState.locked) return;
  if (idleMs() >= m * LOCK_UNIT) lockNow('idle');
}

// nội dung két: cấu hình (trừ thứ chỉ của máy này), token + SSH key của nick Git, cookie đăng nhập của từng hồ sơ
async function vaultPayload() {
  const cfg = JSON.parse(JSON.stringify(store.cfg));
  const v = cfg.settings.vault || {};
  cfg.settings.vault = { on: true, kdf: v.kdf, salt: v.salt, kcv: v.kcv, autoLockMin: v.autoLockMin, everyH: v.everyH, repo: v.repo || null };
  delete cfg.settings.updateCheckedAt;   // đổi mỗi giờ, không cần mang theo
  const secrets = {};
  for (const a of store.cfg.gitAccounts) { const t = store.getToken(a.id); if (t) secrets[a.id] = t; }
  const ut = store.getToken(UPD_SECRET); if (ut) secrets[UPD_SECRET] = ut;
  const keys = {};
  for (const a of store.cfg.gitAccounts) {
    if (a.auth !== 'ssh' || !a.keyPath) continue;
    try { keys[a.id] = { priv: fs.readFileSync(a.keyPath, 'utf8'), pub: fs.existsSync(a.keyPath + '.pub') ? fs.readFileSync(a.keyPath + '.pub', 'utf8') : '' }; } catch (_) { /* key không còn */ }
  }
  const cookies = {};
  const ord = (x) => `${x.domain}|${x.path}|${x.name}`;
  for (const p of store.cfg.profiles) {
    try { cookies[p.id] = (await setupSession(p).cookies.get({})).map(V.cookieOut).sort((a, b) => ord(a).localeCompare(ord(b))); } catch (_) { cookies[p.id] = []; }
  }
  return { kind: 'tom-multitask-vault-data', version: 1, config: cfg, secrets, keys, cookies };
}

function vaultRepo() {
  const r = vcfg().repo || {};
  const acc = store.cfg.gitAccounts.find((a) => a.id === r.accId);
  if (!r.url || !acc) throw new Error('Chưa cài repo két sắt: chọn link repo + nick Git ở Cài đặt › Két sắt.');
  return { acc, token: store.getToken(acc.id), url: r.url, branch: r.branch || 'main', workDir: path.join(app.getPath('userData'), 'vault-sync') };
}

// reason: manual (luôn đẩy) | lock | quit | timer | password (chỉ đẩy khi nội dung đổi)
async function vaultBackup(reason) {
  if (!vaultOn()) throw new Error('Chưa bật két sắt (đặt mật khẩu chính ở Cài đặt › Két sắt).');
  if (!lockState.key) throw new Error('Mở khoá app trước khi sao lưu.');
  const repo = vaultRepo();
  if (vaultRun.running) return { queued: true };
  vaultRun.running = true; sendUI('vault:status', lockPublic());
  const v = vcfg();
  try {
    const key = lockState.key;
    const payload = await vaultPayload();
    const mac = V.digest(payload, key);
    if (reason !== 'manual' && mac === v.lastMac) return { pushed: false, same: true, lastBackup: v.lastBackup || 0 };
    const r = await VG.push(repo, V.seal(payload, key, { kdf: v.kdf, salt: v.salt }));
    Object.assign(v, { lastBackup: Date.now(), lastMac: mac, lastError: '' }); store.save();
    return { pushed: r.pushed, lastBackup: v.lastBackup };
  } catch (e) {
    v.lastError = G.friendly(e.message || String(e)); store.save();
    throw new Error(v.lastError);
  } finally {
    vaultRun.running = false; sendUI('vault:status', lockPublic());
  }
}
function vaultReady() { return vaultOn() && !!lockState.key && !!(vcfg().repo || {}).url; }
function vaultBackupSoon(reason) { if (vaultReady()) vaultBackup(reason).catch((e) => console.log('[vault] sao lưu lỗi:', String(e.message).split('\n')[0])); }
function vaultTick() { const h = backupHours(); if (h && Date.now() - (vcfg().lastBackup || 0) >= h * 3600e3) vaultBackupSoon('timer'); }

async function checkMaster(pw) {
  const v = vcfg();
  const key = await V.deriveKey(String(pw || ''), v.salt, v.kdf).catch(() => null);
  if (!key || !V.checkKey(key, v.kcv)) throw new Error('Mật khẩu chính hiện tại không đúng.');
  return key;
}

function wipeKeyFiles() {
  const dir = path.join(app.getPath('userData'), 'keys');
  try { for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f)); } catch (_) { /* không có */ }
}

// khôi phục: tải file két từ repo → giải mã bằng mật khẩu chính → thay cấu hình + token + SSH key → nạp cookie vào từng hồ sơ
async function vaultRestore(a) {
  const url0 = String(a.url || '').trim();
  if (!url0) throw new Error('Dán link repo két sắt.');
  if (store.cfg.profiles.length && !a.replace) throw new Error('Máy này đang có hồ sơ. Xác nhận ghi đè để khôi phục.');
  let acc = a.accId ? store.cfg.gitAccounts.find((x) => x.id === a.accId) : null;
  let token = acc ? store.getToken(acc.id) : String(a.token || '').trim();
  const local = process.env.METATOOLS_GIT_TEST === '1' && /^(\/|file:)/.test(url0);
  if (!acc) {
    const user = String(a.user || '').trim();
    if (!user && !local) throw new Error('Nhập username của nick Git đọc được repo két sắt.');
    if (!token && !local) throw new Error('Nhập token (PAT) của nick đó (quyền đọc repo két sắt là đủ).');
    const host = local ? 'local' : ((G.normUrl(url0).match(/^https:\/\/([^/]+)\//) || [])[1] || '');
    acc = { id: 'restore', label: 'nick khôi phục', host, user, email: '', auth: 'pat' };   // nick tạm, không lưu
  }
  const text = await VG.pull({ acc, token, url: url0, branch: a.branch, workDir: path.join(app.getPath('userData'), 'vault-restore') });
  token = null;
  const h = V.parse(text);
  const key = await V.deriveKey(String(a.password || ''), h.salt, h.kdf);
  const data = V.openWithKey(text, key);   // sai mật khẩu / file bị sửa → lỗi tiếng Việt
  if (!data || data.kind !== 'tom-multitask-vault-data' || !data.config || !Array.isArray(data.config.profiles)) throw new Error('Nội dung két sắt không hợp lệ.');

  // đóng mọi trang của hồ sơ cũ (máy đang có dữ liệu, bấm Khôi phục ở Cài đặt)
  for (const pid of Object.keys(views)) destroyViews(pid);
  for (const k of Object.keys(popped)) { popped[k].closing = true; popped[k].win.close(); }
  const cfg = data.config; cfg.settings = cfg.settings || {};
  const ov = cfg.settings.vault || {};
  // ghi nhớ / Touch ID là của từng máy: máy mới phải bật lại
  cfg.settings.vault = { ...ov, on: true, remember: false, touchId: false, lastMac: '', lastError: '', lastBackup: ov.lastBackup || Date.now() };
  if (!cfg.settings.vault.repo && a.accId) cfg.settings.vault.repo = { url: url0, accId: a.accId, branch: a.branch || 'main' };
  const keyDir = path.join(app.getPath('userData'), 'keys');
  for (const ga of cfg.gitAccounts || []) {
    const k = data.keys && data.keys[ga.id];
    if (!k || !k.priv) continue;
    fs.mkdirSync(keyDir, { recursive: true });
    const kp = path.join(keyDir, `${ga.id}_ed25519`);
    fs.writeFileSync(kp, k.priv, { mode: 0o600 }); if (k.pub) fs.writeFileSync(kp + '.pub', k.pub);
    await G.fixKeyAcl(kp);
    ga.keyPath = kp;
  }
  fs.writeFileSync(store.cfgPath, JSON.stringify(cfg, null, 2), { encoding: 'utf8', mode: 0o600 });
  store.reload();
  let tokFail = 0;
  for (const [id, t] of Object.entries(data.secrets || {})) { try { store.setToken(id, t); } catch (_) { tokFail++; } }
  store.save();
  let cOk = 0, cFail = 0;
  for (const p of store.cfg.profiles) {
    const ses = setupSession(p);
    for (const c of (data.cookies || {})[p.id] || []) {
      const d = V.cookieToSet(c); if (!d) continue;
      try { await ses.cookies.set(d); cOk++; } catch (_) { cFail++; }
    }
    await ses.cookies.flushStore().catch(() => {});
  }
  lockState.key = key; lockState.locked = false; lockState.hiddenPops = [];
  events.length = 0;
  for (const k of Object.keys(unread)) delete unread[k];
  for (const k of Object.keys(gmailSeen)) delete gmailSeen[k];
  for (const k of Object.keys(slept)) delete slept[k];
  current = { profileId: (store.cfg.profiles[0] || {}).id || null, tab: 'slack', overlay: false, peek: 0 };
  applyTheme(); refreshBadge(); updateTrayMenu();
  // nạp lại giao diện (như mở app lần đầu), chạy ngầm các app báo tin
  setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); for (const p of store.cfg.profiles) warmUp(p); gmailPollAll(); }, 300);
  lastRestore = { profiles: store.cfg.profiles.length, accounts: (store.cfg.gitAccounts || []).length, cookies: cOk, cookieFailed: cFail, tokenFailed: tokFail };
  return lastRestore;
}

const vaultHandlers = {
  'lock:state': () => lockPublic(),
  'lock:unlock': (a) => unlockPassword(a.password),
  'lock:touch': () => unlockTouch(),
  'lock:now': () => { if (!vaultOn()) throw new Error('Đặt mật khẩu chính ở Cài đặt › Két sắt để dùng khoá app.'); return lockNow('manual'); },
  // quên mật khẩu chính: mở được app nhưng MẤT mọi đăng nhập + token trên máy này (không thì khoá vô nghĩa)
  'lock:forget': async (a) => {
    if (a.confirm !== 'XOA') throw new Error('Cần xác nhận.');
    for (const pid of Object.keys(views)) destroyViews(pid);
    for (const p of store.cfg.profiles) { try { await session.fromPartition(partitionOf(p)).clearStorageData(); } catch (_) { /* tiếp */ } }
    for (const g of store.cfg.gitAccounts) store.setToken(g.id, null);
    for (const id of [UPD_SECRET, VAULT_REMEMBER, VAULT_TOUCH]) store.setToken(id, null);
    wipeKeyFiles();
    const v = vcfg();
    store.cfg.settings.vault = { on: false, repo: v.repo || null, autoLockMin: v.autoLockMin, everyH: v.everyH };
    store.save();
    lockState.key = null; lockState.locked = false; lockState.fails = 0; lockState.waitUntil = 0;
    for (const k of lockState.hiddenPops) { const r = popped[k]; if (r && !r.win.isDestroyed()) r.win.close(); }
    lockState.hiddenPops = [];
    sendUI('ui:lock', lockPublic()); layout(); updateTrayMenu();
    return true;
  },
  // đặt / đổi mật khẩu chính (đổi = khoá mới, salt mới; lần sao lưu sau mã hoá bằng mật khẩu mới)
  'vault:setPassword': async (a) => {
    const pw = String(a.password || '');
    if (a.confirm !== undefined && pw !== String(a.confirm)) throw new Error('Hai lần nhập mật khẩu không khớp.');
    if (vaultOn()) await checkMaster(a.old);
    const n = await V.newKey(pw).catch((e) => { throw new Error(e.code === 'WEAK' ? e.message : 'Không tạo được khoá: ' + e.message); });
    const v = vcfg();
    Object.assign(v, { on: true, kdf: n.kdf, salt: n.salt, kcv: n.kcv, lastMac: '' });
    if (typeof v.autoLockMin !== 'number') v.autoLockMin = 30;
    if (typeof v.everyH !== 'number') v.everyH = 6;
    lockState.key = n.key; lockState.locked = false;
    if (v.remember) store.setToken(VAULT_REMEMBER, V.packKey(n.key));
    if (v.touchId) store.setToken(VAULT_TOUCH, V.packKey(n.key));
    store.cfg.settings.vaultHintSeen = true;
    store.save(); updateTrayMenu();
    vaultBackupSoon('password');
    return lockPublic();
  },
  'vault:off': async (a) => {
    if (!vaultOn()) return lockPublic();
    await checkMaster(a.password);
    const v = vcfg(); v.on = false; v.remember = false; v.touchId = false;
    store.setToken(VAULT_REMEMBER, null); store.setToken(VAULT_TOUCH, null);
    lockState.key = null; store.save(); updateTrayMenu();
    return lockPublic();
  },
  'vault:setLock': (a) => {
    const v = vcfg();
    if (a.autoLockMin !== undefined) v.autoLockMin = Math.max(0, Math.min(24 * 60, Math.round(Number(a.autoLockMin) || 0)));
    if (a.everyH !== undefined) v.everyH = Math.max(0, Math.min(168, Math.round(Number(a.everyH) || 0)));
    store.save(); return lockPublic();
  },
  'vault:remember': (a) => {
    const v = vcfg();
    if (a.on) {
      if (!vaultOn() || !lockState.key) throw new Error('Đặt mật khẩu chính trước.');
      if (!rememberAvailable()) throw new Error('Máy này không có kho bảo mật (Keychain / DPAPI) để ghi nhớ.');
      store.setToken(VAULT_REMEMBER, V.packKey(lockState.key)); v.remember = true;
    } else { store.setToken(VAULT_REMEMBER, null); v.remember = false; }
    store.save(); return lockPublic();
  },
  'vault:touch': async (a) => {
    const v = vcfg();
    if (a.on) {
      if (!vaultOn() || !lockState.key) throw new Error('Đặt mật khẩu chính trước.');
      if (!touchAvailable()) throw new Error('Máy này không có Touch ID.');
      try { await systemPreferences.promptTouchID('bật mở khoá bằng Touch ID'); } catch (_) { throw new Error('Touch ID không xác nhận.'); }
      store.setToken(VAULT_TOUCH, V.packKey(lockState.key)); v.touchId = true;
    } else { store.setToken(VAULT_TOUCH, null); v.touchId = false; }
    store.save(); return lockPublic();
  },
  'vault:setRepo': (a) => {
    const acc = store.cfg.gitAccounts.find((x) => x.id === a.accId);
    if (!acc) throw new Error('Chọn nick Git dùng để sao lưu (thêm nick ở Cài đặt › Git nếu chưa có).');
    const url = G.normUrl(String(a.url || ''), acc);
    const branch = String(a.branch || 'main').trim() || 'main';
    if (!/^[\w./-]+$/.test(branch)) throw new Error('Tên nhánh không hợp lệ.');
    const v = vcfg(); v.repo = { url, accId: acc.id, branch }; v.lastMac = ''; store.save();
    return lockPublic();
  },
  'vault:backup': () => vaultBackup('manual'),
  'vault:restore': (a) => vaultRestore(a),
  'vault:hintSeen': () => { store.cfg.settings.vaultHintSeen = true; store.save(); return true; },
};

const handlers = {
  'app:state': () => publicState(),
  ...vaultHandlers,
  'app:relayout': () => { layout(); for (const r of Object.values(popped)) popLayout(r); return true; },
  'app:show': (a) => {
    let tab = a.tab || current.tab; if (tab === 'google' || tab === 'web') tab = 'browser';   // tên tab cũ (≤ 2.8)
    current = { ...current, profileId: a.profileId ?? current.profileId, tab, overlay: !!a.overlay };
    if (a.markRead && current.profileId && win && win.isVisible()) {
      // the user opened this app of this profile: its notifications count as read (Gmail: when the Gmail tab is the one shown)
      const p = profile(current.profileId);
      if (NOTIFY_KINDS.includes(tab)) markRead(current.profileId, tab);
      else if (tab === 'browser' && p && B.isGmail((tabOfSlot(p, slotOf(p, 'browser') || '') || {}).url)) markRead(current.profileId, 'google');
    }
    layout(!!a.focus && win && win.isFocused());
    return true;
  },
  // ---- trình duyệt có tab (3.0)
  'br:state': (a) => { const p = profile(a.profileId); return p ? browserPublic(p) : null; },
  'br:new': (a) => {
    const p = profile(a.profileId); if (!p) throw new Error('Không có hồ sơ này.');
    const url = a.url ? B.normalizeAddress(a.url) : 'about:blank';
    const t = newTab(p, url); current = { ...current, profileId: p.id, tab: 'browser' }; layout(true);
    return t;
  },
  'br:activate': (a) => {
    const p = profile(a.profileId); if (!p) return false;
    const st = browserOf(p); if (!st.tabs.some((t) => t.id === a.id)) return false;
    st.active = a.id; saveSoon(); sendBrowser(p);
    const rec = popped[popKey(p.id, 'tab:' + a.id)];
    if (rec) { rec.win.show(); rec.win.focus(); return true; }
    current = { ...current, profileId: p.id, tab: 'browser' }; layout(true);
    return true;
  },
  'br:close': (a) => { const p = profile(a.profileId); return p ? closeTab(p, a.id) : false; },
  'br:move': (a) => {
    const p = profile(a.profileId); if (!p) return false;
    const st = browserOf(p); const i = st.tabs.findIndex((t) => t.id === a.id); const j = Math.max(0, Math.min(st.tabs.length - 1, Number(a.to)));
    if (i < 0 || !Number.isInteger(j)) return false;
    const [t] = st.tabs.splice(i, 1); st.tabs.splice(j, 0, t); store.save(); sendBrowser(p); return true;
  },
  'br:pin': (a) => { const p = profile(a.profileId); const t = p && browserOf(p).tabs.find((x) => x.id === a.id); if (!t) return false; t.pinned = !!a.on; store.save(); sendBrowser(p); return true; },
  'br:go': (a) => {
    const p = profile(a.profileId); if (!p) return false;
    const url = B.normalizeAddress(a.url); if (!url) return false;
    const st = browserOf(p); const t = st.tabs.find((x) => x.id === (a.id || st.active)); if (!t) return false;
    const v = ensureView(p, 'tab:' + t.id); v.webContents.loadURL(url === 'about:blank' ? url : withAuthUser(url, p)).catch(() => {});
    t.url = url; saveSoon(); layout(true);
    return url;
  },
  // ---- tách cửa sổ (3.0)
  'pop:out': (a) => {
    const p = profile(a.profileId); if (!p) throw new Error('Không có hồ sơ này.');
    const slot = a.slot || slotOf(p, a.kind || current.tab);
    popOut(p.id, slot, a.at);
    return poppedList();
  },
  'pop:dock': (a) => dock(popKey(a.profileId, a.slot), a.show !== false),
  'pop:focus': (a) => { const rec = popped[popKey(a.profileId, a.slot)]; if (!rec) return false; rec.win.show(); rec.win.focus(); return true; },
  'app:setTheme': (a) => {
    const t = ['light', 'dark'].includes(a.theme) ? a.theme : ''; store.cfg.settings.theme = t; store.save(); applyTheme();
    for (const r of Object.values(popped)) if (!r.win.isDestroyed()) r.win.webContents.send('pop:state', { reload: true });
    return t;
  },
  // bật/tắt báo tin từng app của một hồ sơ (Cài đặt › Thông báo) mà không phải lưu lại cả hồ sơ
  'prof:notify': (a) => {
    const p = profile(a.id); if (!p) throw new Error('Không có hồ sơ này.');
    if (a.app === undefined) p.notify = !!a.on;
    else if (NOTIFY_KINDS.includes(a.app)) p.notifyApps = { ...(p.notifyApps || {}), [a.app]: !!a.on };
    store.save(); refreshBadge(); warmUp(p); if (notifyOn(p, 'google')) gmailPoll(p);
    return p;
  },
  // bảng hồ sơ (di chuột vào nút Hồ sơ) trượt ra: web view là lớp nằm TRÊN giao diện HTML nên bảng không đè lên được.
  // 2.6.0 đẩy web view sang phải → trang bị co lại rồi giãn ra mỗi lần rê chuột (sếp thấy khó chịu). 2.7.0: chụp ảnh trang,
  // giao diện hiện ảnh đó đúng chỗ cũ, gỡ web view ra cho bảng trượt đè lên; đóng bảng thì gắn lại, kích thước trang không đổi.
  'app:peek': async (a) => {
    const open = !!(a && a.w);
    const seq = ++peekSeq;
    if (!open) {
      if (!current.peek) return true;
      current.peek = 0; layout();
      setTimeout(() => { if (seq === peekSeq) sendUI('ui:freeze', null); }, 80);   // web view gắn lại xong mới bỏ ảnh → không nháy
      return true;
    }
    if (current.peek) return true;
    const v = shownView();
    if (v) {
      for (let i = 0; i < 2; i++) {   // chụp đôi khi lỗi thoáng qua (GPU bận): thử lại 1 lần
        try {
          const img = await v.webContents.capturePage();
          if (seq !== peekSeq) return true;   // bảng đã đóng trong lúc chụp
          if (img.isEmpty()) break;            // trang chưa vẽ gì: khỏi ảnh nền
          const z = zoomOf(win.webContents); const vb = v.getBounds();   // ảnh đặt bằng CSS px của khung app (đã zoom)
          sendUI('ui:freeze', { src: 'data:image/jpeg;base64,' + img.toJPEG(85).toString('base64'), bounds: { x: vb.x / z, y: vb.y / z, width: vb.width / z, height: vb.height / z } });
          break;
        } catch (e) { console.log('[peek] capture failed:', e.message); }   // chụp lỗi: vẫn mở bảng, chỉ thiếu ảnh nền
      }
    }
    if (seq !== peekSeq) return true;
    current.peek = 1; layout();
    return true;
  },
  // ---- dự án (2.6.0)
  'proj:save': (a) => {
    const d = a || {};
    const name = String(d.name || '').trim();
    if (!name) throw new Error('Đặt tên cho dự án.');
    const STATUS = PROJ_STATUS;
    const due = String(d.due || '').trim();
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Hạn chót dạng năm-tháng-ngày.');
    const ids = new Set(store.cfg.profiles.map((p) => p.id));
    const tasks = (Array.isArray(d.tasks) ? d.tasks : []).filter((t) => t && String(t.text || '').trim()).slice(0, 200)
      .map((t) => ({ id: t.id || Store.id(), text: String(t.text).trim().slice(0, 300), done: !!t.done }));
    const vals = {
      name: name.slice(0, 120), status: STATUS.includes(d.status) ? d.status : (d.id ? 'doing' : 'todo'), due, owner: String(d.owner || '').trim().slice(0, 80),
      progress: Math.max(0, Math.min(100, Math.round(Number(d.progress) || 0))), note: String(d.note || '').slice(0, 4000),
      link: String(d.link || '').trim().slice(0, 500), profileIds: (Array.isArray(d.profileIds) ? d.profileIds : []).filter((x) => ids.has(x)), tasks, updatedAt: Date.now(),
    };
    let pr = d.id && store.cfg.projects.find((x) => x.id === d.id);
    if (pr) Object.assign(pr, vals); else { pr = { id: Store.id(), ...vals, createdAt: Date.now() }; store.cfg.projects.push(pr); }
    store.save(); projSyncSoon(); return pr;
  },
  // 3.0 bước 3: sửa nhanh một phần dự án (kéo thẻ sang cột khác, tick việc, ghi chú, hạn chót trong ngăn chi tiết)
  'proj:patch': (a) => {
    const pr = store.cfg.projects.find((x) => x.id === (a && a.id)); if (!pr) throw new Error('Không có dự án này (có thể máy khác vừa xoá, bấm Đồng bộ).');
    if (a.status !== undefined) {
      if (!PROJ_STATUS.includes(a.status)) throw new Error('Trạng thái không hợp lệ.');
      pr.status = a.status; if (a.status === 'done') pr.progress = 100;
    }
    if (a.progress !== undefined) pr.progress = Math.max(0, Math.min(100, Math.round(Number(a.progress) || 0)));
    if (a.due !== undefined) { const due = String(a.due || '').trim(); if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Hạn chót dạng năm-tháng-ngày.'); pr.due = due; }
    if (a.note !== undefined) pr.note = String(a.note || '').slice(0, 4000);
    if (a.task) {
      const t = (pr.tasks || []).find((x) => x.id === a.task.id); if (!t) throw new Error('Không có việc này.');
      t.done = !!a.task.done;
    }
    if (a.addTask) { const text = String(a.addTask).trim().slice(0, 300); if (text) pr.tasks = [...(pr.tasks || []), { id: Store.id(), text, done: false }].slice(0, 200); }
    pr.updatedAt = Date.now();
    store.save(); projSyncSoon(); return pr;
  },
  'proj:delete': (a) => { const n = store.cfg.projects.length; store.cfg.projects = store.cfg.projects.filter((x) => x.id !== (a && a.id)); if (a && a.id) store.cfg.projTomb[a.id] = Date.now(); store.save(); projSyncSoon(); return n !== store.cfg.projects.length; },
  'proj:syncCfg': (a) => {
    const acc = store.cfg.gitAccounts.find((x) => x.id === (a && a.accId));
    if (!acc) throw new Error('Chọn nick Git dùng để đồng bộ (tạo nick ở tab Git nếu chưa có).');
    const url = G.normUrl(String(a.url || ''), acc); const branch = String(a.branch || 'main').trim() || 'main';
    if (!/^[\w./-]+$/.test(branch)) throw new Error('Tên nhánh không hợp lệ.');
    store.cfg.projSync = { ...store.cfg.projSync, accId: acc.id, url, branch }; store.save(); return store.cfg.projSync;
  },
  'proj:sync': async () => runProjSync(),
  'proj:syncState': () => ({ ...projSyncState }),
  'app:nav': (a) => {
    const p = profile(a.profileId); if (!p) return false;
    let kind = a.kind; if (kind === 'google' || kind === 'web') kind = 'browser';
    const slot = a.slot || slotOf(p, kind); if (!slot) return false;
    const v = ensureView(p, slot); const wc = v.webContents;
    if (a.action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if (a.action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    else if (a.action === 'reload') wc.reload();
    else if (a.action === 'home') {
      const t = kindOfSlot(slot) === 'browser' ? tabOfSlot(p, slot) : null;
      wc.loadURL(t ? (t.kind === 'gmail' ? B.gmailUrl(p) : t.kind === 'start' ? t.url : googleHome(p)) : homeOf(p, slot));
    } else if (a.action === 'external') { const u = wc.getURL(); if (/^https?:\/\//.test(u)) shell.openExternal(u); }
    return true;
  },
  'prof:save': (a) => {
    const d = a || {};
    const name = String(d.name || '').trim();
    if (!name) throw new Error('Đặt tên cho hồ sơ (ví dụ: Công ty, Khách A).');
    const gmail = String(d.gmail || '').trim();
    if (gmail && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(gmail)) throw new Error('Gmail không hợp lệ.');
    const old = d.id && profile(d.id);
    // trường không gửi lên (form cũ / test) thì giữ giá trị đang có, không xoá
    const keep = (k, def) => (d[k] === undefined && old ? old[k] : (d[k] === undefined ? def : d[k]));
    const vals = { name, color: d.color || '#7c4dff', slackUrl: cleanSlackUrl(d.slackUrl), gmail, trelloUrl: cleanTrelloUrl(d.trelloUrl), discordUrl: cleanDiscordUrl(d.discordUrl), notify: d.notify !== false, logo: cleanLogo(d.logo),
      teams: !!keep('teams', false), teamsUrl: cleanTeamsUrl(keep('teamsUrl', '')), startPages: B.cleanStartPages(keep('startPages', [])),
      notifyApps: Object.fromEntries(NOTIFY_KINDS.filter((k) => d.notifyApps && typeof d.notifyApps[k] === 'boolean').map((k) => [k, d.notifyApps[k]])) };
    let p = old;
    if (p) {
      const slackChanged = p.slackUrl !== vals.slackUrl;
      const trelloChanged = (p.trelloUrl || '') !== vals.trelloUrl;
      const discordChanged = (p.discordUrl || '') !== vals.discordUrl;
      const teamsChanged = (p.teamsUrl || '') !== vals.teamsUrl;
      PROFILE_FIELDS.forEach((k) => { p[k] = vals[k]; });
      if (slackChanged && views[p.id] && views[p.id].slack) views[p.id].slack.webContents.loadURL(p.slackUrl || 'https://app.slack.com/client');
      if (trelloChanged && views[p.id] && views[p.id].trello) views[p.id].trello.webContents.loadURL(trelloHome(p));
      if (discordChanged && views[p.id] && views[p.id].discord) views[p.id].discord.webContents.loadURL(discordHome(p));
      if (teamsChanged && views[p.id] && views[p.id].teams) views[p.id].teams.webContents.loadURL(teamsHome(p));
      if (!p.teams) {   // tắt Teams: đóng cửa sổ riêng + view của Teams
        if (popped[popKey(p.id, 'teams')]) popped[popKey(p.id, 'teams')].win.close();
        const tv = views[p.id] && views[p.id].teams;
        if (tv) { if (win.contentView.children.includes(tv)) win.contentView.removeChildView(tv); delete views[p.id].teams; tv.webContents.close(); }
        if (unread[p.id]) delete unread[p.id].teams;
        if (current.profileId === p.id && current.tab === 'teams') current = { ...current, tab: 'slack' };
      }
      B.syncProfile(browserOf(p), p); sendBrowser(p);
    } else {
      p = { id: Store.id(), ...vals, createdAt: Date.now() };
      store.cfg.profiles.push(p);
      browserOf(p);
    }
    store.save(); updateTrayMenu(); refreshBadge(); layout();
    warmUp(p);   // vừa bật báo tin: chạy ngầm luôn
    if (notifyOn(p, 'google')) gmailPoll(p);
    return p;
  },
  'prof:delete': async (a) => {
    const p = profile(a.id); if (!p) return false;
    const usedBy = store.cfg.pairs.filter((x) => x.profileId === p.id).length;
    destroyViews(p.id);
    if (a.wipe) await session.fromPartition(partitionOf(p)).clearStorageData();
    store.cfg.profiles = store.cfg.profiles.filter((x) => x.id !== p.id);
    store.cfg.projects.forEach((pr) => { pr.profileIds = (pr.profileIds || []).filter((x) => x !== p.id); });
    store.cfg.gitAccounts.forEach((g) => { if (g.profileId === p.id) g.profileId = null; });
    store.cfg.pairs.forEach((x) => { if (x.profileId === p.id) x.profileId = null; });
    delete unread[p.id]; delete gmailSeen[p.id]; delete store.cfg.browser[p.id]; delete slept[p.id]; delete lastSeen[p.id];
    for (const k of Object.keys(store.cfg.popouts)) if (k.startsWith(p.id + '|')) delete store.cfg.popouts[k];
    store.save(); updateTrayMenu(); refreshBadge();
    if (current.profileId === p.id) current = { ...current, profileId: null };
    layout();
    return { usedBy };
  },
  'prof:move': (a) => {
    const list = store.cfg.profiles; const i = list.findIndex((p) => p.id === a.id); const j = i + (a.dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]]; store.save(); updateTrayMenu();
    return true;
  },
  'feed:list': () => events.slice(0, 300),
  'feed:readAll': (a) => { events.forEach((e) => { if ((!a || !a.profileId || e.p === a.profileId) && (!a || !a.kind || (e.k || 'slack') === a.kind)) e.read = true; }); refreshBadge(); return true; },
  // 3.0.1: xoá theo bộ lọc đang chọn (hồ sơ / dịch vụ; không lọc = tất cả), trả lại các tin đã xoá để "Hoàn tác"
  'feed:clear': (a) => {
    const hit = (e) => (!a || !a.profileId || e.p === a.profileId) && (!a || !a.kind || (e.k || 'slack') === a.kind);
    const removed = events.filter(hit); const keep = events.filter((e) => !hit(e));
    events.length = 0; events.push(...keep); refreshBadge();
    return removed;
  },
  'feed:restore': (a) => {
    const have = new Set(events.map((e) => e.id)); const ids = new Set(store.cfg.profiles.map((p) => p.id));
    const back = (Array.isArray(a && a.events) ? a.events : []).filter((e) => e && Number.isFinite(e.id) && !have.has(e.id) && ids.has(e.p))
      .map((e) => ({ id: e.id, p: e.p, k: e.k, t: String(e.t || '').slice(0, 200), b: String(e.b || '').slice(0, 500), at: Number(e.at) || Date.now(), read: !!e.read }));
    events.push(...back); events.sort((x, y) => y.at - x.at || y.id - x.id); events.length = Math.min(events.length, 500);
    refreshBadge();
    return back.length;
  },
  'feed:open': (a) => {
    const ev = events.find((e) => e.id === a.id); if (!ev) return false;
    ev.read = true; openApp(ev.p, ev.k || 'slack'); refreshBadge();
    return true;
  },
  'feed:read': (a) => { const ev = events.find((e) => e.id === a.id); if (!ev) return false; ev.read = true; refreshBadge(); return true; },
  'app:setSleep': (a) => { const m = Math.max(0, Math.min(240, Math.round(Number(a && a.min) || 0))); store.cfg.settings.sleepMin = m; store.save(); return m; },
  'app:setLogin': (a) => { app.setLoginItemSettings({ openAtLogin: !!a.on, openAsHidden: true, args: ['--hidden'] }); return app.getLoginItemSettings().openAtLogin; },
  'app:export': async () => {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'metatools_ho_so.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, JSON.stringify(store.exportData(), null, 2), 'utf8');
    return r.filePath;
  },
  'app:import': async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    for (const p of (data && Array.isArray(data.profiles) ? data.profiles : [])) { try { p.logo = cleanLogo(p.logo); } catch { p.logo = ''; } }   // bad logo in a file: drop it, keep the profile
    const res = store.importData(data);
    updateTrayMenu(); refreshBadge();
    return res;
  },
  'app:openExternal': (a) => { if (/^https:\/\//.test(a.url)) shell.openExternal(a.url); return true; },
  'tr:again': (a) => { if (!lastTr) return false; const p = profile(lastTr.profileId); if (p) doTranslate(p, lastTr.wc, lastTr.text, a.to || 'en', lastTr.editable); return true; },
  'tr:open': () => { if (!lastTr) return false; const p = profile(lastTr.profileId); if (!p) return false; openInBrowser(p, trWebUrl(lastTr.text, lastTr.to || 'en')); return true; },
  'tr:replace': async (a) => {
    if (!lastTr || !lastTr.editable || lastTr.wc.isDestroyed()) throw new Error('Không còn ô soạn tin để thay chữ.');
    const rec = popped[popKey(lastTr.wc.__mtProfile, lastTr.wc.__mtSlot)];
    if (rec) rec.win.focus(); else { current = { ...current, overlay: false, peek: 0 }; layout(); }
    lastTr.wc.focus();
    await new Promise((r) => setTimeout(r, 60));
    lastTr.wc.replace(String(a.text || lastTr.result || ''));
    return true;
  },
  'app:quit': () => { quitting = true; app.quit(); return true; },
  'upd:state': () => updPublic(),
  'upd:check': () => checkUpdate(false),
  'upd:download': () => downloadUpdate(),
  'upd:restart': () => restartToUpdate(),
  'upd:setAuto': (a) => { store.cfg.settings.autoUpdate = !!a.on; store.save(); return !!a.on; },
  'upd:setToken': (a) => {
    const t = String(a.token || '').trim();
    if (!/^[A-Za-z0-9_]{20,255}$/.test(t)) throw new Error('Token không đúng dạng (github_pat_… hoặc ghp_…).');
    store.setToken(UPD_SECRET, t);
    store.cfg.settings.updateTokenAcc = null; store.save();
    updSet({ state: 'idle', error: '', check: null });
    return updPublic();
  },
  'upd:clearToken': () => { store.setToken(UPD_SECRET, null); updSet({ state: 'idle', error: '', check: null }); return updPublic(); },
  'upd:useAcc': (a) => {
    if (a.id && !updAccs().some((x) => x.id === a.id)) throw new Error('Nick này không có PAT github.com.');
    store.cfg.settings.updateTokenAcc = a.id || null; store.save();
    updSet({ state: 'idle', error: '', check: null });
    return updPublic();
  },
  'upd:openFull': () => { const u = upd.check && (upd.check.fullUrl || null); if (u) shell.openExternal(u); return !!u; },

  // ---------------------------------------------------------------- git
  'git:state': async () => ({
    gitVersion: await G.gitVersion(),
    accounts: store.cfg.gitAccounts.map((a) => ({ ...a, hasToken: store.hasToken(a.id), pub: a.auth === 'ssh' && a.keyPath ? G.readPub(a.keyPath) : '', status: gitStatus[a.id] || null })),
    pairs: store.cfg.pairs, profilePairs: Object.fromEntries(store.cfg.profiles.map((p) => [p.id, p.gitPair || null])), prepared, task: task && { id: task.id, title: task.title, done: task.done, ok: task.ok, count: task.lines.length, pairId: task.pairId, kind: task.kind, last: task.lines[task.lines.length - 1] || null },
    // 3.0 bước 3: một nick kéo chung + mỗi hồ sơ một nick đẩy
    pullAcc: store.cfg.settings.gitPullAcc || null, profilePush: Object.fromEntries(store.cfg.profiles.map((p) => [p.id, p.gitPush || null])),
    legacyPull: (store.cfg.settings.legacyPullAccs || []).map((x) => ({ ...x, profileName: (profile(x.profileId) || {}).name || x.profileName })), legacySeen: !!store.cfg.settings.legacyPullSeen,
    resolved: Object.fromEntries(store.cfg.pairs.map((x) => { const r = GA.resolve(store.cfg, x); return [x.id, { src: r.srcId, dst: r.dstId, error: r.error }]; })),
  }),
  'git:setPull': (a) => {
    const acc = a.accId ? store.cfg.gitAccounts.find((x) => x.id === a.accId) : null;
    if (a.accId && !acc) throw new Error('Không có nick này.');
    const clash = acc && store.cfg.profiles.filter((p) => p.gitPush === acc.id).map((p) => p.name);
    if (clash && clash.length) throw new Error(`Nick này đang là nick đẩy của hồ sơ ${clash.join(', ')}. Nick kéo phải khác nick đẩy.`);
    store.cfg.settings.gitPullAcc = acc ? acc.id : null;
    store.cfg.pairs.forEach((x) => { if (acc) x.srcAcc = acc.id; delete prepared[x.id]; });   // trường cũ: 2.8 vẫn đọc được
    store.save(); return store.cfg.settings.gitPullAcc;
  },
  'git:setPush': (a) => {
    const p = profile(a.profileId); if (!p) throw new Error('Không có hồ sơ này.');
    const acc = a.accId ? store.cfg.gitAccounts.find((x) => x.id === a.accId) : null;
    if (a.accId && !acc) throw new Error('Không có nick này.');
    if (acc && acc.id === store.cfg.settings.gitPullAcc) throw new Error('Đây là nick kéo chung. Nick đẩy của hồ sơ phải là nick khác.');
    p.gitPush = acc ? acc.id : null;
    if (acc) p.gitPair = { ...(p.gitPair || {}), srcAcc: store.cfg.settings.gitPullAcc || (p.gitPair || {}).srcAcc, dstAcc: acc.id };   // trường cũ cho 2.8
    let moved = 0;
    store.cfg.pairs.forEach((x) => { if (x.profileId === p.id) { if (acc && x.dstAcc !== acc.id) { x.dstAcc = acc.id; moved++; } delete prepared[x.id]; } });
    store.save(); return { gitPush: p.gitPush, moved };
  },
  'git:legacySeen': () => { store.cfg.settings.legacyPullSeen = true; store.save(); return true; },
  // kiểm dấu vết nguồn trong nội dung commit (ô soạn ở ngăn Đẩy, kiểm khi gõ)
  'git:trace': (a) => {
    const pair = store.cfg.pairs.find((x) => x.id === a.pairId); if (!pair) return { hits: [] };
    const r = GA.resolve(store.cfg, pair); const pr = prepared[pair.id];
    return { hits: G.traceInMessage(String(a.message || ''), r.src, pair.srcUrl, pr && pr.sha) };
  },
  'git:saveAccount': async (a) => {
    const d = a || {};
    const label = String(d.label || '').trim(); const host = String(d.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const user = String(d.user || '').trim(); const email = String(d.email || '').trim();
    if (!label) throw new Error('Đặt tên gợi nhớ cho nick (ví dụ: Github cá nhân, Gitlab công ty).');
    if (!/^[a-z0-9.-]+(:\d+)?$/.test(host)) throw new Error('Máy chủ không hợp lệ (github.com, gitlab.com, gitlab.congty.vn...).');
    if (!user) throw new Error('Thiếu username của nick.');
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('Email không hợp lệ (email này đứng tên các commit đẩy lên bằng nick này).');
    const auth = d.auth === 'ssh' ? 'ssh' : 'pat';
    let acc = d.id && store.cfg.gitAccounts.find((x) => x.id === d.id);
    if (!acc) { acc = { id: Store.id(), createdAt: Date.now() }; store.cfg.gitAccounts.push(acc); }
    Object.assign(acc, { label, host, user, email, auth, profileId: d.profileId || acc.profileId || null });
    if (auth === 'pat' && d.token) store.setToken(acc.id, String(d.token).trim());
    if (auth === 'ssh') {
      if (d.keyPath) acc.keyPath = d.keyPath;
      if (!acc.keyPath) acc.keyPath = path.join(app.getPath('userData'), 'keys', `${acc.id}_ed25519`);
      await G.genKey(acc.keyPath, `metatools-${label.replace(/\s+/g, '_')} ${email}`);
    }
    delete gitStatus[acc.id];
    store.save();
    return { id: acc.id, pub: auth === 'ssh' ? G.readPub(acc.keyPath) : '' };
  },
  'git:chooseKey': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Chọn file SSH private key (không phải file .pub)', properties: ['openFile', 'showHiddenFiles'] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (r.filePaths[0].endsWith('.pub')) throw new Error('Đây là public key. Hãy chọn file private key (cùng tên, không có .pub).');
    return r.filePaths[0];
  },
  'git:deleteAccount': (a) => {
    const used = GA.usage(store.cfg, a.id);
    if (used.length) throw new Error('Nick đang được dùng làm ' + used.join(', ') + '. Đổi sang nick khác trước khi xoá.');
    const acc = store.cfg.gitAccounts.find((x) => x.id === a.id);
    store.cfg.gitAccounts = store.cfg.gitAccounts.filter((x) => x.id !== a.id);
    store.setToken(a.id, null);
    if (acc && acc.keyPath && acc.keyPath.startsWith(path.join(app.getPath('userData'), 'keys'))) {
      for (const f of [acc.keyPath, acc.keyPath + '.pub']) { try { fs.unlinkSync(f); } catch (_) { /* gone */ } }
    }
    store.save();
    return true;
  },
  'git:verify': async (a) => {
    const acc = store.cfg.gitAccounts.find((x) => x.id === a.id); if (!acc) throw new Error('Không có nick này.');
    try {
      const who = await G.verify(acc, store.getToken(acc.id));
      gitStatus[acc.id] = { ok: true, who: who.login, expires: who.expires, msg: 'Đúng nick', at: Date.now() };
    } catch (e) {
      gitStatus[acc.id] = { ok: false, who: '', msg: e.message, at: Date.now() };
    }
    return gitStatus[acc.id];
  },
  'git:savePair': (a) => {
    const d = a || {};
    const name = String(d.name || '').trim();
    if (!name) throw new Error('Đặt tên cho dự án.');
    // 3.0 bước 3: kéo bằng nick chung, đẩy bằng nick của hồ sơ (srcAcc/dstAcc gửi lên bị bỏ qua, chỉ ghi lại cho 2.8)
    const r = GA.resolve(store.cfg, { profileId: d.profileId });
    if (r.error) throw new Error(r.error);
    const { src, dst } = r;
    const srcUrl = G.normUrl(d.srcUrl, src); const dstUrl = G.normUrl(d.dstUrl, dst);
    if (!['newest', 'fixed', 'pattern'].includes(d.srcMode)) d.srcMode = 'newest';
    if (!['same', 'fixed', 'prefix'].includes(d.dstMode)) d.dstMode = 'same';
    if (d.srcMode !== 'newest' && !String(d.srcBranch || '').trim()) throw new Error('Nhập tên nhánh nguồn (hoặc mẫu, ví dụ release/*).');
    if (d.dstMode === 'fixed' && !String(d.dstBranch || '').trim()) throw new Error('Nhập tên nhánh đích.');
    let p = d.id && store.cfg.pairs.find((x) => x.id === d.id);
    if (!p) { p = { id: Store.id(), createdAt: Date.now() }; store.cfg.pairs.push(p); }
    Object.assign(p, {
      name, color: d.color || '#26a69a', profileId: d.profileId || p.profileId || null,
      srcAcc: src.id, srcUrl, srcMode: d.srcMode, srcBranch: String(d.srcBranch || '').trim(),
      dstAcc: dst.id, dstUrl, dstMode: d.dstMode, dstBranch: String(d.dstBranch || '').trim(),
      message: String(d.message || '').trim() || G.DEFAULT_MESSAGE,
    });
    delete prepared[p.id];
    store.save();
    return p;
  },
  // 2.8: one nick pair per profile (source -> target); every project of the profile uses it
  // 3.0: lệnh cũ (test 2.8) = đặt nick kéo chung + nick đẩy của hồ sơ
  'git:saveProfilePair': (a) => {
    const p = profile(a.profileId); if (!p) throw new Error('Không có hồ sơ này.');
    const src = store.cfg.gitAccounts.find((x) => x.id === a.srcAcc); const dst = store.cfg.gitAccounts.find((x) => x.id === a.dstAcc);
    if (!src || !dst) throw new Error('Chọn đủ nick nguồn và nick đích.');
    if (src.id === dst.id) throw new Error('Nick nguồn và nick đích phải khác nhau.');
    p.gitPair = { srcAcc: src.id, dstAcc: dst.id }; p.gitPush = dst.id; store.cfg.settings.gitPullAcc = src.id;
    let moved = 0;
    store.cfg.pairs.forEach((x) => { if (x.profileId === p.id && (x.srcAcc !== src.id || x.dstAcc !== dst.id)) { x.srcAcc = src.id; x.dstAcc = dst.id; delete prepared[x.id]; moved++; } });
    store.save();
    return { gitPair: p.gitPair, moved };
  },
  'git:deletePair': (a) => { store.cfg.pairs = store.cfg.pairs.filter((x) => x.id !== a.id); delete prepared[a.id]; store.save(); return true; },
  'git:run': (a) => startGitTask(a.pairId, a.kind),
  // ⟳ Kéo mới tất cả: kiểm trạng thái lần lượt mọi dự án Git của hồ sơ (một việc Git, chạy tuần tự)
  'git:statusAll': (a) => startGitTask(null, 'statusAll', { profileId: a.profileId }),
  'git:push': (a) => startGitTask(a.pairId, 'push', { message: a.message }),
  'git:cancel': (a) => { delete prepared[a.pairId]; return true; },
  'git:clearLog': () => { logHistory.length = 0; return true; },
  'git:log': (a) => (a.all ? { lines: logHistory.slice(), done: !task || task.done } : task ? { id: task.id, lines: task.lines.slice(a.since || 0), count: task.lines.length, done: task.done, ok: task.ok, error: task.error } : { lines: [], count: 0, done: true }),
};

for (const [ch, fn] of Object.entries(handlers)) {
  ipcMain.handle(ch, async (e, arg) => {
    if (!win || e.sender !== win.webContents) throw new Error('forbidden');
    if (lockState.locked && !LOCK_FREE.has(ch)) return { ok: false, error: 'App đang khoá. Mở khoá trước.' };
    try { return { ok: true, data: await fn(arg || {}) }; } catch (err) { return { ok: false, error: err.message || String(err) }; }
  });
}

// thanh trên cùng của cửa sổ tách ra (ui/popout.html): chỉ điều khiển đúng view của cửa sổ đó
const popHandlers = {
  state: (rec) => {
    const p = profile(rec.pid); const v = views[rec.pid] && views[rec.pid][rec.slot]; const wc = v && v.webContents;
    const t = kindOfSlot(rec.slot) === 'browser' ? tabOfSlot(p, rec.slot) : null;
    return { profile: p && { id: p.id, name: p.name, color: p.color, logo: p.logo }, kind: kindOfSlot(rec.slot), label: t ? (t.title || B.hostOf(t.url)) : KIND_LABEL[kindOfSlot(rec.slot)],
      url: wc ? wc.getURL() : '', title: wc ? wc.getTitle() : '', canBack: !!(wc && wc.navigationHistory.canGoBack()), canFwd: !!(wc && wc.navigationHistory.canGoForward()), theme: themeSetting() };
  },
  nav: (rec, a) => handlers['app:nav']({ profileId: rec.pid, slot: rec.slot, action: a.action }),
  go: (rec, a) => { if (kindOfSlot(rec.slot) !== 'browser') return false; return handlers['br:go']({ profileId: rec.pid, id: rec.slot.slice(4), url: a.url }); },
  dock: (rec) => dock(popKey(rec.pid, rec.slot), true),
  panel: (rec, a) => { rec.panel = Math.max(0, Math.min(400, Math.round(Number(a.h) || 0))); popLayout(rec); return true; },
  relayout: (rec) => { popLayout(rec); return true; },   // 3.0.1: thanh trên phóng to theo zoom
  trAgain: (rec, a) => { if (!lastTr) return false; const p = profile(lastTr.profileId); if (p) doTranslate(p, lastTr.wc, lastTr.text, a.to || 'en', lastTr.editable); return true; },
  trReplace: (rec, a) => handlers['tr:replace'](a),
  trOpen: () => handlers['tr:open'](),
};
ipcMain.handle('pop:call', async (e, msg) => {
  const rec = Object.values(popped).find((r) => !r.win.isDestroyed() && r.win.webContents === e.sender);
  const fn = rec && msg && popHandlers[msg.ch];
  if (!fn) return { ok: false, error: 'forbidden' };
  if (lockState.locked) return { ok: false, error: 'App đang khoá.' };
  try { return { ok: true, data: await fn(rec, msg.arg || {}) }; } catch (err) { return { ok: false, error: err.message || String(err) }; }
});

function gitCtx(pair) {
  const r = GA.resolve(store.cfg, pair);
  if (r.error) throw new Error(r.error);
  const { src, dst } = r;
  return {
    src, dst, srcToken: store.getToken(src.id), dstToken: store.getToken(dst.id),
    workDir: path.join(app.getPath('userData'), 'git-work', pair.id),
    log: (m, k) => { const line = { t: new Date().toLocaleTimeString(), m, k: k || 'info' }; task.lines.push(line); pushLog(line); },
  };
}

function startGitTask(pairId, kind, opts) {
  if (task && !task.done) throw new Error('Đang có việc Git khác chạy, chờ xong rồi bấm lại.');
  let list;
  if (kind === 'statusAll') {
    list = store.cfg.pairs.filter((x) => x.profileId === (opts && opts.profileId));
    if (!list.length) throw new Error('Hồ sơ này chưa có dự án Git.');
  } else {
    const pair = store.cfg.pairs.find((x) => x.id === pairId); if (!pair) throw new Error('Không có dự án Git này.');
    list = [pair];
  }
  const pair = list[0];
  const title = kind === 'statusAll' ? `Kéo mới ${list.length} dự án` : { pull: 'Kéo', status: 'Kéo', prepare: 'Chuẩn bị đẩy', push: 'Đẩy' }[kind] + `: ${pair.name}`;
  task = { id: Date.now(), title, lines: [], done: false, ok: false, pairId: kind === 'statusAll' ? null : pair.id, kind, error: '' };
  pushLog({ t: '', m: `── ${title} ──`, k: 'head' });
  sendUI('git:task', { id: task.id, pairId: task.pairId, kind });
  const checkOne = async (x) => {
    try {
      const st = await G.status(x, gitCtx(x), { pushedSha: x.last && x.last.pushedSha, history: x.history });
      x.last = { ...(x.last || {}), branch: st.srcBranch, sha: st.sha, pulledAt: Date.now(), status: { state: st.state, ahead: st.ahead, dstBranch: st.dstBranch, at: st.at } };
      return true;
    } catch (e) {
      x.last = { ...(x.last || {}), status: { state: 'error', error: G.friendly(e.message || String(e)), at: Date.now() } };
      if (kind !== 'statusAll') throw e;
      task.lines.push({ t: new Date().toLocaleTimeString(), m: `${x.name}: ${G.friendly(e.message)}`, k: 'err' }); pushLog(task.lines[task.lines.length - 1]);
      return false;
    } finally { store.save(); sendUI('git:status', { pairId: x.id, status: x.last.status }); }
  };
  (async () => {
    if (kind === 'statusAll') {
      let ok = 0; for (const x of list) { if (await checkOne(x)) ok++; }
      task.ok = ok === list.length; if (!task.ok) task.error = `${list.length - ok}/${list.length} dự án bị lỗi`;
      return;
    }
    const ctx = gitCtx(pair);
    if (kind === 'status') {
      await checkOne(pair);
    } else if (kind === 'pull') {
      const r = await G.pull(pair, ctx);
      pair.last = { ...(pair.last || {}), branch: r.branch, sha: r.sha, date: r.date, pulledAt: Date.now() };
    } else if (kind === 'prepare') {
      prepared[pair.id] = await G.prepare(pair, ctx);
      pair.last = { ...(pair.last || {}), branch: prepared[pair.id].srcBranch, sha: prepared[pair.id].sha, date: prepared[pair.id].srcDate, pulledAt: Date.now() };
    } else {
      let pr = prepared[pair.id]; if (!pr) throw new Error('Chưa chuẩn bị. Bấm ⇪ Đẩy lại để chuẩn bị bản mới.');
      const want = opts && typeof opts.message === 'string' ? opts.message : pr.message;
      const hits = G.traceInMessage(want, ctx.src, pair.srcUrl, pr.sha);
      if (hits.length) throw new Error(`Nội dung commit còn dấu vết nguồn (${hits.join(', ')}). Sửa lại nội dung rồi bấm Đẩy lên.`);
      if (opts && typeof opts.message === 'string') pr = prepared[pair.id] = await G.rewordPrepared(pr, opts.message, ctx);   // message edited in the push drawer
      const r = await G.push(pr, ctx);
      pair.last = { ...(pair.last || {}), pushedAt: Date.now(), pushedSha: pr.sha, pushedBranch: pr.dstBranch, status: { state: 'synced', ahead: 0, dstBranch: pr.dstBranch, at: Date.now() } };
      // push history of this project (target side only: nothing from the source is recorded here)
      pair.history = [{ at: Date.now(), branch: pr.dstBranch, commit: r.commit, message: pr.message, files: pr.fileCount }, ...(pair.history || [])].slice(0, 50);
      delete prepared[pair.id];
    }
    store.save();
    task.ok = true;
  })().catch((e) => {
    task.error = G.friendly(e.message || String(e));
    const line = { t: new Date().toLocaleTimeString(), m: task.error, k: 'err' };
    task.lines.push(line); pushLog(line);
  }).finally(() => {
    task.done = true;
    sendUI('git:done', { id: task.id, ok: task.ok, kind, pairId: task.pairId, error: task.error, prepared: task.pairId ? prepared[task.pairId] || null : null });
  });
  return { id: task.id };
}

// ------------------------------------------------------------------ in-app update (lib/updater.js + lib/boot.js)
// state: idle | checking | latest | available | needFull | bad | downloading | ready | error
const upd = { state: 'idle', check: null, error: '', got: 0, total: 0, notice: null };

// OPTIONAL GitHub token, only for the private-repo fallback (the default channel is public): the owner's own read-only
// PAT (secrets.json via safeStorage, same as Git nicks) or the PAT of a github.com Git nick already in the app.
// Never logged, never sent to the UI, only to api.github.com.
const UPD_SECRET = '__update';
function updAccs() { return store.cfg.gitAccounts.filter((a) => a.auth === 'pat' && a.host === 'github.com' && store.hasToken(a.id)); }
function updTokenSource() {
  const acc = store.cfg.settings.updateTokenAcc && updAccs().find((a) => a.id === store.cfg.settings.updateTokenAcc);
  if (acc) return { kind: 'acc', acc };
  return store.hasToken(UPD_SECRET) ? { kind: 'own' } : { kind: 'none' };
}
function updToken() {
  const src = updTokenSource();
  return src.kind === 'acc' ? store.getToken(src.acc.id) : src.kind === 'own' ? store.getToken(UPD_SECRET) : null;
}

function updPublic() {
  const c = upd.check;
  const src = updTokenSource();
  return {
    state: upd.state, error: upd.error, got: upd.got, total: upd.total, notice: upd.notice,
    version: BOOT.version, shellVersion: BOOT.shellVersion, fromPayload: !!BOOT.payload,
    checkedAt: store.cfg.settings.updateCheckedAt || 0, url: U.channel(),
    token: { source: src.kind, acc: src.acc ? src.acc.id : null, hasOwn: store.hasToken(UPD_SECRET) },
    accs: updAccs().map((a) => ({ id: a.id, label: a.label, user: a.user })),
    latest: c ? { version: c.manifest.version, date: c.manifest.date, notes: c.manifest.notes, reason: c.reason || '', fullUrl: c.fullUrl } : null,
  };
}

function updSet(patch) { Object.assign(upd, patch); sendUI('ui:update', updPublic()); updateTrayMenu(); }

async function checkUpdate(auto) {
  if (['checking', 'downloading', 'ready'].includes(upd.state)) return updPublic();
  const token = updToken();   // null is fine: public channel
  updSet({ state: 'checking', error: '' });
  try {
    const r = await U.check({
      currentVersion: BOOT.version, shellVersion: BOOT.shellVersion, electronMajor: parseInt(process.versions.electron, 10),
      platform: process.platform, arch: process.arch, bad: BOOT.boot ? BOOT.boot.readState(app.getPath('userData')).bad : [],
    }, { token });
    store.cfg.settings.updateCheckedAt = Date.now(); store.save();
    updSet({ state: r.status, check: r });
    if (auto && r.status === 'available') notify(`${APP_NAME} ${r.manifest.version} đã có`, 'Bấm để xem thay đổi và cập nhật ngay trong app.', openUpdatePanel);
  } catch (e) {
    updSet({ state: 'error', error: e.message || String(e) });
  }
  return updPublic();
}

async function downloadUpdate() {
  if (upd.state !== 'available') throw new Error('Không có bản mới để tải (bấm Kiểm tra cập nhật trước).');
  updSet({ state: 'downloading', got: 0, total: upd.check.manifest.payload.size || 0, error: '' });
  let last = 0;
  try {
    await U.download(upd.check.manifest, app.getPath('userData'), {
      token: upd.check.manifest.payload.github ? updToken() : null,
      onProgress: ({ got, total }) => { upd.got = got; upd.total = total; if (Date.now() - last > 200) { last = Date.now(); sendUI('ui:update', updPublic()); } },
    });
    updSet({ state: 'ready' });
    notify('Đã tải xong bản cập nhật', `Khởi động lại ${APP_NAME} để dùng bản ${upd.check.manifest.version}.`, openUpdatePanel);
  } catch (e) {
    updSet({ state: 'available', error: e.message || String(e) });
    throw e;
  }
  return updPublic();
}

function restartToUpdate() {
  if (upd.state !== 'ready') throw new Error('Chưa tải xong bản cập nhật.');
  quitting = true;
  app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--hidden') });
  app.quit();   // before-quit still flushes cookies / storage
  return true;
}

function openUpdatePanel() { showWindow(); sendUI('ui:update', { ...updPublic(), open: true }); if (upd.state === 'idle' || upd.state === 'error' || upd.state === 'latest') checkUpdate(false); }

function confirmStart() {
  if (!BOOT.trial) return;
  BOOT.markGood();
  console.log('[update] payload', BOOT.version, 'confirmed good');
}

function autoCheck() {
  if (store.cfg.settings.autoUpdate === false || process.env.METATOOLS_SELFTEST || process.env.METATOOLS_UPDATE_SELFTEST) return;
  if (Date.now() - (store.cfg.settings.updateCheckedAt || 0) < U.CHECK_EVERY) return;
  checkUpdate(true);
}

// ------------------------------------------------------------------ app lifecycle
app.on('second-instance', () => showWindow());

app.whenReady().then(() => {
  app.setAppUserModelId('vn.metax.metatools');
  // bộ cài cũ (MetaTools.app) chạy bản cập nhật trong app vẫn mang icon cũ trong bundle: đặt icon dock lúc chạy cho khớp logo mới
  if (IS_MAC && app.dock) { try { app.dock.setIcon(iconPath('icon.png')); } catch (_) { /* không quan trọng */ } }
  app.setAboutPanelOptions({ applicationName: APP_NAME, applicationVersion: BOOT.version });
  app.userAgentFallback = cleanUA(app.userAgentFallback);
  store = new Store(app.getPath('userData'), safeStorage);
  store.save();   // 3.0: ghi lại config đã chuyển (tab trình duyệt mặc định) ngay lần mở đầu
  loadInbox();
  applyTheme();
  // 3.0 bước 4: đã đặt mật khẩu chính → mở app ở trạng thái khoá, trừ khi máy này đã "ghi nhớ" khoá (safeStorage)
  if (vaultOn()) { const k = vcfg().remember ? storedKey(VAULT_REMEMBER) : null; if (k) lockState.key = k; else lockState.locked = true; }
  nativeTheme.on('updated', () => { for (const r of Object.values(popped)) if (!r.win.isDestroyed()) r.win.setBackgroundColor(bgColor()); });
  createWindow();
  if (!process.env.METATOOLS_NO_TRAY) createTray();
  refreshBadge();
  // "rolled back" / "corrupt payload" notice left by lib/boot.js at this start
  if (BOOT.boot) upd.notice = BOOT.boot.takeNotice(app.getPath('userData'));
  if (upd.notice) notify(`${APP_NAME} đã quay về bản cũ`, `Bản ${upd.notice.from} ${upd.notice.type === 'corrupt' ? 'bị hỏng file' : 'lỗi khi khởi động'}, đang chạy ${upd.notice.to}.`, openUpdatePanel);
  if (process.env.METATOOLS_SELFTEST) require('./test/selftest')({ win, handlers, store, views, events, layout, ensureView, routeLink, current: () => current });
  if (process.env.METATOOLS_30_SELFTEST) require('./test/selftest-30')({ win, handlers, store, views, events, layout, ensureView, routeLink, sleepIdle, popped, pushEvent, gmailPollAll, current: () => current, webStoreNotes: () => webStoreNotes, ui: (js) => win.webContents.executeJavaScript(js, true) });
  if (process.env.METATOOLS_31_SELFTEST) require('./test/selftest-31')({ win, handlers, store, current: () => current, ui: (js) => win.webContents.executeJavaScript(js, true) });
  if (process.env.METATOOLS_32_SELFTEST) require('./test/selftest-32')({ win, handlers, store, views, popped, pushEvent, shownNotes, lockState, layout, ensureView, current: () => current, ui: (js) => win.webContents.executeJavaScript(js, true) });
  if (process.env.METATOOLS_UPDATE_SELFTEST) require('./test/selftest-update')({ win, handlers, store, upd, BOOT, confirmStart });
  if (process.env.METATOOLS_UI_SELFTEST) require('./test/selftest-ui')({ win, handlers, store, views });
  if (process.env.METATOOLS_27_SELFTEST) require('./test/selftest-27')({ win, handlers, store, views, events, ensureView, routeLink, gmailPollAll, sleepIdle, current: () => current, ui: (js) => win.webContents.executeJavaScript(js, true) });
  if (process.env.METATOOLS_28_SELFTEST) require('./test/selftest-28')({ win, handlers, store, ui: (js) => win.webContents.executeJavaScript(js, true) });
  if (process.env.METATOOLS_33_SELFTEST) require('./test/selftest-33')({ win, handlers, store, views, events, popped, pushEvent, layout, saveInboxNow, current: () => current, ui: (js) => win.webContents.executeJavaScript(js, true) });
  if (process.env.METATOOLS_IME_SELFTEST) require('./test/selftest-ime')({ win, handlers, store, layout, ensureView, refreshBadge, ui: (js) => win.webContents.executeJavaScript(js, true) });
  // automatic update check: 30 s after start, then hourly (each check itself waits 6 h since the last one)
  setTimeout(autoCheck, 30000);
  setInterval(autoCheck, 3600 * 1000);
  // chạy ngầm các app đang bật báo tin (Slack, Trello, Discord) để tin tới mà không phải mở từng cái; Gmail đọc qua feed, không cần mở
  setTimeout(() => {
    for (const p of store.cfg.profiles) warmUp(p);
    gmailPollAll();
  }, 1500);
  setInterval(gmailPollAll, Number(process.env.METATOOLS_GMAIL_POLL_MS) || 60000);
  setInterval(sleepIdle, 60000);
  // khoá khi không dùng máy N phút, khi khoá màn hình / ngủ máy; sao lưu két mỗi X giờ nếu có thay đổi
  setInterval(lockTick, Math.max(500, Math.min(30000, LOCK_UNIT / 4)));
  try { powerMonitor.on('lock-screen', () => lockNow('os')); powerMonitor.on('suspend', () => lockNow('os')); } catch (_) { /* không hỗ trợ */ }
  setInterval(vaultTick, 10 * 60000);
});

app.on('activate', () => showWindow());

app.on('before-quit', (e) => {
  quitting = true;
  saveInboxNow();
  if (flushed) return;
  e.preventDefault();
  // write cookies / local storage to disk before exit (avoids "Slack logged me out")
  const jobs = store.cfg.profiles.map((p) => {
    const ses = session.fromPartition(partitionOf(p));
    return Promise.all([ses.cookies.flushStore().catch(() => {}), Promise.resolve(ses.flushStorageData())]);
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // 3.0 bước 4: thoát app = sao lưu két (nếu nội dung đổi), tối đa 20 giây để không treo lúc tắt máy
  Promise.race([Promise.all(jobs), wait(3000)])
    .then(() => (vaultReady() ? Promise.race([vaultBackup('quit').catch((err) => console.log('[vault] sao lưu khi thoát lỗi:', String(err.message).split('\n')[0])), wait(20000)]) : null))
    .finally(() => { flushed = true; app.quit(); });
});

app.on('window-all-closed', () => { /* keep running in the tray */ });
