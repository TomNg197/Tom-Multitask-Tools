'use strict';
// 3.0 bước 3 — Git một nút (nick kéo chung + nick đẩy của hồ sơ, ngăn Đẩy, Lịch sử, Ctrl+K) + Dự án kanban (kéo thẻ, ngăn chi tiết).
// Chỉ dùng repo giả trên máy (git init --bare), không đụng GitHub. Nick / email là giá trị giả.
// Chạy: METATOOLS_USERDATA=<tmp> METATOOLS_GIT_TEST=1 METATOOLS_NO_TRAY=1 METATOOLS_31_SELFTEST=<dir> elx.sh <app>
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { app } = require('electron');
const Store = require('../lib/store');

module.exports = async function selftest31(ctx) {
  const out = process.env.METATOOLS_31_SELFTEST; fs.mkdirSync(out, { recursive: true });
  const shotDir = process.env.METATOOLS_SHOTS || out; fs.mkdirSync(shotDir, { recursive: true });
  const res = [];
  const chk = (n, c, x = '') => { res.push({ n, ok: !!c, x: String(x).slice(0, 300) }); console.log(c ? 'PASS' : 'FAIL', '[31]', n, x); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const call = async (ch, arg) => ctx.handlers[ch](arg || {});
  const ui = ctx.ui;
  const until = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 200) { try { if (await fn()) return true; } catch (_) { /* not yet */ } await wait(200); } return false; };
  const gitIdle = () => until(async () => (await call('git:log', {})).done, 30000);
  const shot = async (name) => {
    for (let i = 0; i < 4; i++) { try { const img = await ctx.win.webContents.capturePage(); fs.writeFileSync(path.join(shotDir, name + '.png'), img.toPNG()); return; } catch (e) { await wait(600); } }
  };
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'mt31-'));
  const sh = (c, cwd = D, env = {}) => execSync(c, { cwd, env: { ...process.env, ...env }, stdio: 'pipe' }).toString().trim();
  const owner = { GIT_AUTHOR_NAME: 'owner-dev', GIT_AUTHOR_EMAIL: 'owner@example.test', GIT_COMMITTER_NAME: 'owner-dev', GIT_COMMITTER_EMAIL: 'owner@example.test' };
  const disk = () => JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8'));
  try {
    ctx.win.setContentSize(1320, 820); ctx.win.show();
    await new Promise((r) => (ctx.win.webContents.isLoading() ? ctx.win.webContents.once('did-finish-load', r) : r()));
    await wait(800);
    await call('app:setTheme', { theme: 'light' }); await ui('refresh()');

    // ---- chuyển dữ liệu 2.8 → 3.0 (Store mở config cũ)
    const M = fs.mkdtempSync(path.join(os.tmpdir(), 'mt31mig-'));
    fs.writeFileSync(path.join(M, 'config.json'), JSON.stringify({ version: 2, settings: {}, gitAccounts: [{ id: 'x1' }, { id: 'x2' }, { id: 'x3' }, { id: 'x4' }],
      profiles: [{ id: 'q1', name: 'A', gitPair: { srcAcc: 'x1', dstAcc: 'x2' } }, { id: 'q2', name: 'B', gitPair: { srcAcc: 'x3', dstAcc: 'x4' } }], pairs: [{ id: 'pp', profileId: 'q2', srcAcc: 'x3', dstAcc: 'x4', history: [{ at: 1 }] }] }));
    const ms = new Store(M, null); ms.save(); const mc = JSON.parse(fs.readFileSync(path.join(M, 'config.json'), 'utf8'));
    chk('migration: first profile srcAcc → global pull; each dstAcc → push; other srcAcc kept in legacyPullAccs',
      mc.settings.gitPullAcc === 'x1' && mc.profiles[0].gitPush === 'x2' && mc.profiles[1].gitPush === 'x4' && mc.settings.legacyPullAccs.length === 1 && mc.settings.legacyPullAccs[0].accId === 'x3' && mc.profiles[1].gitPair.srcAcc === 'x3' && mc.pairs[0].history.length === 1, JSON.stringify(mc.settings));
    fs.rmSync(M, { recursive: true, force: true });

    // ---- hồ sơ + nick (giá trị giả)
    const p1 = await call('prof:save', { name: 'Công ty A', color: '#4dabf7', notifyApps: { slack: false } });
    const p2 = await call('prof:save', { name: 'Khách B', color: '#f783ac', notifyApps: { slack: false } });
    const a1 = await call('git:saveAccount', { label: 'Nick của sếp', host: 'test.local', user: 'owner-dev', email: 'owner@example.test', auth: 'pat', token: 'tok-owner' });
    const a2 = await call('git:saveAccount', { label: 'Nick công ty A', host: 'test.local', user: 'company-bot', email: 'bot@company-a.test', auth: 'pat', token: 'tok-a' });
    const a3 = await call('git:saveAccount', { label: 'Nick khách B', host: 'test.local', user: 'client-bot', email: 'bot@client-b.test', auth: 'pat', token: 'tok-b' });
    await call('git:setPull', { accId: a1.id });
    let e1 = ''; try { await call('git:setPush', { profileId: p1.id, accId: a1.id }); } catch (e) { e1 = e.message; }
    chk('push account cannot be the global pull account', /nick kéo chung/.test(e1), e1);
    await call('git:setPush', { profileId: p1.id, accId: a2.id });
    chk('global pull + profile push stored', ctx.store.cfg.settings.gitPullAcc === a1.id && ctx.store.cfg.profiles.find((p) => p.id === p1.id).gitPush === a2.id);
    // form hồ sơ: mục Git = chọn nick đẩy
    await ui(`refresh().then(() => profileForm(prof(${JSON.stringify(p2.id)})))`); await until(() => ui("!!document.getElementById('f_push')"));
    const opts = await ui("[...document.getElementById('f_push').options].map(o => o.value).join(',')");
    chk('profile editor Git section: push account select (pull account not offered)', !opts.includes(a1.id) && opts.includes(a3.id), opts);
    await ui(`document.getElementById('f_push').value = ${JSON.stringify(a3.id)}; document.getElementById('f_save').click()`);
    chk('profile editor saves the push account', await until(() => ctx.store.cfg.profiles.find((p) => p.id === p2.id).gitPush === a3.id), await ui("document.getElementById('toast').textContent"));

    // ---- Cài đặt › Git: nick kéo chung + ghi chú chuyển dữ liệu một lần
    ctx.store.cfg.settings.legacyPullAccs = [{ profileId: p2.id, profileName: 'Khách B', accId: a3.id }]; ctx.store.cfg.settings.legacyPullSeen = false;
    await ui("panel='settings'; setTab='git'; editId=null; render()"); await until(() => ui("!!document.getElementById('sg_pull')"));
    chk('Settings › Git: section listed, pull select = global, nick list', await ui(`[...document.querySelectorAll('.setnav button')].map(b => b.textContent).includes('Git') && document.getElementById('sg_pull').value === ${JSON.stringify(a1.id)} && document.querySelectorAll('#setBody .acc').length === 3`));
    chk('one-time legacy note shown', await ui("!!document.getElementById('sg_legacy') && /Khách B/.test(document.getElementById('sg_legacy').textContent)"));
    await shot('3x_settings_git_light');
    await ui("document.getElementById('sg_seen').click()");
    chk('legacy note dismissed + remembered (data kept)', await until(async () => disk().settings.legacyPullSeen === true && !(await ui("!!document.getElementById('sg_legacy')"))) && disk().settings.legacyPullAccs.length === 1);

    // ---- repo giả
    sh('git init -q --bare game-src.git && git init -q --bare tool-src.git && git init -q --bare -b main company.git && git init -q -b main w1 && git init -q -b main w2');
    sh('mkdir -p Assets/Melee && echo a>Assets/Melee/Assist.cs && echo b>Assets/Melee/HitReact.cs && echo r>README.md && git add . && git commit -qm "wip owner-dev" && echo c>Assets/Old.cs && git add . && git commit -qm two && git push -q ../game-src.git main', path.join(D, 'w1'), owner);
    sh('echo t>tool.txt && git add . && git commit -qm tool && git push -q ../tool-src.git main', path.join(D, 'w2'), owner);
    const g1 = await call('git:savePair', { profileId: p1.id, name: 'Game', srcUrl: path.join(D, 'game-src.git'), srcMode: 'fixed', srcBranch: 'main', dstUrl: path.join(D, 'company.git'), dstMode: 'fixed', dstBranch: 'main' });
    const g2 = await call('git:savePair', { profileId: p1.id, name: 'Tool', srcUrl: path.join(D, 'tool-src.git'), dstUrl: path.join(D, 'company.git'), dstMode: 'fixed', dstBranch: 'tool' });
    chk('git project uses global pull + profile push', g1.srcAcc === a1.id && g1.dstAcc === a2.id);

    // ---- Git view
    await ui(`selectProfile(${JSON.stringify(p1.id)}); selectTab('git')`);
    await until(() => ui("document.querySelectorAll('#pGit .gcard[data-pair]').length === 2"));
    const strip = await ui("document.getElementById('g_strip').textContent.replace(/\\s+/g,' ')");
    chk('Git view: strip "Nick kéo → Nick đẩy của hồ sơ" + Đổi', /Nick kéo:.*owner-dev.*Nick đẩy của hồ sơ Công ty A:.*company-bot/.test(strip) && await ui("!!document.getElementById('g_change')"), strip);
    chk('Git view: cards with src→dst, branch rule, ⇪ Đẩy / Lịch sử / Kéo + "＋ Thêm dự án" + Kéo mới tất cả',
      await ui("(() => { const c = document.querySelector('#pGit .gcard[data-pair]'); return /game-src/.test(c.textContent) && /company/.test(c.textContent) && /Nhánh:/.test(c.textContent) && !!c.querySelector('[data-push].pri') && !!c.querySelector('[data-hist]') && !!c.querySelector('[data-pull]') && !!document.getElementById('g_addPair') && !!document.getElementById('g_pullAll'); })()"));
    await ui("document.getElementById('g_pullAll').click()"); await wait(300); await gitIdle(); await wait(600);
    const pills = await ui("[...document.querySelectorAll('#pGit .gcard[data-pair] .pill')].map(p => p.textContent).join('|')");
    chk('⟳ Kéo mới tất cả → status pill "n commit chưa đẩy" on each card', pills === '2 commit chưa đẩy|1 commit chưa đẩy', pills);
    await shot('3x_git_light');

    // ⇪ Đẩy → ngăn bên phải: danh sách file, ô commit, kiểm dấu vết
    await ui(`document.querySelector('#pGit [data-push="${g1.id}"]').click()`);
    chk('push drawer opens at once (preparing…)', await until(() => ui("!document.getElementById('drawer').classList.contains('hidden') && drawerKind === 'push'"), 3000));
    chk('push drawer: changed file list + prefilled commit message + trace pill ok', await until(() => ui("!!document.getElementById('c_files') && document.querySelectorAll('#c_files .a').length === 4 && /^Cập nhật main \\d{4}-\\d\\d-\\d\\d$/.test(document.getElementById('c_msg').value) && document.getElementById('c_trace').classList.contains('ok')")),
      await ui("(document.getElementById('db')||{}).textContent"));
    chk('push button names the destination', /⇪ Đẩy lên .*company/.test(await ui("document.getElementById('c_push').textContent")));
    await shot('3x_push_drawer_light');
    await ui("{ const m = document.getElementById('c_msg'); m.value = 'merge từ owner-dev'; m.dispatchEvent(new Event('input')); }");
    chk('trace in message → red pill + push disabled', await until(() => ui("document.getElementById('c_trace').classList.contains('bad') && document.getElementById('c_push').disabled"), 4000));
    await ui("{ const m = document.getElementById('c_msg'); m.value = 'Cập nhật đòn đánh cận chiến\\n\\nThêm MeleeAssist'; m.dispatchEvent(new Event('input')); }");
    await until(() => ui("document.getElementById('c_trace').classList.contains('ok') && !document.getElementById('c_push').disabled"), 4000);
    await ui("document.getElementById('c_push').click()");
    chk('push: drawer closes + toast', await until(() => ui("document.getElementById('drawer').classList.contains('hidden') && /Đã đẩy Game/.test(document.getElementById('toast').textContent)")), await ui("document.getElementById('toast').textContent"));
    const lg = sh("git log --all --format='%an|%ae|%B'", path.join(D, 'company.git'));
    chk('pushed as the profile push account, typed message, no source trace', lg.startsWith('company-bot|bot@company-a.test|Cập nhật đòn đánh cận chiến') && !/owner|wip/.test(lg), lg);
    chk('card pill → Đã khớp + history 1', await until(() => ui(`document.querySelector('#pGit .gcard[data-pair="${g1.id}"] .pill').textContent === 'Đã khớp'`)) && (ctx.store.cfg.pairs.find((x) => x.id === g1.id).history || []).length === 1);
    await ui(`document.querySelector('#pGit [data-hist="${g1.id}"]').click()`); await wait(400);
    chk('Lịch sử drawer: past push with message + Copy', await ui("drawerKind === 'hist' && /Thêm MeleeAssist/.test(document.getElementById('db').textContent) && !!document.querySelector('#db [data-hcopy]')"));
    await shot('3x_history_drawer_light');
    await ui('closeDrawer()');

    // Ctrl+K "Đẩy Git · Tool" → mở ngăn Đẩy của dự án đó
    await ui("go('inbox')"); await wait(300);
    await ui('openPal()'); await wait(400);
    await ui("document.getElementById('palIn').value = 'day git tool'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(300);
    const first = await ui("(document.querySelector('#palRes .pr.sel .l')||{}).textContent");
    chk('palette finds "Đẩy Git · Tool"', first === 'Đẩy Git · Tool', first);
    await ui("document.getElementById('palIn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))");
    chk('Ctrl+K item opens the push drawer of that project (Git view)', await until(() => ui(`panel === 'git' && drawerKind === 'push' && drawerId === ${JSON.stringify(g2.id)} && !!document.getElementById('c_files')`)));
    await ui('closeDrawer()'); await gitIdle();

    // lỗi đọc được (tiếng Việt)
    const bad = await call('git:savePair', { profileId: p1.id, name: 'Hỏng', srcUrl: path.join(D, 'tool-src.git'), dstUrl: path.join(D, 'khong-co.git') });
    await ui('renderGit()'); await wait(300);
    await ui(`openPush(${JSON.stringify(bad.id)})`);
    chk('error shown readably in Vietnamese inside the drawer', await until(() => ui("!!document.getElementById('c_err') && /Không tìm thấy repo/.test(document.getElementById('c_err').textContent) && !!document.getElementById('c_retry')")), await ui("(document.getElementById('db')||{}).textContent"));
    await ui('closeDrawer()'); await gitIdle(); await call('git:deletePair', { id: bad.id });
    // Đổi nick (dải trên cùng)
    await ui('renderGit()'); await wait(300); await ui("document.getElementById('g_change').click()"); await wait(300);
    chk('"Đổi" opens the nick drawer (pull + push selects)', await ui("drawerKind === 'nick' && !!document.getElementById('n_pull') && !!document.getElementById('n_push')"));
    await ui('closeDrawer()');

    // ---- tối: ảnh Git + ngăn Đẩy
    sh('echo d>Assets/Melee/Dash.cs && git add . && git commit -qm dash && git push -q ../game-src.git main', path.join(D, 'w1'), owner);
    await call('app:setTheme', { theme: 'dark' }); await ui('refresh()'); await wait(400);
    await ui("selectTab('git')"); await wait(300);
    await ui("document.getElementById('g_pullAll').click()"); await wait(300); await gitIdle(); await wait(500);
    await shot('3x_git_dark');
    await ui(`openPush(${JSON.stringify(g1.id)})`); await until(() => ui("!!document.getElementById('c_files')")); await wait(300);
    await shot('3x_push_drawer_dark');
    await ui('closeDrawer()'); await gitIdle();

    // ---- Dự án kanban
    process.env.METATOOLS_PROJSYNC_MS = '300';
    const bare = path.join(D, 'projects.git'); sh(`git init -q --bare ${bare}`);
    await call('proj:syncCfg', { accId: a1.id, url: bare, branch: 'main' });
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const j1 = await call('proj:save', { name: 'Gangster release', status: 'doing', due: day(2), owner: 'Tom', progress: 70, profileIds: [p1.id, p2.id], tasks: [{ text: 'Đẩy bản 30/11' }, { text: 'Test bản mới' }], link: 'https://example.test/gdd', note: 'Ghi chú cũ' });
    const j2 = await call('proj:save', { name: 'Ride a Pet LOD cây', status: 'todo', due: day(14), owner: 'Long', profileIds: [p2.id] });
    const j3 = await call('proj:save', { name: 'Craft Party tối ưu', status: 'waiting', due: day(-3), owner: 'Tom', progress: 90, profileIds: [p1.id] });
    const j4 = await call('proj:save', { name: 'Just Bi 0.5', status: 'done', due: day(-1), progress: 100, profileIds: [p2.id] });
    const j5 = await call('proj:save', { name: 'Dự án tạm dừng (2.x)', status: 'paused', profileIds: [] });
    await call('app:setTheme', { theme: 'light' }); await ui('refresh()'); await wait(300);
    await ui("closeAll(); go('projects')"); await until(() => ui("document.querySelectorAll('#pProj .kcol').length === 4"));
    const cols = JSON.parse(await ui("JSON.stringify([...document.querySelectorAll('#pProj .kcol')].map(c => c.querySelector('h4').firstChild.textContent + ':' + [...c.querySelectorAll('.kc')].map(k => k.querySelector('b').textContent).join('+')))"));
    chk('kanban: 4 columns; waiting → Chờ duyệt, paused → Chưa làm', cols[0] === 'Chưa làm:Ride a Pet LOD cây+Dự án tạm dừng (2.x)' && cols[1] === 'Đang làm:Gangster release' && cols[2] === 'Chờ duyệt:Craft Party tối ưu' && cols[3] === 'Xong:Just Bi 0.5', JSON.stringify(cols));
    chk('card: overdue + not done → red "trễ" pill; done overdue → not red; avatars + progress bar',
      await ui(`(() => { const late = document.querySelector('#pProj .kc[data-id="${j3.id}"] .pill.bad'); const done = document.querySelector('#pProj .kc[data-id="${j4.id}"] .pill.bad'); const g = document.querySelector('#pProj .kc[data-id="${j1.id}"]'); return !!late && /trễ/.test(late.textContent) && !done && g.querySelectorAll('.pjAvas span').length === 2 && !!g.querySelector('.pbar i') && /Tom/.test(g.textContent); })()`));
    await shot('3x_kanban_light');
    const drag = (id, col) => ui(`(() => { const dt = new DataTransfer(); const c = document.querySelector('#pProj .kc[data-id="${id}"]'); c.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      const k = document.querySelector('#pProj .kcol[data-col="${col}"]'); k.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); k.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); c.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); return true; })()`);
    await drag(j2.id, 'doing');
    chk('drag Chưa làm → Đang làm: status doing, persisted', await until(() => disk().projects.find((x) => x.id === j2.id).status === 'doing') && await ui(`!!document.querySelector('#pProj .kcol[data-col="doing"] .kc[data-id="${j2.id}"]')`));
    await drag(j3.id, 'done');
    chk('drag → Xong: status done + progress 100, persisted, card no longer red', await until(() => { const x = disk().projects.find((y) => y.id === j3.id); return x.status === 'done' && x.progress === 100; }) && await ui(`!document.querySelector('#pProj .kc[data-id="${j3.id}"] .pill.bad')`));
    chk('drag triggers project sync (projects.json on the sync repo has the new status)', await until(() => { try { const j = JSON.parse(sh(`git --git-dir ${bare} show main:projects.json`)); return (j.projects.find((x) => x.id === j3.id) || {}).status === 'done'; } catch (_) { return false; } }, 20000));
    await drag(j5.id, 'todo');
    chk('paused card dropped in its own column keeps its old status', disk().projects.find((x) => x.id === j5.id).status === 'paused');

    // bấm thẻ → ngăn chi tiết
    await ui(`document.querySelector('#pProj .kc[data-id="${j1.id}"]').click()`); await wait(400);
    chk('project drawer: checklist, notes, link, deadline, Mở nhanh (Slack/Trello/Git per linked profile)',
      await ui("drawerKind === 'proj' && document.querySelectorAll('#pd_tasks input[type=checkbox]').length === 2 && document.getElementById('pd_note').value === 'Ghi chú cũ' && !!document.getElementById('pd_link') && !!document.getElementById('pd_due') && document.querySelectorAll('#db [data-go]').length === 6"));
    await ui("document.querySelector('#pd_tasks input[type=checkbox]').click()");
    chk('checklist toggle persists', await until(() => disk().projects.find((x) => x.id === j1.id).tasks[0].done === true) && await ui("document.querySelector('#pd_tasks .titem').classList.contains('done')"));
    await ui("{ const n = document.getElementById('pd_note'); n.value = 'Chờ Long gửi build'; n.dispatchEvent(new Event('input')); n.dispatchEvent(new Event('blur')); }");
    chk('note edit persists', await until(() => disk().projects.find((x) => x.id === j1.id).note === 'Chờ Long gửi build'));
    await ui("document.getElementById('pd_newt').value = 'Viết release note'; document.getElementById('pd_newt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))");
    chk('add checklist item from the drawer', await until(() => (disk().projects.find((x) => x.id === j1.id).tasks || []).length === 3));
    await wait(300); await shot('3x_project_drawer_light');
    await ui("document.querySelector('#pd_status [data-v=waiting]').click()");
    chk('status from the drawer moves the card to Chờ duyệt', await until(() => disk().projects.find((x) => x.id === j1.id).status === 'waiting') && await ui(`!!document.querySelector('#pProj .kcol[data-col="waiting"] .kc[data-id="${j1.id}"]')`));
    await ui(`document.querySelector('#db [data-go="${p1.id}|git"]').click()`); await wait(500);
    chk('Mở nhanh Git → Git view of that profile', await ui(`panel === 'git' && cur.profileId === ${JSON.stringify(p1.id)} && document.getElementById('drawer').classList.contains('hidden')`));
    // Ctrl+K "Dự án · …" mở ngăn chi tiết
    await ui('openPal()'); await wait(300);
    await ui("document.getElementById('palIn').value = 'du an ride'; document.getElementById('palIn').dispatchEvent(new Event('input'))"); await wait(200);
    await ui("document.getElementById('palIn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))"); await wait(500);
    chk('Ctrl+K "Dự án · …" opens its drawer on the kanban', await ui(`panel === 'projects' && drawerKind === 'proj' && drawerId === ${JSON.stringify(j2.id)}`));
    await ui('closeDrawer()');
    // tối
    await call('app:setTheme', { theme: 'dark' }); await ui('refresh()'); await wait(500);
    await shot('3x_kanban_dark');
    await ui(`openProjDrawer(${JSON.stringify(j1.id)})`); await wait(400); await shot('3x_project_drawer_dark'); await ui('closeDrawer()');
    await call('app:setTheme', { theme: 'light' });
  } catch (e) {
    chk('selftest crashed', false, e.stack || e.message);
  }
  try { fs.rmSync(D, { recursive: true, force: true }); } catch (_) { /* */ }
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 2));
  console.log('SELFTEST31', res.filter((r) => r.ok).length, '/', res.length);
  app.exit(0);
};
