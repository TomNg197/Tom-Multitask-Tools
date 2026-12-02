'use strict';
// 3.0.1 (unslop): zoom 200% không đè khung, xoá Hộp thư theo bộ lọc + Hoàn tác, giữ focus khi số tin đổi, Ctrl+Tab đổi tab trình duyệt,
// hộp thoại giữ focus bên trong, lỗi form hiện trong form, tên cho trình đọc màn hình, Hộp thư nhớ qua lần mở sau, độ tương phản.
// Chạy: METATOOLS_USERDATA=<tmp> METATOOLS_GIT_TEST=1 METATOOLS_NO_TRAY=1 METATOOLS_GMAIL_POLL_MS=3600000 METATOOLS_33_SELFTEST=<dir> elx.sh <app>
const fs = require('fs');
const path = require('path');
const http = require('http');
const { app } = require('electron');

module.exports = async function selftest33(ctx) {
  const out = process.env.METATOOLS_33_SELFTEST;
  fs.mkdirSync(out, { recursive: true });
  const res = [];
  const chk = (n, c, x = '') => { res.push({ n, ok: !!c, x: String(x).slice(0, 300) }); console.log(c ? 'PASS' : 'FAIL', '[33]', n, x); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const call = async (ch, arg) => ctx.handlers[ch](arg || {});
  const ui = ctx.ui;
  const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch (_) { /* not yet */ } await wait(150); } return false; };
  const wc = () => ctx.win.webContents;
  const cv = () => ctx.win.contentView.children;
  const shownView = () => cv().find((c) => c.webContents && c.webContents !== wc());
  const key = (w, keyCode, modifiers = []) => { w.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); w.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
  const active = () => ui("document.activeElement ? (document.activeElement.id || document.activeElement.dataset.ev || document.activeElement.dataset.s || document.activeElement.tagName) : ''");
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(`<!doctype html><meta charset="utf-8"><title>Trang ${q.url.slice(1)}</title><body>trang ${q.url}</body>`); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const L = 'http://127.0.0.1:' + srv.address().port;
  try {
    ctx.win.setContentSize(1280, 800); ctx.win.show();
    await new Promise((r) => (wc().isLoading() ? wc().once('did-finish-load', r) : r()));
    await wait(800);
    await call('app:setTheme', { theme: 'light' });
    const p1 = await call('prof:save', { name: 'Tom · MetaX', color: '#ff6b6b', notifyApps: { slack: false } });
    const p2 = await call('prof:save', { name: 'Mrs Bi', color: '#f783ac', notifyApps: { slack: false } });
    await ui(`refresh().then(() => selectProfile(${JSON.stringify(p1.id)}))`); await wait(600);

    // ---- 1. zoom 200%: trang web nằm bên phải cột dịch vụ và dưới các thanh đã phóng to
    await ui("selectTab('slack')"); await until(() => !!shownView());
    chk('zoom 100%: Slack view at (76, 84)', await until(() => { const b = shownView().getBounds(); return b.x === 76 && b.y === 84; }), JSON.stringify(shownView() && shownView().getBounds()));
    wc().setZoomFactor(2);
    chk('zoom 200%: view moves to (152, 168)', await until(() => { const b = shownView().getBounds(); return b.x === 152 && b.y === 168; }), JSON.stringify(shownView().getBounds()));
    const m = JSON.parse(await ui("JSON.stringify({ rail: document.getElementById('rail').getBoundingClientRect().right, bar: document.getElementById('webbar').getBoundingClientRect().bottom, pop: document.getElementById('popBtn').getBoundingClientRect().bottom })"));
    const vb = shownView().getBounds();
    chk('zoom 200%: rail, service bar and "Tách cửa sổ" stay visible (not under the page)', m.rail * 2 <= vb.x + 1 && m.bar * 2 <= vb.y + 1 && m.pop * 2 <= vb.y + 1, JSON.stringify({ m, vb }));
    await ui("selectTab('browser')");
    chk('zoom 200%: browser view below the scaled tab strip (y = 2 × 120)', await until(() => shownView() && shownView().getBounds().y === 240 && shownView().getBounds().x === 152), JSON.stringify(shownView() && shownView().getBounds()));
    // cửa sổ tách ra: thanh trên 40 px → 80 px khi zoom 200%
    const pv = shownView();
    await ui('popOutCurrent()'); await until(() => Object.keys(ctx.popped).length === 1);
    const rec = Object.values(ctx.popped)[0];
    await new Promise((r) => (rec.win.webContents.isLoading() ? rec.win.webContents.once('did-finish-load', r) : r()));
    rec.win.webContents.setZoomFactor(2);
    chk('pop-out header zoomed: page starts at y = 80', await until(() => pv.getBounds().y === 80), JSON.stringify(pv.getBounds()));
    rec.win.webContents.setZoomFactor(1);
    chk('pop-out header back to 100%: y = 40', await until(() => pv.getBounds().y === 40), JSON.stringify(pv.getBounds()));
    await call('pop:dock', { profileId: rec.pid, slot: rec.slot }); await wait(500);
    wc().setZoomFactor(1);
    chk('zoom back to 100%: browser view at (76, 120)', await until(() => shownView() && shownView().getBounds().x === 76 && shownView().getBounds().y === 120), JSON.stringify(shownView() && shownView().getBounds()));

    // ---- 2. tab trình duyệt bằng bàn phím: Ctrl+Tab / Ctrl+Shift+Tab (trong khung app và trong trang), ← → + Enter
    await call('br:new', { profileId: p1.id, url: L + '/a' }); await call('br:new', { profileId: p1.id, url: L + '/b' }); await wait(500);
    const tabs = () => ctx.store.cfg.browser[p1.id].tabs.map((t) => t.id); const act = () => ctx.store.cfg.browser[p1.id].active;
    await wait(300);
    const T = tabs(); const i0 = T.indexOf(act()); const nx = (d) => T[(i0 + d + 2 * T.length) % T.length];
    chk('4 browser tabs (Drive, Gmail, a, b), the new one active', T.length >= 4 && i0 >= 0 && ctx.store.cfg.browser[p1.id].tabs[i0].url === L + '/b', T.join(',') + ' active ' + act());
    await ui("document.getElementById('openPal').focus()"); wc().focus();
    key(wc(), 'Tab', ['control']);
    chk('Ctrl+Tab in the app frame → next tab', await until(() => act() === nx(1)), act());
    key(wc(), 'Tab', ['control', 'shift']);
    chk('Ctrl+Shift+Tab in the app frame → previous tab', await until(() => act() === nx(0)), act());
    await until(() => shownView() && ctx.views[p1.id]['tab:' + nx(0)] === shownView());
    const inPage = shownView().webContents; inPage.focus(); await wait(200);
    key(inPage, 'Tab', ['control', 'shift']);
    chk('Ctrl+Shift+Tab inside the web page → previous tab', await until(() => act() === nx(-1)), act());
    await until(() => ui(`document.querySelector('#btabs .btab.on').dataset.id === ${JSON.stringify(nx(-1))}`)); await wait(300);
    const ti = await ui("[...document.querySelectorAll('#btabs .btab')].map(t => t.tabIndex).join(',')");
    chk('tab strip: roving tabindex (only the active tab is a Tab stop)', ti.split(',').filter((x) => x === '0').length === 1, ti);
    await ui("document.querySelector('#btabs .btab.on').focus()"); wc().focus(); await wait(100);
    key(wc(), 'Left'); await wait(250);
    const foc = await ui("document.activeElement.dataset.id || ''");
    chk('← moves focus to the previous tab', foc === nx(-2), `${foc}; tabs ${T.join(',')}`);
    key(wc(), 'Return'); wc().sendInputEvent({ type: 'char', keyCode: '\r' });
    chk('Enter opens the focused tab', await until(() => act() === nx(-2)), act());

    // ---- 3. Xoá danh sách: theo bộ lọc + Hoàn tác
    ctx.pushEvent(p1.id, 'slack', '#dev · Long', 'tin 1'); ctx.pushEvent(p1.id, 'slack', '@Tom', 'tin 2'); ctx.pushEvent(p2.id, 'trello', 'Thẻ LOD', 'tin 3');
    await ui("closeAll(); inboxFilter = 'slack'; go('inbox')"); await until(() => ui("document.querySelectorAll('#pInbox .item').length === 2"));
    chk('"Xoá danh sách" is in the "…" menu, not next to "Đánh dấu đã đọc"', await ui("document.getElementById('fd_menu').classList.contains('hidden') && !!document.querySelector('#fd_menu #fd_clear') && document.getElementById('fd_more').getAttribute('aria-haspopup') === 'menu'"));
    await ui("document.getElementById('fd_more').click()");
    chk('menu opens with focus on its item', await ui("!document.getElementById('fd_menu').classList.contains('hidden') && document.activeElement.id === 'fd_clear' && /đang lọc/.test(document.activeElement.textContent)"));
    await ui("document.getElementById('fd_clear').click()");
    chk('clear respects the filter (Slack gone, Trello kept)', await until(() => ctx.events.length === 1 && ctx.events[0].k === 'trello'), JSON.stringify(ctx.events.map((e) => e.k)));
    chk('toast says how many + offers "Hoàn tác"', await until(() => ui("!document.getElementById('toast').classList.contains('hidden') && /Đã xoá 2 tin/.test(document.getElementById('toast').textContent) && !!document.getElementById('toastAct')")));
    await ui("document.getElementById('toastAct').click()");
    chk('"Hoàn tác" restores the cleared items in order', await until(() => ctx.events.length === 3 && ctx.events.map((e) => e.t).join('|') === 'Thẻ LOD|@Tom|#dev · Long'), ctx.events.map((e) => e.t).join('|'));
    chk('inbox shows them again', await until(() => ui("document.querySelectorAll('#pInbox .item').length === 2")));

    // ---- 4. số tin đổi không làm mất focus / vị trí cuộn
    for (let i = 0; i < 24; i++) ctx.pushEvent(i % 2 ? p1.id : p2.id, i % 2 ? 'slack' : 'discord', 'Tin số ' + i, 'nội dung ' + i);
    await ui("inboxFilter = 'all'; renderInbox(true)"); await wait(600);
    await ui("(() => { const p = document.getElementById('pInbox'); p.scrollTop = 300; const it = [...document.querySelectorAll('#pInbox .item')][9]; it.focus({ preventScroll: true }); })()");
    const ev0 = await active(); const top0 = await ui("document.getElementById('pInbox').scrollTop");
    ctx.pushEvent(p2.id, 'slack', 'Tin mới tới giữa chừng', 'x'); await wait(800);
    chk('new event (list rebuilt): focused row keeps focus', (await active()) === ev0, `${ev0} → ${await active()}`);
    chk('new event: scroll position kept', Math.abs((await ui("document.getElementById('pInbox').scrollTop")) - top0) <= 1);
    const other = ctx.events.find((e) => !e.read && String(e.id) !== ev0);
    await call('feed:read', { id: other.id }); await wait(700);
    chk('read-state / badge update: focus kept', (await active()) === ev0, await active());
    await ui("document.querySelector('#rail .svc[data-s=slack]').focus()");
    ctx.pushEvent(p1.id, 'slack', 'Thêm một tin', 'y'); await wait(700);
    chk('rail badge update: focused rail button keeps focus', (await active()) === 'slack', await active());

    // ---- 5. hộp thoại: focus vào trong, Tab không lọt ra ngoài, Esc đóng + trả focus
    await ui("closeAll(); go('projects')"); await wait(400);
    await ui("document.getElementById('pj_new').focus(); document.getElementById('pj_new').click()"); await wait(300);
    chk('modal is a dialog (role + aria-modal + title)', await ui("(() => { const b = document.getElementById('modalBox'); return b.getAttribute('role') === 'dialog' && b.getAttribute('aria-modal') === 'true' && !!document.getElementById(b.getAttribute('aria-labelledby')); })()"));
    chk('focus moves into the dialog (first field)', (await active()) === 'j_name', await active());
    wc().focus(); let inside = true;
    for (let i = 0; i < 40; i++) { key(wc(), 'Tab'); await wait(40); if (!(await ui("document.getElementById('modalBox').contains(document.activeElement)"))) { inside = false; break; } }
    chk('Tab ×40 never leaves the dialog', inside);
    await ui("document.getElementById('j_name').focus()"); key(wc(), 'Tab', ['shift']); await wait(80);
    chk('Shift+Tab on the first field wraps to the last control', await ui("document.activeElement.id === 'j_save'"), await active());
    // lỗi form hiện ngay trong form
    await ui("document.getElementById('j_save').click()");
    chk('form error shown inline (role=alert) and the dialog stays open', await until(() => ui("/Đặt tên cho dự án/.test(document.getElementById('m_err').textContent) && document.getElementById('m_err').getAttribute('role') === 'alert' && !document.getElementById('modal').classList.contains('hidden')")));
    key(wc(), 'Escape'); await wait(300);
    chk('Esc closes and focus returns to "+ Dự án"', await ui("document.getElementById('modal').classList.contains('hidden')") && (await active()) === 'pj_new', await active());
    await ui('openPal()'); await wait(200);
    for (let i = 0; i < 6; i++) { key(wc(), 'Tab'); await wait(40); }
    chk('palette keeps focus inside while open', await ui("document.getElementById('palette').contains(document.activeElement)"));
    key(wc(), 'Escape'); await wait(200);
    chk('palette Esc returns focus to "+ Dự án"', (await active()) === 'pj_new', await active());

    // ---- 6. tên cho trình đọc màn hình
    await ui("closeAll(); panel = 'settings'; setTab = 'notif'; editId = null; render()"); await wait(400);
    const sws = JSON.parse(await ui("JSON.stringify([...document.querySelectorAll('#setBody .sw')].map(b => b.getAttribute('aria-label') || ''))"));
    chk('every notification switch has a name "Báo tin <dịch vụ> · <hồ sơ>"', sws.length >= 10 && sws.every((x) => /^Báo tin/.test(x)) && sws.includes('Báo tin Slack · Tom · MetaX'), sws.slice(0, 4).join(' | '));
    const unlabeled = async () => JSON.parse(await ui("JSON.stringify([...document.querySelectorAll('#modalBox input:not([type=hidden]):not([type=file]), #modalBox select, #modalBox textarea, #setBody input:not([type=file]), #setBody select, #setBody textarea')].filter(i => !i.closest('.hidden') && !(i.labels && i.labels.length) && !i.getAttribute('aria-label')).map(i => i.id || i.className))"));
    const bad = [];
    await ui('accountForm(null)'); bad.push(...await unlabeled()); await ui('closeModal()');
    await ui("call('git:state').then(g => { GS = g; pairForm(null); })"); await wait(300); bad.push(...await unlabeled()); await ui('closeModal()');
    await ui('projectForm(null)'); bad.push(...await unlabeled()); await ui('closeModal()');
    await ui(`closeAll(); panel = 'settings'; setTab = 'prof'; editId = ${JSON.stringify(p1.id)}; render()`); await wait(500); bad.push(...await unlabeled());
    chk('no unlabeled inputs in Git account / Git project / project forms + profile editor', bad.length === 0, bad.join(','));
    const sw = JSON.parse(await ui("JSON.stringify([...document.querySelectorAll('#f_color [data-c]')].map(b => [b.tagName, b.getAttribute('aria-label')]))"));
    chk('colour swatches are buttons with names', sw.length === 10 && sw.every(([t, l]) => t === 'BUTTON' && /^Màu /.test(l)), JSON.stringify(sw[0]));
    await ui("document.querySelector('#f_color [data-c]:not(.on)').focus()"); key(wc(), 'space'); await wait(150);
    chk('swatch selectable by keyboard (Space)', await ui("document.activeElement.classList.contains('on') && document.activeElement.getAttribute('aria-pressed') === 'true'"));
    const railLines = await ui("['inbox','git','projects','settings'].every(k => { const i = document.querySelector('#rail .svc[data-s=' + k + '] .ico'); return i && i.classList.contains('line') && getComputedStyle(i).backgroundImage === 'none' && getComputedStyle(i).backgroundColor === 'rgba(0, 0, 0, 0)'; })");
    chk('rail glyphs for Hộp thư / Git / Dự án / Cài đặt are line icons without tinted squares', railLines);

    // ---- 7. Hộp thư nhớ qua lần mở sau (file riêng, mã hoá; không có chữ của tin)
    ctx.saveInboxNow();
    const f = path.join(app.getPath('userData'), 'inbox.json'); const raw = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    chk('inbox saved to userData/inbox.json (sealed, no plain text)', raw && /"enc":"(os|test)"/.test(raw) && !raw.includes('Tin mới tới giữa chừng') && !JSON.stringify(ctx.store.cfg).includes('Tin mới tới giữa chừng'), raw.slice(0, 80));

    // ---- 8. độ tương phản (đo trong giao diện)
    const contrast = async () => (await ui(`(() => {
      const lum = (c) => { const m = c.match(/\\d+(\\.\\d+)?/g).map(Number); const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(2); };
      const probe = (css) => { const d = document.createElement('div'); d.style.cssText = css; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
      const v = (n) => probe('color:var(' + n + ')');
      const b = document.createElement('button'); b.className = 'pri'; document.body.appendChild(b); const pri = getComputedStyle(b).color; b.remove();
      return { pri_on_orange: cr(pri, 'rgb(255,163,108)'), pri_on_pink: cr(pri, 'rgb(255,77,125)'), ok: cr(v('--ok'), v('--panel')), warn: cr(v('--warn'), v('--panel')), bad: cr(v('--bad'), v('--panel')),
        ok_rail: cr(v('--ok'), v('--rail')), warn_rail: cr(v('--warn'), v('--rail')), bad_rail: cr(v('--bad'), v('--rail')), focus_on_bg: cr(v('--accent'), v('--bg')), badge: cr('rgb(255,255,255)', v('--badge')), mute: cr(v('--mute'), v('--panel')) };
    })()`));
    const cl = await contrast();
    chk('light: button label on gradient ≥ 4.5 at both ends; status ≥ 4.5 on panel + rail; focus ring ≥ 3', cl.pri_on_orange >= 4.5 && cl.pri_on_pink >= 4.5 && Math.min(cl.ok, cl.warn, cl.bad, cl.ok_rail, cl.warn_rail, cl.bad_rail) >= 4.5 && cl.focus_on_bg >= 3 && cl.badge >= 4.5, JSON.stringify(cl));
    await call('app:setTheme', { theme: 'dark' }); await ui('refresh()'); await wait(300);
    const cd = await contrast();
    chk('dark: button label on gradient ≥ 4.5; status ≥ 4.5; badge ≥ 4.5', cd.pri_on_orange >= 4.5 && cd.pri_on_pink >= 4.5 && Math.min(cd.ok, cd.warn, cd.bad) >= 4.5 && cd.badge >= 4.5, JSON.stringify(cd));
    fs.writeFileSync(path.join(out, 'contrast.json'), JSON.stringify({ light: cl, dark: cd }, null, 1));
    await call('app:setTheme', { theme: 'light' });
  } catch (e) {
    chk('selftest crashed', false, e.stack || e.message);
  }
  srv.close();
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 2));
  console.log('SELFTEST33', res.filter((r) => r.ok).length, '/', res.length);
  app.exit(0);
};
