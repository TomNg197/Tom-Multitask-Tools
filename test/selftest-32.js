'use strict';
// 3.0 bước 4 — Két sắt + khoá app. Hai lượt, mỗi lượt một Electron, userData khác nhau:
//   lượt "backup"  (METATOOLS_32_PHASE=backup):  đặt mật khẩu chính, khoá / mở (sai + đúng), Ctrl+Shift+L, Ctrl+K, tự khoá,
//                   thông báo không lộ nội dung, cửa sổ tách bị ẩn, sao lưu vào repo giả (chỉ có file mã hoá), đổi mật khẩu,
//                   thoát app = sao lưu lần cuối.
//   lượt "restore" (METATOOLS_32_PHASE=restore, METATOOLS_32_FROM=<thư mục lượt 1>): userData MỚI TINH → màn chào "Khôi phục
//                   từ két sắt" → sai mật khẩu → đúng mật khẩu → hồ sơ, nick + token, cookie từng hồ sơ trở lại.
// Chỉ dùng repo giả trên máy (git init --bare), giá trị giả. Chạy bằng test/run-32.sh.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { app, session } = require('electron');
const V = require('../lib/vault');

const PW1 = 'mat-khau-chinh-gia-1';
const PW2 = 'mat-khau-chinh-gia-2';
const TOKEN_MARK = 'tok-PLAINTEXT-MARKER-0000';
const COOKIE_MARK = 'cookie-PLAINTEXT-MARKER-0000';
const NAME_MARK = 'Hồ sơ Bí Mật';
const MAIL_MARK = 'secret-marker@example.test';

