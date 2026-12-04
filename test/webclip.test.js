'use strict';
// node test/webclip.test.js — 3.0.2: menu Cắt/Sao chép/Dán của Google Docs (enableDeprecatedPaste) + chặn Chrome Web Store
const assert = require('assert');
const fs = require('fs'); const path = require('path');
const WC = require('../lib/webclip');
let ok = 0, tot = 0;
const t = (n, f) => { tot++; try { f(); ok++; console.log('PASS', n); } catch (e) { console.log('FAIL', n, e.message); } };

t('web views get execCommand paste (Docs menu Paste needs queryCommandSupported("paste"))', () => {
  assert.strictEqual(WC.WEB_PREFS.enableDeprecatedPaste, true);
  assert.ok(Object.isFrozen(WC.WEB_PREFS));
});
t('main.js spreads WEB_PREFS into every web view + same-session popups', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const ev = src.slice(src.indexOf('function ensureView('), src.indexOf('function ensureView(') + 1500);
  assert.ok(/new WebContentsView\(\{[\s\S]*\.\.\.WC\.WEB_PREFS/.test(ev), 'ensureView');
  const pp = src.slice(src.indexOf('function popupInProfile('), src.indexOf('function popupInProfile(') + 400);
  assert.ok(pp.includes('...WC.WEB_PREFS'), 'popupInProfile');
  assert.ok(/if \(WC\.isWebStore\(url\)\)/.test(src.slice(src.indexOf('function routeLink('), src.indexOf('function routeLink(') + 300)), 'routeLink checks web store first');
});
t('Chrome Web Store links are recognised (Docs "Cài đặt" button)', () => {
  for (const u of ['https://chrome.google.com/webstore/detail/ghbmnnjooekpmoecnnnilnnbdlolhkhi', 'https://chromewebstore.google.com/detail/google-docs-offline/ghbmnnjooekpmoecnnnilnnbdlolhkhi',
    'https://chrome.google.com/webstore?hl=vi', 'http://chromewebstore.google.com', 'HTTPS://ChromeWebStore.google.com/category/extensions']) assert.ok(WC.isWebStore(u), u);
});
t('other Google / look-alike links are not', () => {
  for (const u of ['https://docs.google.com/document/d/x/edit', 'https://chrome.google.com/', 'https://chrome.google.com/webstoreX', 'https://chromewebstore.google.com.evil.vn/', 'https://evil.vn/?u=https://chromewebstore.google.com/', 'https://www.google.com/chrome/', '', null, undefined])
    assert.ok(!WC.isWebStore(u), String(u));
});
t('note text is Vietnamese and names the menu', () => {
  assert.ok(/Chỉnh sửa/.test(WC.WEBSTORE_NOTE.detail) && /Ctrl/.test(WC.WEBSTORE_NOTE.detail) && WC.WEBSTORE_NOTE.message.length > 10);
});
console.log(`webclip ${ok}/${tot}`);
if (ok !== tot) process.exit(1);
