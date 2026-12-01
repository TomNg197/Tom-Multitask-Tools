'use strict';
// node test/gitacc.test.js — 3.0 bước 3: chuyển cặp nick 2.8 → một nick kéo chung + mỗi hồ sơ một nick đẩy; chọn nick cho dự án.
// Chỉ dùng giá trị giả (không có nick / email thật).
const fs = require('fs'); const os = require('os'); const path = require('path');
const GA = require('../lib/gitacc');
const Store = require('../lib/store');
let ok = 0, tot = 0;
const chk = (n, c, x = '') => { tot++; if (c) ok++; console.log(c ? 'PASS' : 'FAIL', n, x); };
const acc = (id, user) => ({ id, label: 'nick ' + id, host: 'example.test', user, email: `${user}@example.test`, auth: 'pat' });
const old = () => ({
  version: 2, settings: {},
  gitAccounts: [acc('a1', 'owner-one'), acc('a2', 'company-one'), acc('a3', 'owner-two'), acc('a4', 'company-two')],
  profiles: [
    { id: 'p0', name: 'Chưa có Git' },
    { id: 'p1', name: 'Công ty A', gitPair: { srcAcc: 'a1', dstAcc: 'a2' } },
    { id: 'p2', name: 'Khách B', gitPair: { srcAcc: 'a3', dstAcc: 'a4' } },
    { id: 'p3', name: 'Công ty C', gitPair: { srcAcc: 'a1', dstAcc: 'a4' } },
  ],
  pairs: [
    { id: 'g1', profileId: 'p1', name: 'Game', srcAcc: 'a1', dstAcc: 'a2', srcUrl: 'https://example.test/o/game', dstUrl: 'https://example.test/c/game', history: [{ at: 1, branch: 'main', commit: 'x', message: 'm' }] },
    { id: 'g2', profileId: 'p2', name: 'Tool', srcAcc: 'a3', dstAcc: 'a4' },
    { id: 'g3', profileId: null, name: 'Mồ côi', srcAcc: 'a1', dstAcc: 'a2' },
  ],
});

// ---- migrate thuần
let c = old(); const before = JSON.stringify(c);
chk('migrate reports a change', GA.migrate(c) === true);
chk('global pull = srcAcc of the FIRST profile that has a pair', c.settings.gitPullAcc === 'a1', c.settings.gitPullAcc);
chk('each profile keeps its dstAcc as push account', c.profiles[1].gitPush === 'a2' && c.profiles[2].gitPush === 'a4' && c.profiles[3].gitPush === 'a4' && c.profiles[0].gitPush === undefined);
chk('different srcAcc recorded in legacyPullAccs (not dropped)', JSON.stringify(c.settings.legacyPullAccs) === JSON.stringify([{ profileId: 'p2', profileName: 'Khách B', accId: 'a3' }]) && c.settings.legacyPullSeen === false, JSON.stringify(c.settings.legacyPullAccs));
chk('old fields kept (gitPair, pair accs, history)', c.profiles[2].gitPair.srcAcc === 'a3' && c.pairs[1].srcAcc === 'a3' && c.pairs[0].history.length === 1 && Object.keys(JSON.parse(before)).every((k) => k in c));
const snap = JSON.stringify(c);
chk('migrate is idempotent', GA.migrate(c) === false && JSON.stringify(c) === snap);
// cấu hình không có cặp nick hồ sơ, chỉ có dự án
c = { settings: {}, gitAccounts: [acc('a1', 'u1'), acc('a2', 'u2')], profiles: [{ id: 'p1', name: 'X' }], pairs: [{ id: 'g', profileId: 'p1', srcAcc: 'a1', dstAcc: 'a2' }] };
GA.migrate(c);
chk('pairs-only config: pull + push taken from the first project', c.settings.gitPullAcc === 'a1' && c.profiles[0].gitPush === 'a2' && !c.settings.legacyPullAccs);
c = { settings: {}, gitAccounts: [], profiles: [], pairs: [] }; GA.migrate(c);
chk('fresh config: pull account null, no legacy note', c.settings.gitPullAcc === null && !c.settings.legacyPullAccs);

// ---- resolve
c = old(); GA.migrate(c);
let r = GA.resolve(c, c.pairs[0]);
chk('resolve: pull = global, push = profile', !r.error && r.src.id === 'a1' && r.dst.id === 'a2');
r = GA.resolve(c, c.pairs[1]);
chk('resolve ignores the old per-project srcAcc (global pull wins)', !r.error && r.src.id === 'a1' && r.dst.id === 'a4');
c.profiles[1].gitPush = 'a4'; r = GA.resolve(c, c.pairs[0]);
chk('changing the profile push account re-points its projects', r.dst.id === 'a4');
r = GA.resolve(c, c.pairs[2]);
chk('project without profile falls back to its own dstAcc', !r.error && r.dst.id === 'a2');
c.profiles[1].gitPush = null; r = GA.resolve(c, c.pairs[0]);
chk('missing push account → readable error', /chưa có nick đẩy/.test(r.error), r.error);
c.profiles[1].gitPush = 'a1'; r = GA.resolve(c, c.pairs[0]);
chk('push == pull → error', /cùng một nick/.test(r.error), r.error);
c.settings.gitPullAcc = null; r = GA.resolve(c, c.pairs[0]);
chk('no pull account → points to Cài đặt › Git', /Cài đặt › Git/.test(r.error), r.error);
c.settings.gitPullAcc = 'zz'; r = GA.resolve(c, c.pairs[0]);
chk('deleted pull account → error', /bị xoá/.test(r.error), r.error);
c = old(); GA.migrate(c); c.projSync = { accId: 'a3' };
chk('usage lists pull / push / sync uses', GA.usage(c, 'a1').join('|') === 'nick kéo chung' && GA.usage(c, 'a4').length === 2 && GA.usage(c, 'a3').join('|') === 'đồng bộ dự án', JSON.stringify([GA.usage(c, 'a1'), GA.usage(c, 'a4'), GA.usage(c, 'a3')]));

// ---- Store chạy migrate khi mở config cũ, ghi xuống đĩa không mất trường
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'mtga-'));
fs.writeFileSync(path.join(D, 'config.json'), JSON.stringify(old()));
const st = new Store(D, null); st.save();
const disk = JSON.parse(fs.readFileSync(path.join(D, 'config.json'), 'utf8'));
chk('Store: migrated on load + saved', disk.settings.gitPullAcc === 'a1' && disk.profiles[2].gitPush === 'a4' && disk.settings.legacyPullAccs.length === 1 && disk.profiles[2].gitPair.srcAcc === 'a3' && disk.pairs.length === 3);
const st2 = new Store(D, null);
chk('Store: reopening does not duplicate legacy entries', st2.cfg.settings.legacyPullAccs.length === 1);
// nhập file hồ sơ 2.8: hồ sơ mới có cặp nick → nick đẩy; nick kéo chung giữ nguyên
st2.importData({ metatools: 2, profiles: [{ id: 'p9', name: 'Nhập', gitPair: { srcAcc: 'a3', dstAcc: 'a2' } }], gitAccounts: [], pairs: [] });
chk('import 2.8 profile: gets its push account, global pull unchanged', st2.cfg.profiles.find((p) => p.id === 'p9').gitPush === 'a2' && st2.cfg.settings.gitPullAcc === 'a1');
chk('export carries the global pull account id', st2.exportData().gitPullAcc === 'a1');
fs.rmSync(D, { recursive: true, force: true });
console.log(ok, '/', tot);
process.exit(ok === tot ? 0 : 1);
