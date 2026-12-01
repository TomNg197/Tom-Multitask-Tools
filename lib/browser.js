'use strict';
// 3.0: dịch vụ "Trình duyệt" của mỗi hồ sơ = trình duyệt nhỏ có tab. Drive + Gmail là 2 tab ghim mặc định (thay cho tab
// Google/Web cũ), dùng đúng phiên đăng nhập Google của hồ sơ (partition persist:p-<id>). Danh sách tab lưu ở
// config.browser[profileId] = { tabs: [{ id, url, title, pinned, kind }], active }. Không có Electron ở đây để test bằng node.
const crypto = require('crypto');

const MAX_TABS = 40;
const tabId = () => crypto.randomBytes(4).toString('hex');

function driveUrl(p) {
  return p && p.gmail ? `https://drive.google.com/drive/my-drive?authuser=${encodeURIComponent(p.gmail)}` : 'https://drive.google.com/drive/my-drive';
}
function gmailUrl(p) { return `https://mail.google.com/mail/u/${p && p.gmail ? encodeURIComponent(p.gmail) : '0'}/`; }
function isGmail(url) { return /^https:\/\/mail\.google\.com\//i.test(String(url || '')); }

// địa chỉ gõ ở thanh địa chỉ: link đầy đủ, tên miền trơn (vd "trello.com/b/1"), hoặc từ khoá → tìm bằng Google
function normalizeAddress(s) {
  s = String(s || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^about:blank$/i.test(s)) return 'about:blank';
  if (!/\s/.test(s) && (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(s) || /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(s))) {
    return (/^(localhost|\d)/i.test(s) ? 'http://' : 'https://') + s;
  }
  return 'https://www.google.com/search?q=' + encodeURIComponent(s);
}

function cleanUrl(u) {
  u = String(u || '').trim();
  return /^https?:\/\/\S+$/i.test(u) && u.length <= 2000 ? u : '';
}

// trang mở sẵn của hồ sơ (ngoài Drive/Gmail): link http(s), tối đa 8
function cleanStartPages(list) {
  const arr = Array.isArray(list) ? list : String(list || '').split(/[\r\n]+/);
  const out = [];
  for (const x of arr) { const u = cleanUrl(normalizeAddress(x)); if (u && !out.includes(u)) out.push(u); }
  return out.slice(0, 8);
}

function defaultState(p) {
  const tabs = [
    { id: tabId(), url: driveUrl(p), title: 'Drive', pinned: true, kind: 'drive' },
    { id: tabId(), url: gmailUrl(p), title: 'Gmail', pinned: true, kind: 'gmail' },
  ];
  for (const u of cleanStartPages(p && p.startPages)) tabs.push({ id: tabId(), url: u, title: hostOf(u), pinned: true, kind: 'start' });
  return { tabs, active: tabs[0].id };
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } }

// sửa dữ liệu hỏng / cũ: luôn có mảng tab hợp lệ và tab đang chọn có thật
function sanitize(st, p) {
  if (!st || !Array.isArray(st.tabs)) return defaultState(p);
  const seen = new Set();
  const tabs = st.tabs.filter((t) => t && typeof t === 'object' && (cleanUrl(t.url) || t.url === 'about:blank')).slice(0, MAX_TABS).map((t) => {
    let id = typeof t.id === 'string' && /^[\w-]{1,32}$/.test(t.id) && !seen.has(t.id) ? t.id : tabId(); seen.add(id);
    return { id, url: t.url, title: String(t.title || '').slice(0, 200), pinned: !!t.pinned, kind: ['drive', 'gmail', 'start'].includes(t.kind) ? t.kind : 'web', ...(t.icon && /^https:\/\//.test(t.icon) ? { icon: String(t.icon).slice(0, 500) } : {}) };
  });
  if (!tabs.length) return defaultState(p);
  return { tabs, active: tabs.some((t) => t.id === st.active) ? st.active : tabs[0].id };
}

// cấu hình ≤ 2.8 chưa có config.browser: tạo Drive + Gmail ghim cho mỗi hồ sơ (phiên Google cũ giữ nguyên vì cùng partition)
const CHECKED = Symbol('checked');   // đã kiểm một lần trong phiên này (Symbol không ghi ra JSON)
function ensure(cfg, p) {
  cfg.browser = cfg.browser && typeof cfg.browser === 'object' ? cfg.browser : {};
  const cur = cfg.browser[p.id];
  if (cur && cur[CHECKED]) return cur;   // cùng một object suốt phiên: các chỗ đang giữ tham chiếu không bị lệch
  const st = sanitize(cur, p); st[CHECKED] = true;
  cfg.browser[p.id] = st;
  return st;
}

// hồ sơ đổi Gmail / trang mở sẵn: sửa link của tab ghim tương ứng, thêm trang mở sẵn còn thiếu (không xoá tab người dùng mở)
function syncProfile(st, p) {
  for (const t of st.tabs) {
    if (t.kind === 'drive') t.url = driveUrl(p);
    if (t.kind === 'gmail') t.url = gmailUrl(p);
  }
  const want = cleanStartPages(p.startPages);
  st.tabs = st.tabs.filter((t) => t.kind !== 'start' || want.includes(t.url));
  for (const u of want) if (!st.tabs.some((t) => t.kind === 'start' && t.url === u)) st.tabs.push({ id: tabId(), url: u, title: hostOf(u), pinned: true, kind: 'start' });
  if (!st.tabs.some((t) => t.id === st.active)) st.active = st.tabs[0] && st.tabs[0].id;
  return st;
}

module.exports = { MAX_TABS, tabId, driveUrl, gmailUrl, isGmail, normalizeAddress, cleanUrl, cleanStartPages, defaultState, sanitize, ensure, syncProfile, hostOf };
