'use strict';
// UI layout checks + screenshots (3.0 layout: service rail, title bar with account switcher). METATOOLS_UI_SELFTEST=<outdir>,
// METATOOLS_UI_THEME=light|dark. Saves <scene>.ui.png (app UI) and, when a web view is shown, <scene>.view.png + bounds in
// shots.json, so test/compose_shots.py can paste the view into the window picture (capturePage only sees one webContents).
const fs = require('fs');
const path = require('path');
const { app, nativeTheme } = require('electron');

module.exports = async function selftestUi(ctx) {
  const out = process.env.METATOOLS_UI_SELFTEST;
  fs.mkdirSync(out, { recursive: true });
  nativeTheme.themeSource = process.env.METATOOLS_UI_THEME === 'dark' ? 'dark' : 'light';
  const res = []; const shots = {};
  const chk = (n, c, x = '') => { res.push({ n, ok: !!c, x: String(x).slice(0, 300) }); console.log(c ? 'PASS' : 'FAIL', '[ui]', n, x); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ui = (js) => ctx.win.webContents.executeJavaScript(js, true);
  const shot = async (name) => {
    try {
      fs.writeFileSync(path.join(out, name + '.ui.png'), (await ctx.win.webContents.capturePage()).toPNG());
      const v = ctx.win.contentView.children.find((c) => c.webContents && c.webContents !== ctx.win.webContents);
      if (v) { fs.writeFileSync(path.join(out, name + '.view.png'), (await v.webContents.capturePage()).toPNG()); shots[name] = v.getBounds(); } else shots[name] = null;
    } catch (e) { console.log('shot failed', name, e.message); }
  };
  const key = (keyCode, modifiers = []) => { ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
  try {
    ctx.win.setContentSize(1320, 820); ctx.win.show();
    await new Promise((r) => (ctx.win.webContents.isLoading() ? ctx.win.webContents.once('did-finish-load', r) : r()));
    await wait(600);
    await shot('01_empty');
    const p1 = await ctx.handlers['prof:save']({ name: 'Công ty MetaX', color: '#7c4dff' });
    await ctx.handlers['prof:save']({ name: 'Khách A', color: '#e91e63' });
    await ctx.handlers['prof:save']({ name: 'Studio B', color: '#00897b' });
    await ui(`refresh().then(() => selectProfile(${JSON.stringify(p1.id)}))`);
    await wait(500);
    const lay = JSON.parse(await ui(`JSON.stringify({ railR: document.getElementById('rail').getBoundingClientRect().right, barB: document.getElementById('webbar').getBoundingClientRect().bottom,
      svcs: [...document.querySelectorAll('#rail .svc')].map((b) => b.dataset.s + (b.classList.contains('on') ? '*' : '')),
      stacked: (() => { const r = [...document.querySelectorAll('#rail .svc')].map((b) => b.getBoundingClientRect()); return r.every((x, i) => !i || x.top > r[i - 1].top); })() })`));
    chk('service rail stacked vertically, Slack selected', lay.stacked && lay.svcs.join(',') === 'inbox,slack*,discord,browser,trello,git,projects,settings', JSON.stringify(lay));
    const v = ctx.views[p1.id] && ctx.views[p1.id].slack;
    chk('web view starts right after the rail and below the service bar', v && v.getBounds().x === Math.round(lay.railR) && v.getBounds().y === Math.round(lay.barB), JSON.stringify(v && v.getBounds()) + ' ' + JSON.stringify(lay));
    let txt = '';   // wait until Slack's sign-in page has drawn (network)
    for (let i = 0; i < 40 && v && txt.length < 40; i++) { await wait(500); txt = await v.webContents.executeJavaScript('document.body ? document.body.innerText : ""').catch(() => ''); }
    await wait(1500);
    await shot('02_slack');
    await ui("selectTab('git')"); await wait(800);
    chk('Git: no web view attached', !ctx.win.contentView.children.some((c) => c.webContents && c.webContents !== ctx.win.webContents));
    await shot('03_git');
    // account switcher: keyboard ↓ + Enter picks the next profile; page swapped for its snapshot meanwhile (not resized)
    await ui("selectTab('slack')"); await wait(600);
    const b0 = JSON.stringify(v.getBounds());
    await ui('openAcct()'); await wait(700);
    const fl = JSON.parse(await ui("JSON.stringify({ open: !document.getElementById('acctPop').classList.contains('hidden'), rows: document.querySelectorAll('#acctPop .prow[data-p]').length, names: [...document.querySelectorAll('#acctPop .prow[data-p] .n')].map((n) => n.textContent), foc: document.activeElement.dataset.p })"));
    chk('account popover: one row per profile, focus on the current one', fl.open && fl.rows === 3 && fl.names[0] === 'Công ty MetaX' && fl.foc === p1.id, JSON.stringify(fl));
    chk('web view detached (snapshot shown) while the popover is open, size unchanged', !ctx.win.contentView.children.includes(v) && JSON.stringify(v.getBounds()) === b0);
    await shot('03b_account_popover');
    const p2id = ctx.store.cfg.profiles[1].id;
    key('Down'); await wait(200); key('Return'); ctx.win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' }); await wait(700);
    chk('↓ + Enter picks the next profile', (await ui('cur.profileId')) === p2id);
    chk('popover closes after picking + web view back in place', (await ui("document.getElementById('acctPop').classList.contains('hidden')")) && ctx.views[p2id].slack && JSON.stringify(ctx.views[p2id].slack.getBounds()) === b0, String(ctx.views[p2id].slack && JSON.stringify(ctx.views[p2id].slack.getBounds())));
    ctx.win.webContents.focus(); await ui('document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1');
    key('3', ['control']); await wait(400);
    chk('Ctrl+3 jumps to the 3rd profile', (await ui('cur.profileId')) === ctx.store.cfg.profiles[2].id);
    key('4', ['control', 'shift']); await wait(500);
    chk('Ctrl+Shift+4 jumps to the 4th service (Trình duyệt)', (await ui('cur.tab')) === 'browser' && (await ui('panel')) === 'web');
    await ui(`selectProfile(${JSON.stringify(p2id)}); selectTab('slack')`); await wait(300);
    // 2.4.2: profile logo — a picture made in the page goes through readLogo (crop/resize) and prof:save
    const logoLen = await ui(`(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d');
      g.fillStyle = '#ff8a00'; g.fillRect(0, 0, 300, 200); g.fillStyle = '#1e88e5'; g.beginPath(); g.arc(150, 100, 70, 0, 7); g.fill();
      const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const logo = await readLogo(new File([blob], 'l.png', { type: 'image/png' }));
      const p = prof(cur.profileId); await mt.call('prof:save', { ...p, logo }); await refresh(); return logo.length; })()`);
    await wait(400);
    const lg = JSON.parse(await ui(`JSON.stringify({ acct: !!document.querySelector('#acctAva img.logo'), pill: !!document.querySelector('#quick button.on img.logo'),
      size: (() => { const i = document.querySelector('#acctAva img.logo'); return i ? i.naturalWidth + 'x' + i.naturalHeight : ''; })() })`));
    chk('profile logo shown in the account switcher and the profile pills', lg.acct && lg.pill && lg.size === '128x128', JSON.stringify(lg) + ' len=' + logoLen);
    let rejected = false;
    try { await ctx.handlers['prof:save']({ ...ctx.store.cfg.profiles[1], logo: 'data:text/html;base64,PHNjcmlwdD4=' }); } catch { rejected = true; }
    chk('non-image logo is refused', rejected);
    await shot('04b_logo');
    await ui("panel = 'settings'; setTab = 'prof'; render()"); await wait(500);
    chk('no web view in settings', !ctx.win.contentView.children.some((c) => c.webContents && c.webContents !== ctx.win.webContents));
    await shot('04_settings');
    // 2.6.0: quản lý dự án
    const today = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
    await ctx.handlers['proj:save']({ name: 'Ride a Pet 1.2', status: 'doing', due: iso(new Date(today.getTime() + 2 * 864e5)), owner: 'Thomas', progress: 60, profileIds: [ctx.store.cfg.profiles[0].id, ctx.store.cfg.profiles[1].id], tasks: [{ text: 'Build APK', done: true }, { text: 'Test máy thật' }] });
    await ctx.handlers['proj:save']({ name: 'Hospital Pet', status: 'waiting', due: iso(new Date(today.getTime() - 3 * 864e5)), progress: 30, profileIds: [ctx.store.cfg.profiles[2].id] });
    await ctx.handlers['proj:save']({ name: 'GTA mobile one-pager', status: 'done', progress: 100 });
    let pbad = false; try { await ctx.handlers['proj:save']({ name: ' ' }); } catch { pbad = true; }
    chk('project without a name is refused', pbad);
    await ui("refresh().then(() => go('projects'))"); await wait(600);
    const pj = JSON.parse(await ui("JSON.stringify({ cards: document.querySelectorAll('#pProj .pj').length, late: (document.querySelector('#rail .svc[data-s=projects] .rcnt')||{}).textContent, hasLateChip: !!document.querySelector('#pProj .pchip.late') })"));
    chk('projects panel: open projects shown, overdue / due-soon counted on the rail', pj.cards === 2 && pj.late === '2' && pj.hasLateChip, JSON.stringify(pj));
    await shot('05_projects');
    await ui("document.querySelector('#pProj .pj').click()"); await wait(500);
    chk('project form shows quick links for linked profiles', await ui("document.querySelectorAll('#modalBox [data-go]').length === 4 * document.querySelectorAll('.j_prof:checked').length && document.querySelectorAll('#modalBox [data-go]').length > 0"));
    await shot('06_project_form');
    await ui('closeModal()'); await wait(200);
    await ui('profileForm(prof(cur.profileId))'); await wait(600);
    await shot('05_edit_profile');
    const font = await ui('getComputedStyle(document.body).fontFamily');
    chk('system font stack (SF / Segoe UI Variable)', /SF Pro/.test(font) && /Segoe UI Variable/.test(font), font);
    chk('theme follows nativeTheme', (await ui("matchMedia('(prefers-color-scheme: dark)').matches")) === (process.env.METATOOLS_UI_THEME === 'dark'));
  } catch (e) {
    chk('ui selftest crashed', false, e.stack || e.message);
  }
  fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(shots, null, 2));
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 2));
  console.log('UI SELFTEST', res.filter((r) => r.ok).length, '/', res.length);
  app.exit(0);
};
