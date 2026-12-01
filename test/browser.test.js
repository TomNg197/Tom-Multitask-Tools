'use strict';
// node test/browser.test.js — 3.0 trình duyệt có tab: tab mặc định, chuyển cấu hình cũ, thanh địa chỉ, trang mở sẵn
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const B = require('../lib/browser');
const Store = require('../lib/store');
let ok = 0, tot = 0;
const t = (n, f) => { tot++; try { f(); ok++; console.log('PASS', n); } catch (e) { console.log('FAIL', n, e.message); } };

t('default tabs: Drive + Gmail pinned, Drive active, gmail account in URL', () => {
  const st = B.defaultState({ gmail: 'a@b.vn' });
  assert.deepStrictEqual(st.tabs.map((x) => [x.kind, x.pinned]), [['drive', true], ['gmail', true]]);
  assert.ok(/authuser=a%40b\.vn/.test(st.tabs[0].url)); assert.ok(st.tabs[1].url.startsWith('https://mail.google.com/mail/u/a%40b.vn/'));
  assert.strictEqual(st.active, st.tabs[0].id);
});
t('start pages become extra pinned tabs', () => {
  const st = B.defaultState({ startPages: ['figma.com', 'https://x.vn/a', 'figma.com', 'not a url'] });
  assert.deepStrictEqual(st.tabs.slice(2).map((x) => x.url), ['https://figma.com', 'https://x.vn/a', 'https://www.google.com/search?q=not%20a%20url']);
});
t('address bar: url / bare domain / localhost / search', () => {
  assert.strictEqual(B.normalizeAddress('https://a.com/x'), 'https://a.com/x');
  assert.strictEqual(B.normalizeAddress('trello.com/b/1'), 'https://trello.com/b/1');
  assert.strictEqual(B.normalizeAddress('localhost:3000'), 'http://localhost:3000');
  assert.strictEqual(B.normalizeAddress('giá vàng hôm nay'), 'https://www.google.com/search?q=' + encodeURIComponent('giá vàng hôm nay'));
  assert.strictEqual(B.normalizeAddress('  '), '');
});
t('sanitize: broken state -> defaults; bad tabs dropped; active fixed; javascript: refused', () => {
  assert.strictEqual(B.sanitize(null, {}).tabs.length, 2);
  const st = B.sanitize({ tabs: [{ id: 'a', url: 'javascript:alert(1)' }, { id: 'b', url: 'https://ok.vn' }, { id: 'b', url: 'https://dup.vn' }], active: 'zz' }, {});
  assert.strictEqual(st.tabs.length, 2); assert.strictEqual(st.tabs[0].id, 'b'); assert.notStrictEqual(st.tabs[1].id, 'b'); assert.strictEqual(st.active, 'b');
});
t('ensure is idempotent (same object, not rebuilt)', () => {
  const cfg = {}; const p = { id: 'p1' };
  const a = B.ensure(cfg, p); a.active = a.tabs[1].id; assert.strictEqual(B.ensure(cfg, p), a); assert.strictEqual(cfg.browser.p1.active, a.tabs[1].id);
  assert.ok(!JSON.stringify(cfg).includes('checked'));
});
t('syncProfile: gmail change re-points pinned tabs, start pages added/removed, user tabs kept', () => {
  const p = { id: 'p', gmail: '', startPages: ['https://a.vn'] }; const st = B.defaultState(p);
  st.tabs.push({ id: 'u1', url: 'https://user.vn', kind: 'web' });
  p.gmail = 'x@y.vn'; p.startPages = ['https://b.vn'];
  B.syncProfile(st, p);
  assert.ok(st.tabs[0].url.includes('authuser=x%40y.vn')); assert.ok(st.tabs[1].url.includes('/u/x%40y.vn/'));
  assert.deepStrictEqual(st.tabs.filter((x) => x.kind === 'start').map((x) => x.url), ['https://b.vn']);
  assert.ok(st.tabs.some((x) => x.id === 'u1'));
});
t('store migration 2.8 -> 3.0 keeps every field, adds browser tabs + schema 3', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt3mig-'));
  const old = { version: 2, profiles: [{ id: 'abc123', name: 'Công ty', gmail: 'a@b.vn', slackUrl: 'https://x.slack.com', notifyApps: { google: false }, gitPair: { srcAcc: 's', dstAcc: 'd' }, logo: '' }],
    gitAccounts: [{ id: 's', label: 'S' }, { id: 'd', label: 'D' }], pairs: [{ id: 'pp', profileId: 'abc123', srcAcc: 's', dstAcc: 'd', message: 'x' }], projects: [{ id: 'j1', name: 'J' }], settings: { sleepMin: 5, trayHintShown: true }, custom: 42 };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(old));
  const s = new Store(dir, null); s.save();
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  assert.strictEqual(c.schema, 3); assert.strictEqual(c.version, 2); assert.strictEqual(c.custom, 42);
  const { gitPush, ...prof0 } = c.profiles[0]; assert.deepStrictEqual(prof0, old.profiles[0]); assert.strictEqual(gitPush, 'd');   // 3.0 bước 3: chỉ THÊM nick đẩy
  assert.deepStrictEqual(c.pairs, old.pairs); assert.deepStrictEqual(c.gitAccounts, old.gitAccounts); assert.deepStrictEqual(c.projects, old.projects);
  assert.strictEqual(c.settings.sleepMin, 5); assert.strictEqual(c.settings.theme || '', '');
  assert.deepStrictEqual(c.browser.abc123.tabs.map((x) => x.kind), ['drive', 'gmail']);
  const s2 = new Store(dir, null); s2.save();   // second start: unchanged tabs (same ids)
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).browser, c.browser);
  fs.rmSync(dir, { recursive: true, force: true });
});
t('import adds default browser tabs for new profiles; export has no browser state', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt3imp-'));
  const s = new Store(dir, null);
  s.importData({ metatools: 2, profiles: [{ id: 'n1', name: 'Mới' }] });
  assert.strictEqual(s.cfg.browser.n1.tabs.length, 2);
  assert.ok(!('browser' in s.exportData()));
  fs.rmSync(dir, { recursive: true, force: true });
});
console.log(`browser ${ok}/${tot}`);
process.exit(ok === tot ? 0 : 1);