module.exports = async function selftest32(ctx) {
  const out = process.env.METATOOLS_32_SELFTEST; fs.mkdirSync(out, { recursive: true });
  const shotDir = process.env.METATOOLS_SHOTS || out; fs.mkdirSync(shotDir, { recursive: true });
  const phase = process.env.METATOOLS_32_PHASE || 'backup';
  const res = [];
  const chk = (n, c, x = '') => { res.push({ n, ok: !!c, x: String(x).slice(0, 300) }); console.log(c ? 'PASS' : 'FAIL', `[32/${phase}]`, n, x); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const call = async (ch, arg) => ctx.handlers[ch](arg || {});
  const ui = ctx.ui;
  const until = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 200) { try { if (await fn()) return true; } catch (_) { /* chưa */ } await wait(200); } return false; };
  const shot = async (name) => {
    await wait(250);
    for (let i = 0; i < 4; i++) { try { const img = await ctx.win.webContents.capturePage(); fs.writeFileSync(path.join(shotDir, name + '.png'), img.toPNG()); return; } catch (e) { await wait(600); } }
  };
  const ud = app.getPath('userData');
  const disk = () => JSON.parse(fs.readFileSync(path.join(ud, 'config.json'), 'utf8'));
  const val = (id, v) => ui(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); return true; })()`);
  const click = (id) => ui(`document.getElementById(${JSON.stringify(id)}).click()`);
  // 3.0.1: lỗi của form hiện ngay trong form (.ferr); toast vẫn dùng cho thông báo thành công
const toastText = () => ui("document.getElementById('toast').textContent + ' ' + [...document.querySelectorAll('.ferr')].map((e) => e.textContent).join(' ')");
  const locked = () => ctx.lockState.locked;
  const uiLocked = () => ui("!document.getElementById('lock').classList.contains('hidden') && document.documentElement.classList.contains('isLocked')");
  const vaultIdle = () => until(async () => !(await call('lock:state')).running, 30000);
  const unlockUI = async (pw) => {
    await val('lockPw', pw); await ui("document.getElementById('lockForm').requestSubmit()");
    return until(async () => !locked() && !(await uiLocked()) && (await ui('!!S && !S.locked && !!S.profiles')), 15000);
  };
  const goVault = async () => { await ui("closeAll(); closeModal(); panel='settings'; setTab='vault'; editId=null; render()"); await until(() => ui("!!document.getElementById('v_pw') || !!document.getElementById('v_backup')")); };
  const D = path.join(out, 'repo');
  const bare = path.join(D, 'vault.git');
  const gitc = (...a) => execFileSync('git', ['--git-dir', bare, ...a]);

  try {
    ctx.win.setContentSize(1320, 820); ctx.win.show();
    await new Promise((r) => (ctx.win.webContents.isLoading() ? ctx.win.webContents.once('did-finish-load', r) : r()));
    await wait(800);

    if (phase === 'backup') {
      await call('app:setTheme', { theme: 'light' }); await ui('refresh()');
      fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
      execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);

      // ---- dữ liệu giả: 2 hồ sơ, 1 nick có token, cookie trong từng phân vùng
      const P1 = await call('prof:save', { name: NAME_MARK, color: '#4dabf7', gmail: MAIL_MARK, notifyApps: { slack: false } });
      const P2 = await call('prof:save', { name: 'Khách Thử', color: '#f783ac', notifyApps: { slack: false } });
      const A1 = await call('git:saveAccount', { label: 'Nick két', host: 'test.local', user: 'vault-bot', email: 'vault-bot@example.test', auth: 'pat', token: TOKEN_MARK });
      const now = Math.floor(Date.now() / 1000);
      const s1 = session.fromPartition('persist:p-' + P1.id); const s2 = session.fromPartition('persist:p-' + P2.id);
      await s1.cookies.set({ url: 'https://app.example.test/', name: 'sid', value: COOKIE_MARK, httpOnly: true, secure: true, sameSite: 'strict', expirationDate: now + 30 * 86400 });
      await s1.cookies.set({ url: 'https://example.test/', domain: '.example.test', name: 'pref', value: 'dark', sameSite: 'lax', expirationDate: now + 86400 });
      await s1.cookies.set({ url: 'http://plain.example.test/x', name: 'sess', value: 'session-only' });
      await s2.cookies.set({ url: 'https://other.example.test/', name: 'tok', value: 'p2-cookie', httpOnly: true, secure: true, sameSite: 'no_restriction', expirationDate: now + 7 * 86400 });
      chk('cookies seeded (incl. session-only)', (await s1.cookies.get({})).length === 3 && (await s2.cookies.get({})).length === 1);

      // ---- người dùng cũ: két TẮT, app không khoá, chỉ có gợi ý nhẹ
      const st0 = await ui("mt.call('app:state').then(r => r.data)");
      chk('existing user: vault off, app not locked', !st0.locked && st0.vault && st0.vault.on === false && !locked());
      await ui("refresh().then(() => { panel='settings'; setTab='prof'; editId=null; render(); })"); await until(() => ui("!!document.getElementById('v_hint')"));
      chk('gentle banner in Settings › Hồ sơ + "mới" on the Két sắt entry', await ui("!!document.getElementById('v_hint') && [...document.querySelectorAll('.setnav button')].some(b => /Két sắt/.test(b.textContent) && b.querySelector('.vnew'))"));
      await goVault();
      chk('Settings › Két sắt (off): warnings + set password form + restore', await ui("!!document.getElementById('v_pw') && !!document.getElementById('v_restore') && /Quên mật khẩu chính = không khôi phục được/.test(document.body.innerText) && /vào được mọi tài khoản/.test(document.body.innerText) && /Google \\/ Microsoft vẫn có thể bắt đăng nhập lại/.test(document.body.innerText)"));
      await shot('4x_settings_vault_off_light');

      // ---- đặt mật khẩu chính
      await val('v_pw', PW1); await val('v_pw2', PW1 + 'x'); await click('v_on'); await wait(400);
      chk('mismatched confirmation refused', /không khớp/.test(await toastText()) && !ctx.store.cfg.settings.vault?.on);
      await val('v_pw', 'ngan'); await val('v_pw2', 'ngan'); await click('v_on');
      chk('too-short master password refused', await until(async () => /ít nhất 8/.test(await toastText()), 8000));
      await goVault(); await val('v_pw', PW1); await val('v_pw2', PW1); await click('v_on');
      chk('vault enabled: kdf scrypt N=2^16, salt + kcv saved', await until(() => { const v = disk().settings.vault || {}; return v.on && v.kdf && v.kdf.N === 65536 && v.kdf.r === 8 && v.kcv && v.salt; }, 20000));
      const rawCfg = fs.readFileSync(path.join(ud, 'config.json'), 'utf8') + fs.readFileSync(path.join(ud, 'secrets.json'), 'utf8');
      chk('master password stored nowhere on disk', !rawCfg.includes(PW1));
      await call('vault:setLock', { autoLockMin: 0 });   // test tự khoá ở dưới; tránh khoá giữa chừng
      await goVault();
      await val('v_url', bare); await val('v_acc', A1.id); await click('v_saveRepo');
      chk('repo + nick saved', await until(() => { const r = (disk().settings.vault || {}).repo; return r && r.url === bare && r.accId === A1.id && r.branch === 'main'; }));
      let delErr = ''; try { await call('git:deleteAccount', { id: A1.id }); } catch (e) { delErr = e.message; }
      chk('vault nick cannot be deleted while used', /sao lưu két sắt/.test(delErr), delErr);

      // ---- một trang đang hiện (tab about:blank) + một cửa sổ tách ra
      await call('br:new', { profileId: P1.id });
      const tabId = ctx.store.cfg.browser[P1.id].active;
      await ui(`selectProfile(${JSON.stringify(P1.id)}); selectTab('browser')`);
      const view = () => ctx.views[P1.id] && ctx.views[P1.id]['tab:' + tabId];
      chk('web view attached before lock', await until(() => view() && ctx.win.contentView.children.includes(view())));
      await call('br:new', { profileId: P2.id });
      const tab2 = ctx.store.cfg.browser[P2.id].active;
      await call('pop:out', { profileId: P2.id, slot: 'tab:' + tab2 });
      const popKey = P2.id + '|tab:' + tab2;
      chk('pop-out window open', await until(() => ctx.popped[popKey] && ctx.popped[popKey].win.isVisible()));

      // ---- khoá bằng Ctrl+Shift+L trong khung app
      await ui("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true, bubbles: true }))");
      chk('Ctrl+Shift+L locks', await until(() => locked()));
      chk('lock screen shown, app frame hidden + emptied', await until(uiLocked) && await ui(`document.getElementById('rail').innerHTML === '' && !document.body.innerText.includes(${JSON.stringify(NAME_MARK)})`));
      chk('web view detached but NOT destroyed', !ctx.win.contentView.children.includes(view()) && !view().webContents.isDestroyed());
      chk('pop-out window hidden (not closed)', !!ctx.popped[popKey] && !ctx.popped[popKey].win.isVisible() && !ctx.popped[popKey].win.isDestroyed());
      const blocked = await ui("mt.call('prof:save', { name: 'x' })");
      chk('UI commands refused while locked', !blocked.ok && /khoá/.test(blocked.error), JSON.stringify(blocked));
      const stL = await ui("mt.call('app:state').then(r => r.data)");
      chk('app:state while locked has no profiles/projects', stL.locked && !stL.profiles && !stL.projects && !JSON.stringify(stL).includes(NAME_MARK));
      ctx.pushEvent(P1.id, 'google', 'Sếp Lớn: Lương tháng', 'nội dung mật');
      const note = ctx.shownNotes[0] || {};
      chk('notification while locked shows no name/sender/content', note.title === 'Tom Multitask' && !/Sếp Lớn|Lương|nội dung mật|Bí Mật/.test(note.title + note.body), JSON.stringify(note));
      await shot('4x_lock_light');
      await vaultIdle();   // khoá → sao lưu nền

      // ---- mở khoá: sai rồi đúng
      await val('lockPw', 'sai-mat-khau-roi'); await ui("document.getElementById('lockForm').requestSubmit()");
      chk('wrong password: error, still locked', await until(async () => /Sai mật khẩu/.test(await ui("document.getElementById('lockErr').textContent")), 10000) && locked());
      await shot('4x_lock_wrong_light');
      chk('right password unlocks', await unlockUI(PW1));
      chk('web view re-attached after unlock', await until(() => ctx.win.contentView.children.includes(view())));
      chk('pop-out window shown again', await until(() => ctx.popped[popKey] && ctx.popped[popKey].win.isVisible()));
      await call('pop:dock', { profileId: P2.id, slot: 'tab:' + tab2, show: false });
      await ui(`selectProfile(${JSON.stringify(P1.id)}); selectTab('browser')`); await wait(300);

      // ---- sao lưu ngay → repo chỉ có file mã hoá
      await goVault(); await vaultIdle();
      const before = Number(gitc('rev-list', '--all', '--count').toString().trim() || 0);
      await click('v_backup');
      chk('"Sao lưu ngay" pushes', await until(async () => Number(gitc('rev-list', '--all', '--count').toString().trim()) > before && !(await call('lock:state')).running, 30000));
      await shot('4x_settings_vault_light');
      const files = gitc('ls-tree', '--name-only', 'main').toString().trim().split('\n').sort();
      chk('repo holds only README.md + the encrypted file', files.join(',') === ['README.md', V.FILE].sort().join(','), files.join(','));
      const all = execFileSync('git', ['--git-dir', bare, 'cat-file', '--batch-all-objects', '--batch']);
      const leaks = [TOKEN_MARK, COOKIE_MARK, NAME_MARK, MAIL_MARK, PW1, 'p2-cookie', 'session-only'].filter((m) => all.includes(Buffer.from(m, 'utf8')));
      chk('no plaintext markers anywhere in the repo (token, cookie, names, gmail, password)', leaks.length === 0, leaks.join(','));
      const log = gitc('log', '--format=%an <%ae>|%s', 'main').toString().trim().split('\n');
      chk('commit messages generic, author = chosen nick', log.every((l) => /^vault-bot <vault-bot@example\.test>\|vault update \d{4}-\d\d-\d\d \d\d:\d\d$/.test(l)), log[0]);
      const fileText = gitc('show', `main:${V.FILE}`).toString();
      const hdr = JSON.parse(fileText);
      chk('file header: v1, scrypt N=2^16, aes-256-gcm, 12-byte IV', hdr.v === 1 && hdr.kdf.N === 65536 && hdr.cipher === 'aes-256-gcm' && Buffer.from(hdr.iv, 'base64').length === 12);
      const data = await V.open(fileText, PW1);
      const ck = (data.cookies[P1.id] || []).find((c) => c.name === 'sid') || {};
      chk('decrypted content: config + token + cookies (httpOnly/secure/sameSite/expiry, session cookie)', data.secrets[A1.id] === TOKEN_MARK && data.config.profiles.length === 2 && ck.value === COOKIE_MARK && ck.httpOnly && ck.secure && ck.sameSite === 'strict' && ck.expirationDate > 0 && (data.cookies[P1.id] || []).some((c) => c.name === 'sess' && c.expirationDate === undefined) && (data.cookies[P2.id] || []).some((c) => c.name === 'tok'));

      // ---- khoá ngay trong trang web (Ctrl+Shift+L tới thẳng web view) → sao lưu khi khoá: không đổi thì không commit
      const c1 = gitc('rev-list', '--count', 'main').toString().trim();
      view().webContents.focus();
      view().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'L', modifiers: ['control', 'shift'] });
      chk('Ctrl+Shift+L inside a web page locks too', await until(() => locked(), 5000));
      await vaultIdle();
      chk('lock-time backup skipped when nothing changed', gitc('rev-list', '--count', 'main').toString().trim() === c1);
      chk('unlock again', await unlockUI(PW1));

      // ---- Ctrl+K "Khoá app"
      await ui('openPal()'); await wait(300);
      await ui("document.getElementById('palIn').value = 'khoa app'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(200);
      chk('Ctrl+K lists "Khoá app"', await ui("/Khoá app/.test(document.getElementById('palRes').textContent)"));
      await ui("document.getElementById('palIn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))");
      chk('Ctrl+K "Khoá app" locks', await until(() => locked(), 5000));
      await vaultIdle();
      chk('unlock after Ctrl+K lock', await unlockUI(PW1));

      // ---- tự khoá (METATOOLS_LOCK_UNIT_MS rút "phút" thành giây)
      await goVault();
      await val('v_auto', '5');
      chk('auto-lock setting saved', await until(() => disk().settings.vault.autoLockMin === 5));
      const t0 = Date.now();
      chk('auto-locks after N "minutes" without input', await until(() => locked(), 20000), `${Math.round((Date.now() - t0) / 100) / 10}s`);
      await vaultIdle();
      chk('unlock after auto-lock', await unlockUI(PW1));
      await call('vault:setLock', { autoLockMin: 0 });

      // ---- ghi nhớ trên máy này
      await goVault();
      if (await ui("!!document.getElementById('v_remember')")) {
        await click('v_remember');
        chk('remember-on-this-machine stores the key (safeStorage)', await until(() => ctx.store.hasToken('__vaultKey') && disk().settings.vault.remember === true));
        await goVault(); await click('v_remember');
        chk('remember off removes it', await until(() => !ctx.store.hasToken('__vaultKey') && disk().settings.vault.remember === false));
      } else chk('remember toggle shown', false);

      // ---- đổi mật khẩu chính
      await goVault(); await vaultIdle();
      await val('v_old', 'khong-dung-dau'); await val('v_new', PW2); await val('v_new2', PW2); await click('v_change');
      chk('change password: wrong current password refused', await until(async () => /không đúng/.test(await toastText()), 10000) && disk().settings.vault.kcv);
      const oldKcv = disk().settings.vault.kcv;
      await goVault(); await val('v_old', PW1); await val('v_new', PW2); await val('v_new2', PW2); await click('v_change');
      chk('change password: new salt + kcv', await until(() => disk().settings.vault.kcv !== oldKcv, 20000));
      await vaultIdle();
      await goVault(); await click('v_backup');
      await until(async () => !(await call('lock:state')).running && (await call('lock:state')).lastBackup > 0, 30000); await vaultIdle();
      const t2 = gitc('show', `main:${V.FILE}`).toString();
      let oldErr = ''; try { await V.open(t2, PW1); } catch (e) { oldErr = e.code; }
      chk('after change: repo file opens with the new password only', (await V.open(t2, PW2)).config.profiles.length === 2 && oldErr === 'WRONG_PASSWORD');

      // ---- tối
      await call('app:setTheme', { theme: 'dark' }); await ui('refresh()'); await wait(400);
      await goVault(); await shot('4x_settings_vault_dark');
      await call('lock:now'); await until(uiLocked); await shot('4x_lock_dark');
      await vaultIdle(); await unlockUI(PW2);
      await call('app:setTheme', { theme: 'light' });

      // ---- thoát app = sao lưu lần cuối (lượt 2 kiểm hồ sơ này có trong két)
      await call('prof:save', { name: 'Hồ sơ lúc thoát', color: '#69db7c', notifyApps: { slack: false } });
      fs.writeFileSync(path.join(out, 'handoff.json'), JSON.stringify({ repo: bare, profiles: [P1.id, P2.id], acc: A1.id }));
    } else {
      // ================================================================ lượt 2: máy mới
      const H = JSON.parse(fs.readFileSync(path.join(process.env.METATOOLS_32_FROM, 'handoff.json'), 'utf8'));
      const bare2 = H.repo;
      chk('fresh userData: no profiles, not locked', ctx.store.cfg.profiles.length === 0 && !locked());
      await call('app:setTheme', { theme: 'dark' }); await ui('refresh()'); await wait(400);
      chk('welcome screen offers "Khôi phục từ két sắt"', await until(() => ui("!document.getElementById('pEmpty').classList.contains('hidden') && !!document.getElementById('emptyRestore')")));
      await shot('4x_welcome_restore_dark');
      await click('emptyRestore'); await until(() => ui("!!document.getElementById('r_url')"));
      await val('r_url', bare2); await val('r_user', 'reader-bot'); await val('r_token', 'tok-dummy-reader'); await val('r_pw', 'sai-mat-khau-moi');
      await shot('4x_restore_modal_dark');
      await call('app:setTheme', { theme: 'light' }); await ui('applyTheme()'); await ui("S.settings.theme='light'; applyTheme()"); await wait(300);
      await shot('4x_restore_modal_light');
      await click('r_go');
      chk('restore with a wrong password: clear error, nothing changed', await until(async () => /Sai mật khẩu/.test(await ui("document.getElementById('r_err').textContent")), 30000) && ctx.store.cfg.profiles.length === 0);
      await shot('4x_restore_wrong_light');
      await val('r_url', path.join(path.dirname(bare2), 'khong-co.git')); await val('r_pw', PW2); await click('r_go');
      chk('restore from a missing repo: clear error', await until(async () => /Không tìm thấy repo|thất bại/.test(await ui("document.getElementById('r_err').textContent")), 30000) && ctx.store.cfg.profiles.length === 0, await ui("document.getElementById('r_err').textContent"));
      await val('r_url', bare2); await val('r_pw', PW2);
      const loaded = new Promise((r) => ctx.win.webContents.once('did-finish-load', r));
      await click('r_go');
      await Promise.race([loaded, wait(40000)]); await wait(1200);
      const ps = ctx.store.cfg.profiles;
      chk('profiles restored with the same ids (incl. the one saved at quit)', ps.length === 3 && H.profiles.every((id) => ps.some((p) => p.id === id)) && ps.some((p) => p.name === NAME_MARK && p.gmail === MAIL_MARK) && ps.some((p) => p.name === 'Hồ sơ lúc thoát'), ps.map((p) => p.name).join(','));
      chk('git nick + token restored (re-encrypted locally)', ctx.store.cfg.gitAccounts.some((a) => a.id === H.acc) && ctx.store.getToken(H.acc) === TOKEN_MARK);
      const c1 = await session.fromPartition('persist:p-' + H.profiles[0]).cookies.get({});
      const c2 = await session.fromPartition('persist:p-' + H.profiles[1]).cookies.get({});
      const sid = c1.find((c) => c.name === 'sid') || {}; const pref = c1.find((c) => c.name === 'pref') || {}; const sess = c1.find((c) => c.name === 'sess') || {}; const tok = c2.find((c) => c.name === 'tok') || {};
      chk('cookie restored into partition: httpOnly + secure + SameSite=Strict + expiry + host-only', sid.value === COOKIE_MARK && sid.httpOnly && sid.secure && sid.sameSite === 'strict' && sid.expirationDate > Date.now() / 1000 && sid.hostOnly && sid.domain === 'app.example.test', JSON.stringify(sid));
      chk('domain cookie restored as domain cookie', pref.value === 'dark' && pref.domain === '.example.test' && !pref.hostOnly && pref.sameSite === 'lax', JSON.stringify(pref));
      chk('session-only cookie restored', sess.value === 'session-only' && sess.session === true && sess.domain === 'plain.example.test', JSON.stringify(sess));
      chk('second profile cookie restored (SameSite=None + secure)', tok.value === 'p2-cookie' && tok.sameSite === 'no_restriction' && tok.secure, JSON.stringify(tok));
      chk('no cross-profile leak', !c2.some((c) => c.name === 'sid') && !c1.some((c) => c.name === 'tok'));
      const v = ctx.store.cfg.settings.vault || {};
      chk('vault on, unlocked, repo kept, remember/Touch ID off on the new machine', v.on && !locked() && v.repo && v.repo.url === bare2 && !v.remember && !v.touchId);
      chk('UI reloaded with profiles + restore toast', await until(async () => (await ui("!!S && !S.locked && S.profiles.length === 3 && document.getElementById('pEmpty').classList.contains('hidden')")), 10000) && /Đã khôi phục 3 hồ sơ/.test(await toastText()), await toastText());
      await shot('4x_restored_light');
      await call('lock:now');
      chk('restored machine can lock + unlock with the master password', await until(uiLocked) && await unlockUI(PW2));
      // khoá → sao lưu trên máy mới
      await vaultIdle();
      chk('backup from the new machine works', (await call('vault:backup')).pushed === true);
    }
  } catch (e) {
    chk('selftest crashed', false, e.stack || e.message);
  }
  fs.writeFileSync(path.join(out, `result-${phase}.json`), JSON.stringify(res, null, 2));
  console.log('SELFTEST32', phase, res.filter((r) => r.ok).length, '/', res.length);
  if (phase === 'backup') {
    // thoát "thật" (before-quit) để kiểm sao lưu khi thoát app
    setTimeout(() => app.exit(3), 60000);
    app.quit();
  } else {
    app.exit(0);
  }
};
