'use strict';
// 3.0 — khung mới (cột dịch vụ, đổi tài khoản, Hộp thư chung, hộp lệnh, Cài đặt chia mục, sáng/tối) + Trình duyệt có tab
// + tách cửa sổ. Kiểm luồng là chính, kèm ảnh chụp (giao diện + trang web ghép lại bằng test/compose30.py).
// Chạy: METATOOLS_USERDATA=<tmp> METATOOLS_NO_TRAY=1 METATOOLS_30_SELFTEST=<dir> METATOOLS_GMAIL_FEED=http://127.0.0.1:39178/feed/{gmail} METATOOLS_GMAIL_POLL_MS=3600000 elx.sh <app>
const fs = require('fs');
const path = require('path');
const http = require('http');
const { app, nativeTheme, session } = require('electron');

module.exports = async function selftest30(ctx) {
  const out = process.env.METATOOLS_30_SELFTEST;
  fs.mkdirSync(out, { recursive: true });
  const res = []; const shots = {};
  const chk = (n, c, x = '') => { res.push({ n, ok: !!c, x: String(x).slice(0, 300) }); console.log(c ? 'PASS' : 'FAIL', '[30]', n, x); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const call = async (ch, arg) => ctx.handlers[ch](arg || {});
  const ui = ctx.ui;
  const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch (_) { /* not yet */ } await wait(150); } return false; };
  const cv = () => ctx.win.contentView.children;
  const shownView = () => cv().find((c) => c.webContents && c.webContents !== ctx.win.webContents);
  // ảnh: giao diện (capturePage chỉ thấy 1 webContents) + trang web đang gắn, ghép sau bằng Pillow
  // capturePage đôi khi lỗi trên Xvfb (UnknownVizError) khi vừa đổi giao diện: thử lại, không làm hỏng cả bài test
  const cap = async (wc) => { for (let i = 0; i < 4; i++) { try { return await wc.capturePage(); } catch (e) { console.log('capture retry', e.message); await new Promise((r) => setTimeout(r, 600)); } } return null; };
  const shot = async (name, w = ctx.win) => {
    const ui0 = await cap(w.webContents); if (!ui0) return;
    fs.writeFileSync(path.join(out, name + '.ui.png'), ui0.toPNG());
    const v = w.contentView.children.find((c) => c.webContents && c.webContents !== w.webContents);
    const meta = { w: w.getContentSize()[0], view: null };
    const vi = v && await cap(v.webContents);
    if (vi) { fs.writeFileSync(path.join(out, name + '.view.png'), vi.toPNG()); meta.view = v.getBounds(); }
    shots[name] = meta;
  };
  const key = (wc, keyCode, modifiers = []) => { wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };

  // trang web giả (tab trình duyệt) + feed Gmail giả
  let mails = [['m1', 'Báo giá tháng 12'], ['m2', 'Lịch họp']];
  const page = (title, body, bg) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="margin:0;font:15px system-ui;background:${bg};color:#222"><div style="padding:28px"><h1 style="margin:0 0 10px">${title}</h1><p>${body}</p><p><a href="/b">trang B</a></p><textarea id="ta" style="width:420px;height:70px">Anh ơi build mới lên chưa?</textarea></div></body>`;
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/feed/')) {
      if (!/SID=ok/.test(q.headers.cookie || '')) { r.writeHead(401); r.end('login'); return; }
      r.writeHead(200, { 'content-type': 'application/atom+xml' });
      r.end(`<feed><fullcount>${mails.length}</fullcount>${mails.map(([id, t]) => `<entry><title>${t}</title><summary>nội dung ${id}</summary><id>${id}</id><author><name>Khách</name></author></entry>`).join('')}</feed>`);
      return;
    }
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    if (q.url.startsWith('/b')) r.end(page('Trang B', 'Trang thứ hai để thử Quay lại.', '#eef7ff'));
    else if (q.url.startsWith('/wiki')) r.end(page('Wiki công ty', 'Tài liệu nội bộ (trang mở sẵn của hồ sơ).', '#f4fff0'));
    else r.end(page('Bảng kế hoạch', 'Trang thử trong Trình duyệt của hồ sơ.', '#fff7ef'));
  });
  await new Promise((r) => srv.listen(39178, '127.0.0.1', r));
  const L = 'http://127.0.0.1:39178';
  try {
    ctx.win.setContentSize(1320, 820); ctx.win.show();
    await new Promise((r) => (ctx.win.webContents.isLoading() ? ctx.win.webContents.once('did-finish-load', r) : r()));
    await wait(800);
    nativeTheme.themeSource = 'light';
    chk('empty state + service rail without profiles', await ui("!document.getElementById('pEmpty').classList.contains('hidden') && document.querySelectorAll('#rail .svc').length === 8"));

    // ---- hồ sơ: Slack tắt chạy ngầm để pod nhẹ; Mrs Bi bật Teams
    const p1 = await call('prof:save', { name: 'Tom · MetaX', gmail: 'tom@metax.vn', color: '#ff6b6b', notifyApps: { slack: false }, startPages: [L + '/wiki'] });
    const p2 = await call('prof:save', { name: 'Long · Gangster', color: '#4dabf7', notifyApps: { slack: false } });
    const p3 = await call('prof:save', { name: 'Mrs Bi', color: '#f783ac', teams: true, notifyApps: { slack: false } });
    let bad = ''; try { await call('prof:save', { name: 'x', teams: true, teamsUrl: 'https://evil.com/x' }); } catch (e) { bad = e.message; }
    chk('Teams link must be teams.microsoft.com', /Teams/.test(bad), bad);
    const B1 = ctx.store.cfg.browser[p1.id];
    chk('new profile gets browser tabs Drive + Gmail + start page (pinned)', B1 && B1.tabs.map((t) => t.kind).join(',') === 'drive,gmail,start' && B1.tabs.every((t) => t.pinned) && /authuser=tom%40metax\.vn/.test(B1.tabs[0].url), JSON.stringify(B1 && B1.tabs.map((t) => t.url)));
    chk('config schema 3 on disk', JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8')).schema === 3);
    await ui(`refresh().then(() => selectProfile(${JSON.stringify(p1.id)}))`); await wait(600);
    const rail = await ui("[...document.querySelectorAll('#rail .svc')].map(b => b.dataset.s + ':' + b.querySelector('.lbl').textContent).join(',')");
    chk('rail = services with labels (Teams shown because one profile has it)', rail === 'inbox:Hộp thư,slack:Slack,discord:Discord,browser:Trình duyệt,trello:Trello,teams:Teams,git:Git,projects:Dự án,settings:Cài đặt', rail);
    chk('account switcher shows the current profile', (await ui("document.getElementById('acctName').textContent")) === 'Tom · MetaX');
    const sv = ctx.views[p1.id] && ctx.views[p1.id].slack;
    chk('Slack of profile 1 shown under title bar + service bar (76, 84)', sv && cv().includes(sv) && sv.getBounds().x === 76 && sv.getBounds().y === 84, JSON.stringify(sv && sv.getBounds()));
    chk('same session partition as 2.x (persist:p-<id>)', sv && sv.webContents.session === session.fromPartition('persist:p-' + p1.id));

    // ---- số tin theo dịch vụ (cộng mọi hồ sơ) + Hộp thư chung
    ctx.pushEvent(p1.id, 'slack', '#gangster-dev · Long', 'Anh ơi em push collider + prefab rồi');
    ctx.pushEvent(p2.id, 'slack', '@Tom · DM', 'Build Test 30/11 em cài được rồi');
    ctx.pushEvent(p2.id, 'trello', 'Board Gangster · thẻ "LOD xe"', 'Long chuyển thẻ sang "Chờ duyệt"');
    ctx.pushEvent(p3.id, 'teams', 'Lớp 10pro', 'Lịch dạy tháng 12');
    ctx.pushEvent(p3.id, 'discord', '#unity-mcp', 'Bản 1.3 ra mắt');
    await wait(400);
    // Gmail qua feed → số nằm ở dịch vụ Trình duyệt
    await session.fromPartition('persist:p-' + p1.id).cookies.set({ url: L, name: 'SID', value: 'ok' });
    ctx.gmailPollAll();
    chk('Gmail feed count is counted under Trình duyệt', await until(async () => (await call('app:state')).badges[p1.id].google.n === 2));
    await wait(300);
    const rb = JSON.parse(await ui("JSON.stringify(Object.fromEntries([...document.querySelectorAll('#rail .svc')].map(b => [b.dataset.s, (b.querySelector('.rcnt:not(.hidden)')||{}).textContent||''])))"));
    chk('rail badges = per-service sums over profiles', rb.slack === '2' && rb.trello === '1' && rb.teams === '1' && rb.discord === '1' && rb.browser === '2' && rb.inbox === '5', JSON.stringify(rb));
    await ui('closeAll(); go("inbox")'); await wait(700);
    const ib = JSON.parse(await ui("JSON.stringify({ n: document.querySelectorAll('#pInbox .item').length, sub: document.querySelector('#pInbox .sub').textContent, first: document.querySelector('#pInbox .item .t').textContent })"));
    chk('inbox lists every unread item across profiles', ib.n === 5 && /5 tin chưa đọc/.test(ib.sub) && ib.first === '#unity-mcp', JSON.stringify(ib));
    await shot('01_inbox_light');
    await ui("document.querySelector('#pInbox .fchip[data-f=\"slack\"]').click()"); await wait(500);
    chk('inbox filter by service (Slack = 2)', (await ui("document.querySelectorAll('#pInbox .item').length")) === 2);
    await ui(`document.querySelector('#pInbox .fchip[data-f="${p3.id}"]').click()`); await wait(500);
    chk('inbox filter by profile (Mrs Bi = 2)', (await ui("document.querySelectorAll('#pInbox .item').length")) === 2);
    await ui("document.querySelector('#pInbox .item').click()"); await wait(900);
    chk('click inbox item → opens that service for that profile', ctx.current().profileId === p3.id && ['teams', 'discord'].includes(ctx.current().tab) && (await ui('panel')) === 'web', JSON.stringify(ctx.current()));
    await ui("inboxFilter='all'; go('inbox')"); await wait(400);
    await ui("document.getElementById('fd_read').click()"); await wait(700);
    chk('Đánh dấu đã đọc → inbox badge cleared', (await call('app:state')).inbox === 0 && (await ui("(document.querySelector('#rail .svc[data-s=inbox] .rcnt')||{}).textContent||''")) === '');

    // ---- đổi tài khoản: bảng như Gmail, số tin từng dịch vụ, Ctrl+1…9
    ctx.pushEvent(p2.id, 'slack', 'tin mới', 'x'); ctx.pushEvent(p2.id, 'trello', 'thẻ', 'y');
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('slack')`); await wait(800);
    const v0 = shownView(); const b0 = v0 && v0.getBounds();
    await ui('openAcct()');
    chk('account popover over a web page: page swapped for its snapshot (not resized)', await until(() => !cv().includes(v0) && ui("!document.getElementById('frozen').classList.contains('hidden')")), '');
    const ap = JSON.parse(await ui("JSON.stringify([...document.querySelectorAll('#acctPop .prow[data-p]')].map(r => r.querySelector('.n').textContent + '|' + r.querySelector('.c').textContent + '|' + ((r.querySelector('.kbd')||{}).textContent||'')))"));
    chk('popover: one row per profile with per-service unread + shortcut', ap.length === 3 && /Slack 1 · Trello 1/.test(ap[1]) && /Gmail 2/.test(ap[0]) && /Ctrl 2$/.test(ap[1]), JSON.stringify(ap));
    await shot('02_account_switcher');
    await ui(`document.querySelector('#acctPop .prow[data-p="${p2.id}"]').click()`); await wait(900);
    const v2 = ctx.views[p2.id] && ctx.views[p2.id].slack;
    chk('pick profile → same service (Slack) of that profile, popover closed, same bounds', v2 && cv().includes(v2) && !cv().includes(v0) && JSON.stringify(v2.getBounds()) === JSON.stringify(b0) && await ui("document.getElementById('acctPop').classList.contains('hidden') && document.getElementById('frozen').classList.contains('hidden')"), JSON.stringify(v2 && v2.getBounds()));
    chk('opening Slack of profile 2 marks its Slack notifications read', (await call('app:state')).badges[p2.id].slack.n === 0);
    // Xvfb: the web view may take the focus back a moment later (focusNext); retry the key a few times
    for (let i = 0; i < 4 && ctx.current().profileId !== p3.id; i++) {
      await wait(400); ctx.win.webContents.focus(); await ui('document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1');
      key(ctx.win.webContents, '3', ['control']); await wait(600);
    }
    chk('Ctrl+3 in the app frame → profile 3', ctx.current().profileId === p3.id, ctx.current().profileId);
    const v3 = ctx.ensureView(ctx.store.cfg.profiles.find((x) => x.id === p3.id), 'slack'); await until(() => !v3.webContents.isLoading(), 15000);
    for (let i = 0; i < 4 && ctx.current().profileId !== p1.id; i++) { v3.webContents.focus(); await wait(200); key(v3.webContents, '1', ['control']); await wait(700); }
    chk('Ctrl+1 inside the web page → profile 1 (forwarded from the page)', ctx.current().profileId === p1.id, ctx.current().profileId);
    // dải hồ sơ trong thanh dịch vụ
    const pills = await ui("[...document.querySelectorAll('#quick button')].map(b => b.textContent.trim()).join('|')");
    chk('service bar has profile pills for the same service', /Tom/.test(pills.split('|')[0]) && pills.split('|').length === 3, pills);
    await ui("document.querySelectorAll('#quick button')[1].click()"); await wait(600);
    chk('pill → switch account for this service', ctx.current().profileId === p2.id && ctx.current().tab === 'slack');
    // Teams chỉ có ở hồ sơ bật Teams
    await ui("selectTab('teams')"); await wait(800);
    chk('Teams: profile without Teams → jumps to a profile that has it', ctx.current().profileId === p3.id && ctx.current().tab === 'teams' && !!ctx.views[p3.id].teams && /teams\.(microsoft|live)\.com|microsoftonline|live\.com|about:blank|^$/.test(ctx.views[p3.id].teams.webContents.getURL() || ''), ctx.views[p3.id].teams && ctx.views[p3.id].teams.webContents.getURL());
    chk('Teams pills list only profiles with Teams', (await ui("document.querySelectorAll('#quick button').length")) === 0);

    // ---- hộp lệnh Ctrl+K: tìm không dấu
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('slack')`); await wait(500);
    for (let i = 0; i < 4 && await ui("document.getElementById('palette').classList.contains('hidden')"); i++) {
      await wait(300); ctx.win.webContents.focus(); await ui('document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1');
      key(ctx.win.webContents, 'K', ['control']); await wait(500);
    }
    chk('Ctrl+K opens the palette', await ui("!document.getElementById('palette').classList.contains('hidden')"), await ui("document.activeElement && document.activeElement.id"));
    await ui("document.getElementById('palIn').value = 'slack long'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(300);
    chk('fuzzy: "slack long" → Slack · Long · Gangster first', (await ui("document.querySelector('#palRes .pr.sel .l').textContent")) === 'Slack · Long · Gangster');
    await ui("document.getElementById('palIn').value = 'cai dat thong bao'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(300);
    chk('accent-insensitive: "cai dat thong bao" → Cài đặt › Thông báo', (await ui("document.querySelector('#palRes .pr.sel .l').textContent")) === 'Cài đặt › Thông báo');
    await ui("document.getElementById('palIn').value = 'trinh duyet mrs'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(300);
    await shot('03_palette');
    key(ctx.win.webContents, 'Down'); await wait(150); key(ctx.win.webContents, 'Up'); await wait(150);
    key(ctx.win.webContents, 'Return'); ctx.win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' }); await wait(900);
    chk('arrows + Enter run the item (Trình duyệt · Mrs Bi)', ctx.current().profileId === p3.id && ctx.current().tab === 'browser' && await ui("document.getElementById('palette').classList.contains('hidden')"), JSON.stringify(ctx.current()));

    // ---- Trình duyệt có tab
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('browser')`); await wait(800);
    const tabsUi = await ui("[...document.querySelectorAll('#btabs .btab')].map(t => t.querySelector('.tt').textContent + (t.classList.contains('on') ? '*' : '')).join(',')");
    chk('browser tab strip: Drive (active) + Gmail + start page', /^Drive\*,Gmail,/.test(tabsUi), tabsUi);
    const drive = ctx.views[p1.id]['tab:' + B1.tabs[0].id];
    chk('browser view sits below the tab strip (y = 44+40+36)', drive && cv().includes(drive) && drive.getBounds().y === 120, JSON.stringify(drive && drive.getBounds()));
    chk('Drive tab uses the profile Google account (authuser)', drive && /authuser=tom%40metax\.vn|accounts\.google\.com/.test(drive.webContents.getURL() || B1.tabs[0].url), drive && drive.webContents.getURL());
    await call('br:new', { profileId: p1.id, url: L + '/a' });
    const tA = ctx.store.cfg.browser[p1.id].tabs.find((t) => t.url === L + '/a');
    const vA = tA && ctx.views[p1.id]['tab:' + tA.id];
    chk('new tab opens + is active + shown', vA && cv().includes(vA) && ctx.store.cfg.browser[p1.id].active === tA.id && await until(() => vA.webContents.getTitle() === 'Bảng kế hoạch'), vA && vA.webContents.getURL());
    chk('tab title follows the page', await until(() => ui(`[...document.querySelectorAll('#btabs .btab')].some(t => t.querySelector('.tt').textContent === 'Bảng kế hoạch' && t.classList.contains('on'))`)));
    // thanh địa chỉ: gõ tên miền trơn
    await ui("(() => { const a = document.getElementById('addr'); a.focus(); a.value = '127.0.0.1:39178/b'; a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()");
    chk('address bar navigates the active tab', await until(() => vA.webContents.getTitle() === 'Trang B'), vA.webContents.getURL());
    chk('back button enabled after navigation', await until(() => ui("!document.querySelector('#navs [data-nav=back]').disabled")));
    await ui("document.querySelector('#navs [data-nav=back]').click()");
    chk('back works', await until(() => vA.webContents.getTitle() === 'Bảng kế hoạch'));
    await wait(1300);   // tab list saved (debounced)
    const disk = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8'));
    chk('open tabs remembered on disk', disk.browser[p1.id].tabs.some((t) => t.id === tA.id && t.url === L + '/a'), JSON.stringify(disk.browser[p1.id].tabs.map((t) => t.url)));
    await shot('04_browser_tabs_light');
    // link từ Slack → tab trong Trình duyệt
    const sl1 = ctx.ensureView(ctx.store.cfg.profiles.find((x) => x.id === p1.id), 'slack');
    const n0 = ctx.store.cfg.browser[p1.id].tabs.length;
    const r1 = ctx.routeLink(ctx.store.cfg.profiles.find((x) => x.id === p1.id), 'https://docs.google.com/document/d/abc/edit', 'slack');
    const st1 = ctx.store.cfg.browser[p1.id];
    chk('Google Docs link from Slack → new browser tab (with authuser) of the same profile', r1.action === 'deny' && st1.tabs.length === n0 + 1 && /docs\.google\.com.*authuser=tom%40metax\.vn/.test(st1.tabs.find((t) => t.id === st1.active).url) && ctx.current().tab === 'browser', st1.tabs.find((t) => t.id === st1.active).url);
    ctx.routeLink(ctx.store.cfg.profiles.find((x) => x.id === p1.id), L + '/a', 'slack');
    chk('same link again → existing tab reused', ctx.store.cfg.browser[p1.id].tabs.length === n0 + 1 && ctx.store.cfg.browser[p1.id].active === tA.id);
    const pop1 = ctx.routeLink(ctx.store.cfg.profiles.find((x) => x.id === p1.id), 'https://accounts.google.com/o/oauth2/auth?x=1', 'tab:' + tA.id);
    chk('sign-in popup from a browser tab stays a same-session popup', pop1.action === 'allow' && pop1.overrideBrowserWindowOptions.webPreferences.partition === 'persist:p-' + p1.id);
    const docsTab = st1.tabs.find((t) => /docs\.google/.test(t.url));
    await call('br:close', { profileId: p1.id, id: docsTab.id });
    chk('close tab → view closed, neighbour active, pinned tabs kept', !ctx.views[p1.id]['tab:' + docsTab.id] && ctx.store.cfg.browser[p1.id].tabs.filter((t) => t.pinned).length === 3);
    let pinClose = await call('br:close', { profileId: p1.id, id: 'nope' });
    chk('closing an unknown tab is a no-op', pinClose === false);
    // Ctrl+T từ trong trang
    const nT = ctx.store.cfg.browser[p1.id].tabs.length;
    await call('br:activate', { profileId: p1.id, id: tA.id }); await wait(300);
    for (let i = 0; i < 4 && ctx.store.cfg.browser[p1.id].tabs.length === nT; i++) { vA.webContents.focus(); await wait(200); key(vA.webContents, 'T', ['control']); await until(() => ctx.store.cfg.browser[p1.id].tabs.length > nT, 3000); }
    chk('Ctrl+T inside a browser tab → new tab + address bar focused', ctx.store.cfg.browser[p1.id].tabs.length === nT + 1 && await until(() => ui("document.activeElement.id === 'addr'"), 2000), ctx.store.cfg.browser[p1.id].tabs.length + ' vs ' + nT + ' focus=' + await ui('document.activeElement.id'));
    const blank = ctx.store.cfg.browser[p1.id].tabs.find((t) => t.id === ctx.store.cfg.browser[p1.id].active);
    if (blank && blank.id !== tA.id && !blank.pinned) await call('br:close', { profileId: p1.id, id: blank.id });

    // ---- tách cửa sổ: cùng webContents, không tải lại
    await call('br:activate', { profileId: p1.id, id: tA.id }); await wait(400);
    const wcA = vA.webContents; await wcA.executeJavaScript('window.__mark = 4242; document.getElementById("ta").value = "đang gõ dở"; 1');
    await ui('popOutCurrent()'); await wait(1500);
    const kA = p1.id + '|tab:' + tA.id; const recA = ctx.popped[kA];
    chk('pop out a browser tab → own window holding the SAME webContents (no reload)', recA && recA.win.contentView.children.includes(vA) && vA.webContents === wcA && (await wcA.executeJavaScript('window.__mark')) === 4242 && (await wcA.executeJavaScript('document.getElementById("ta").value')) === 'đang gõ dở', recA && recA.win.getTitle());
    chk('main window no longer holds that view + shows "đang mở ở cửa sổ riêng"', !cv().includes(vA) && await ui("!!document.querySelector('#webArea .poppedNote')"));
    chk('popped tab marked in the tab strip', await ui(`!!document.querySelector('#btabs .btab[data-id="${tA.id}"] .popd')`));
    await until(() => recA.win.webContents.executeJavaScript("document.getElementById('pName').textContent === 'Tom · MetaX'"), 5000);
    chk('pop-out header shows profile + address', await recA.win.webContents.executeJavaScript("document.getElementById('pName').textContent === 'Tom · MetaX' && /127\\.0\\.0\\.1:39178\\/a/.test(document.getElementById('pAddr').value)"));
    chk('pop-out view sits below its 40 px header', vA.getBounds().y === 40 && vA.getBounds().width === recA.win.getContentSize()[0], JSON.stringify(vA.getBounds()));
    // 3.0.2: menu Dán của Google Docs cần execCommand('paste') (enableDeprecatedPaste) — cả ở cửa sổ tách
    require('electron').clipboard.writeText('dán-từ-menu 302');
    const pasted = await wcA.executeJavaScript("(() => { const t = document.getElementById('ta'); const keep = t.value; t.value = ''; t.focus(); const r = [document.queryCommandSupported('paste'), document.execCommand('paste'), t.value]; t.value = keep; return r; })()", true);
    chk('3.0.2 popped tab: queryCommandSupported/execCommand("paste") work (Docs menu Paste)', pasted[0] === true && pasted[1] === true && pasted[2] === 'dán-từ-menu 302', JSON.stringify(pasted));
    const nTabs = ctx.store.cfg.browser[p1.id].tabs.length; const ws0 = ctx.webStoreNotes();
    const ws = ctx.routeLink(ctx.store.cfg.profiles.find((x) => x.id === p1.id), 'https://chrome.google.com/webstore/detail/ghbmnnjooekpmoecnnnilnnbdlolhkhi', 'tab:' + tA.id);
    chk('3.0.2 Chrome Web Store link from Docs → not opened (no new tab), one note', ws.action === 'deny' && ctx.store.cfg.browser[p1.id].tabs.length === nTabs && ctx.webStoreNotes() === ws0 + 1);
    await shot('05_main_with_popped_tab');
    await shot('06_popout_window', recA.win);
    // dịch trong cửa sổ tách: bản dịch hiện trong chính cửa sổ đó
    await wcA.executeJavaScript("(() => { const t = document.getElementById('ta'); t.focus(); t.select(); return 1; })()");
    wcA.focus(); key(wcA, 'E', ['control', 'shift']);
    chk('Ctrl+Shift+E in a popped page → translation panel in that window (page shrinks to fit)', await until(() => recA.win.webContents.executeJavaScript("!document.getElementById('ptr').classList.contains('hidden')"), 6000) && await until(() => vA.getBounds().height === recA.win.getContentSize()[1] - 40 - 230, 3000), JSON.stringify(vA.getBounds()));
    await until(() => recA.win.webContents.executeJavaScript("!!document.getElementById('tr_out') || !!document.querySelector('#ptr .warnbox')"), 12000);
    await shot('07_popout_translate', recA.win);
    await recA.win.webContents.executeJavaScript("document.getElementById('tr_close').click()"); await wait(400);
    // Slack của hồ sơ 2 cũng tách ra → 2 cửa sổ riêng cùng lúc, cửa sổ chính vẫn dùng được
    await ui(`selectProfile(${JSON.stringify(p2.id)}); selectTab('slack')`); await wait(600);
    const s2 = ctx.views[p2.id].slack; const s2wc = s2.webContents;
    await call('pop:out', { profileId: p2.id, kind: 'slack' }); await wait(1200);
    const recS = ctx.popped[p2.id + '|slack'];
    chk('second pop-out (Slack of profile 2) at the same time', recS && recA && !recS.win.isDestroyed() && !recA.win.isDestroyed() && recS.win.contentView.children.includes(s2) && s2.webContents === s2wc);
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('slack')`); await wait(700);
    chk('main window shows Slack of profile 1 meanwhile', cv().includes(ctx.views[p1.id].slack));
    // tin nhắn từ trang đang ở cửa sổ riêng vẫn vào Hộp thư + có số
    await until(() => !s2wc.isLoading(), 15000);
    const ev0 = ctx.events.length;
    await s2wc.executeJavaScript("new Notification('Long', { body: 'tin từ cửa sổ riêng' }); 1");
    chk('notification from a popped-out page reaches the inbox', await until(() => ctx.events.length === ev0 + 1 && ctx.events[0].p === p2.id && ctx.events[0].k === 'slack'));
    // ngủ app: view đang ở cửa sổ riêng không bao giờ ngủ
    await call('app:setSleep', { min: 1 });
    const slept = ctx.sleepIdle(Date.now() + 30 * 60000);
    chk('sleep-idle never sleeps a popped-out view', !slept.includes(`${p1.id}:tab:${tA.id}`) && !slept.includes(`${p2.id}:slack`) && ctx.views[p1.id]['tab:' + tA.id] && ctx.views[p2.id].slack, slept.join(','));
    chk('…but other hidden idle views do sleep', slept.length > 0, slept.join(','));
    await call('app:setSleep', { min: 10 });
    // vị trí cửa sổ được nhớ
    recA.win.setBounds({ x: 120, y: 90, width: 900, height: 640 }); await wait(1300);
    chk('pop-out window position remembered', ctx.store.cfg.popouts[kA] && ctx.store.cfg.popouts[kA].width === 900, JSON.stringify(ctx.store.cfg.popouts[kA]));
    // đóng cửa sổ → trang về cửa sổ chính, không tải lại
    recA.win.close(); await wait(800);
    chk('closing the pop-out docks the view back (not destroyed, not reloaded)', !ctx.popped[kA] && !wcA.isDestroyed() && (await wcA.executeJavaScript('window.__mark')) === 4242, '');
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('browser')`); await call('br:activate', { profileId: p1.id, id: tA.id }); await wait(600);
    chk('docked tab is shown again in the main window', cv().includes(vA) && vA.getBounds().y === 120 && !(await ui("!!document.querySelector('#webArea .poppedNote')")));
    await call('pop:out', { profileId: p1.id, slot: 'tab:' + tA.id }); await wait(900);
    const b2 = ctx.popped[kA] && ctx.popped[kA].win.getBounds();
    chk('re-opened pop-out comes back at the remembered size', b2 && b2.width === 900 && b2.height >= 600, JSON.stringify(b2));
    await call('pop:dock', { profileId: p1.id, slot: 'tab:' + tA.id }); await wait(600);
    chk('"Gắn lại" docks + shows it in the main window', !ctx.popped[kA] && cv().includes(vA));
    recS.win.close(); await wait(500);

    // ---- Cài đặt chia mục
    await ui("panel='settings'; setTab='prof'; editId=null; render()"); await wait(500);
    const nav = await ui("[...document.querySelectorAll('.setnav button')].map(b => b.firstChild.textContent).join(',')");
    chk('settings sections', nav === 'Hồ sơ,Git,Két sắt,Thông báo,Hiệu năng,Giao diện,Phím tắt,Cập nhật', nav);
    chk('no web view while in settings', !shownView());
    await shot('08_settings_profiles');
    await ui(`profileForm(prof(${JSON.stringify(p2.id)}))`); await wait(700);
    chk('profile editor: per-service sections incl. Teams toggle + start pages + Git pair', await ui("['f_name','f_slack','f_discord','f_gmail','f_start','f_trello','f_teams','f_teamsUrl'].every(id => !!document.getElementById(id))"));
    await ui("document.getElementById('f_teams').click(); document.getElementById('f_start').value = '127.0.0.1:39178/wiki'; document.getElementById('f_save').click()"); await wait(900);
    const P2 = ctx.store.cfg.profiles.find((x) => x.id === p2.id);
    chk('editor saves Teams on + start page (normalised) and keeps notify settings', P2.teams === true && P2.startPages[0] === L + '/wiki' && P2.notifyApps.slack === false && ctx.store.cfg.browser[p2.id].tabs.some((t) => t.kind === 'start' && t.url === L + '/wiki'), JSON.stringify([P2.teams, P2.startPages, P2.notifyApps]));
    await ui("panel='settings'; setTab='notif'; render()"); await wait(500);
    await shot('09_settings_notify');
    await ui(`document.querySelector('[data-n="${p1.id}"][data-k="trello"]').click()`); await wait(700);
    chk('Thông báo: per profile × service toggle saved', ctx.store.cfg.profiles.find((x) => x.id === p1.id).notifyApps.trello === true && !!ctx.views[p1.id].trello);
    await ui("panel='settings'; setTab='perf'; render()"); await wait(300);
    chk('Hiệu năng has sleep minutes', await ui("!!document.getElementById('s_sleep')"));
    await ui("panel='settings'; setTab='keys'; render()"); await wait(300);
    chk('Phím tắt lists Ctrl+K / Ctrl+1…9', await ui("/K/.test(document.getElementById('setBody').textContent) && /1…9/.test(document.getElementById('setBody').textContent)"));
    await ui("panel='settings'; setTab='upd'; render()"); await wait(400);
    chk('Cập nhật section keeps the updater card', await ui("!!document.getElementById('updCard') && !!document.getElementById('u_check')"));

    // ---- sáng / tối
    await ui("panel='settings'; setTab='look'; render()"); await wait(300);
    await ui("document.querySelector('#th_seg [data-v=dark]').click()"); await wait(600);
    chk('theme Tối: stored + nativeTheme dark + data-theme', ctx.store.cfg.settings.theme === 'dark' && nativeTheme.shouldUseDarkColors && (await ui('document.documentElement.dataset.theme')) === 'dark');
    await shot('10_settings_dark');
    await ui('go("inbox")'); await wait(600); await shot('11_inbox_dark');
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('browser')`); await wait(900); await shot('12_browser_dark');
    await ui('openPal()'); await wait(500); await ui("document.getElementById('palIn').value = 'git'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(300);
    await shot('13_palette_dark'); await ui('closeAll()'); await wait(300);
    await call('pop:out', { profileId: p1.id, slot: 'tab:' + tA.id }); await wait(1200);
    await shot('14_popout_dark', ctx.popped[kA].win); ctx.popped[kA].win.close(); await wait(400);
    await ui("selectTab('git')"); await wait(700); await shot('15_git_dark');
    await ui("go('projects')"); await wait(400); await shot('16_projects_dark');
    await ui("document.getElementById('themeBtn').click()"); await wait(600);
    chk('◐ button toggles back to light', ctx.store.cfg.settings.theme === 'light' && !nativeTheme.shouldUseDarkColors);
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('slack')`); await wait(1500); await shot('17_slack_light');
    // xoá hồ sơ dọn tab trình duyệt + vị trí cửa sổ
    await call('prof:delete', { id: p3.id });
    chk('deleting a profile removes its browser tabs + pop-out positions', !ctx.store.cfg.browser[p3.id] && !Object.keys(ctx.store.cfg.popouts).some((k) => k.startsWith(p3.id)));
  } catch (e) {
    chk('selftest crashed', false, e.stack || e.message);
  }
  srv.close();
  fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(shots, null, 2));
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 2));
  console.log('SELFTEST30', res.filter((r) => r.ok).length, '/', res.length);
  app.exit(0);
};
