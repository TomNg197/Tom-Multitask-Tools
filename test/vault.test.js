'use strict';
// node test/vault.test.js — 3.0 bước 4: két sắt (scrypt + AES-256-GCM), định dạng file, đổi mật khẩu, cookie → url,
// đẩy / tải qua repo Git cục bộ (git init --bare, không đụng GitHub). Chỉ dùng giá trị giả.
process.env.METATOOLS_GIT_TEST = '1';
const fs = require('fs'); const os = require('os'); const path = require('path'); const { execFileSync } = require('child_process');
const V = require('../lib/vault');
const VG = require('../lib/vaultgit');
let ok = 0, tot = 0;
const chk = (n, c, x = '') => { tot++; if (c) ok++; console.log(c ? 'PASS' : 'FAIL', n, x); };
const rejects = async (fn, code) => { try { await fn(); return false; } catch (e) { return e.code === code ? true : (console.log('   got', e.code, e.message), false); } };

(async () => {
  const PW = 'mat-khau-gia-123'; const MARK = 'PLAINTEXT-MARKER-tok-0000';
  const data = { kind: 'test', config: { profiles: [{ id: 'p1', name: 'Hồ sơ giả' }] }, secrets: { a1: MARK }, cookies: { p1: [{ name: 'sid', value: 'cookie-' + MARK }] } };

  // ---- tạo khoá + mã hoá / giải mã
  const k = await V.newKey(PW);
  chk('newKey: scrypt N=2^16 r=8 p=1, salt 16 byte, kcv', k.kdf.N === 65536 && k.kdf.r === 8 && k.kdf.p === 1 && Buffer.from(k.salt, 'base64').length === 16 && V.checkKey(k.key, k.kcv));
  const text = V.seal(data, k.key, k);
  const h = JSON.parse(text);
  chk('file = JSON header {v, kdf, salt, iv, tag} + base64 ct', h.v === 1 && h.app === V.APP && h.kdf.name === 'scrypt' && h.salt === k.salt && Buffer.from(h.iv, 'base64').length === 12 && Buffer.from(h.tag, 'base64').length === 16 && /^[A-Za-z0-9+/=]+$/.test(h.ct));
  chk('no plaintext in the file', !text.includes(MARK) && !text.includes('Hồ sơ giả') && !text.includes('sid'));
  chk('two seals of the same data differ (random IV)', JSON.parse(V.seal(data, k.key, k)).iv !== h.iv);
  const back = await V.open(text, PW);
  chk('roundtrip with the password', JSON.stringify(back) === JSON.stringify(data));
  chk('roundtrip with the in-memory key', JSON.stringify(V.openWithKey(text, k.key)) === JSON.stringify(data));
  chk('unicode password normalised (NFC = NFD)', JSON.stringify(await V.open(V.seal(data, (await V.deriveKey('mật khẩu dài', k.salt)), k), 'mật khẩu dài'.normalize('NFD'))) === JSON.stringify(data));

  // ---- sai mật khẩu / sửa file
  chk('wrong password → WRONG_PASSWORD', await rejects(() => V.open(text, 'sai-mat-khau-1'), 'WRONG_PASSWORD'));
  chk('empty password → WRONG_PASSWORD', await rejects(() => V.open(text, ''), 'WRONG_PASSWORD'));
  const flip = (s) => { const b = Buffer.from(s, 'base64'); b[Math.floor(b.length / 2)] ^= 1; return b.toString('base64'); };
  chk('tampered ciphertext → TAMPERED', await rejects(() => V.open(JSON.stringify({ ...h, ct: flip(h.ct) }), PW), 'TAMPERED'));
  chk('tampered tag → TAMPERED', await rejects(() => V.open(JSON.stringify({ ...h, tag: flip(h.tag) }), PW), 'TAMPERED'));
  chk('tampered iv (header is authenticated) → TAMPERED', await rejects(() => V.open(JSON.stringify({ ...h, iv: flip(h.iv) }), PW), 'TAMPERED'));
  chk('truncated ciphertext → TAMPERED', await rejects(() => V.open(JSON.stringify({ ...h, ct: h.ct.slice(0, 40) }), PW), 'TAMPERED'));
  chk('changed salt → wrong key → WRONG_PASSWORD', await rejects(() => V.open(JSON.stringify({ ...h, salt: flip(h.salt) }), PW), 'WRONG_PASSWORD'));
  chk('lowered scrypt N rejected (no downgrade)', await rejects(() => V.open(JSON.stringify({ ...h, kdf: { ...h.kdf, N: 1024 } }), PW), 'BAD_FORMAT'));
  chk('huge scrypt N rejected (no RAM bomb)', await rejects(() => V.open(JSON.stringify({ ...h, kdf: { ...h.kdf, N: 1 << 24 } }), PW), 'BAD_FORMAT'));
  chk('not JSON → BAD_FORMAT', await rejects(() => V.open('hello', PW), 'BAD_FORMAT'));
  chk('other app file → BAD_FORMAT', await rejects(() => V.open(JSON.stringify({ ...h, app: 'x' }), PW), 'BAD_FORMAT'));
  chk('missing field → BAD_FORMAT', await rejects(() => { const { tag, ...rest } = h; return V.open(JSON.stringify(rest), PW); }, 'BAD_FORMAT'));
  chk('newer format version → NEWER_VERSION', await rejects(() => V.open(JSON.stringify({ ...h, v: 2 }), PW), 'NEWER_VERSION'));
  chk('weak new password (< 8) refused', await rejects(() => V.newKey('1234567'), 'WEAK'));

  // ---- đổi mật khẩu
  const r = await V.rekey(text, PW, 'mat-khau-moi-456');
  chk('change password: new salt, opens with the new one', r.salt !== k.salt && JSON.stringify(await V.open(r.text, 'mat-khau-moi-456')) === JSON.stringify(data));
  chk('change password: old one no longer opens it', await rejects(() => V.open(r.text, PW), 'WRONG_PASSWORD'));
  chk('change password: wrong old password refused', await rejects(() => V.rekey(text, 'khong-dung-1', 'x-new-password'), 'WRONG_PASSWORD'));
  chk('key pack/unpack (for safeStorage)', V.checkKey(V.unpackKey(V.packKey(k.key)), k.kcv) && V.unpackKey('abc') === null);
  chk('digest: same data same mac, changed data differs', V.digest(data, k.key) === V.digest(JSON.parse(JSON.stringify(data)), k.key) && V.digest({ ...data, x: 1 }, k.key) !== V.digest(data, k.key));

  // ---- cookie → url
  const now = Date.now() / 1000;
  const out = V.cookieOut({ name: 'd', value: 'v', domain: '.slack.com', hostOnly: false, path: '/', secure: true, httpOnly: true, session: false, expirationDate: now + 999, sameSite: 'lax' });
  chk('cookieOut keeps httpOnly/secure/sameSite/expiry', out.httpOnly && out.secure && out.sameSite === 'lax' && out.expirationDate > now);
  const sess = V.cookieOut({ name: 's', value: 'v', domain: 'app.example.test', hostOnly: true, path: '/a', secure: false, httpOnly: false, session: true, sameSite: 'strict' });
  chk('session cookie kept, without expiry', sess.expirationDate === undefined && sess.name === 's');
  const d1 = V.cookieToSet(out, now);
  chk('domain cookie → https url + .domain', d1.url === 'https://slack.com/' && d1.domain === '.slack.com' && d1.httpOnly && d1.secure && d1.sameSite === 'lax' && d1.expirationDate === out.expirationDate);
  const d2 = V.cookieToSet(sess, now);
  chk('host-only cookie → http url with path, no domain', d2.url === 'http://app.example.test/a' && d2.domain === undefined && d2.sameSite === 'strict' && d2.expirationDate === undefined);
  const d3 = V.cookieToSet({ name: '__Host-x', value: '1', domain: 'example.test', hostOnly: true, path: '/', secure: true, sameSite: 'no_restriction' }, now);
  chk('__Host- cookie: https, path /, no domain; SameSite=None kept when secure', d3.url === 'https://example.test/' && d3.domain === undefined && d3.sameSite === 'no_restriction');
  chk('SameSite=None without secure → lax', V.cookieToSet({ name: 'n', value: '1', domain: 'example.test', hostOnly: true, path: '/', secure: false, sameSite: 'no_restriction' }, now).sameSite === 'lax');
  chk('expired cookie skipped', V.cookieToSet({ name: 'old', value: '1', domain: 'example.test', expirationDate: now - 10 }, now) === null);
  chk('bad domain skipped', V.cookieToSet({ name: 'x', value: '1', domain: 'a b/c' }, now) === null);

  // ---- đẩy / tải qua repo giả
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'vlt-'));
  const bare = path.join(T, 'vault.git'); execFileSync('git', ['init', '-q', '--bare', bare]);
  const acc = { auth: 'pat', host: 'local', label: 'test', user: 'vault-bot', email: 'vault-bot@example.test' };
  const cfg = (n) => ({ acc, token: '', url: bare, branch: 'main', workDir: path.join(T, n) });
  let e0 = ''; try { await VG.pull(cfg('A')); } catch (e) { e0 = e.message; }
  chk('pull from an empty repo → clear message', /chưa sao lưu/.test(e0), e0);
  const p1 = await VG.push(cfg('A'), text);
  chk('push into an empty repo', p1.pushed);
  const files = execFileSync('git', ['--git-dir', bare, 'ls-tree', '--name-only', 'main']).toString().trim().split('\n').sort();
  chk('repo holds only README.md + the vault file', files.join(',') === ['README.md', V.FILE].sort().join(','), files.join(','));
  const msg = execFileSync('git', ['--git-dir', bare, 'log', '-1', '--format=%an <%ae>|%s', 'main']).toString().trim();
  chk('generic commit message, author = chosen nick', /^vault-bot <vault-bot@example\.test>\|vault update \d{4}-\d\d-\d\d \d\d:\d\d$/.test(msg), msg);
  const all = execFileSync('git', ['--git-dir', bare, 'cat-file', '--batch-all-objects', '--batch']).toString('latin1');
  chk('no plaintext anywhere in the repo objects', !all.includes(MARK) && !all.includes('sid'));
  chk('pull on another machine = same file', (await VG.pull(cfg('B'))) === text);
  chk('push same text again → nothing pushed', (await VG.push(cfg('A'), text)).pushed === false);
  const text2 = V.seal({ ...data, n: 2 }, k.key, k);
  await VG.push(cfg('B'), text2);
  chk('machine A pushes after B (fetches first, no reject)', (await VG.push(cfg('A'), V.seal({ ...data, n: 3 }, k.key, k))).pushed && (await V.open(await VG.pull(cfg('B')), PW)).n === 3);
  fs.writeFileSync(path.join(T, 'A', 'stray.txt'), 'x');
  await VG.push(cfg('A'), V.seal({ ...data, n: 4 }, k.key, k));
  chk('stray file in the work dir never committed', !execFileSync('git', ['--git-dir', bare, 'ls-tree', '--name-only', 'main']).toString().includes('stray'));
  let e1 = ''; try { await VG.push(cfg('A'), JSON.stringify(data)); } catch (e) { e1 = e.message; }
  chk('push refuses anything that is not a sealed vault', /Chặn/.test(e1), e1);
  fs.rmSync(T, { recursive: true, force: true });

  console.log(`${ok} / ${tot}`);
  process.exit(ok === tot ? 0 : 1);
})().catch((e) => { console.error('FAIL', e.stack); process.exit(1); });
