'use strict';
// 3.0 bước 4 — đưa file két sắt (đã mã hoá) lên / tải về từ một repo Git RIÊNG, cùng cách đăng nhập với đồng bộ dự án
// (lib/projsync.js: token hoặc SSH key của một nick Git, truyền cho từng lệnh git, không ghi vào .git/config).
// Repo chỉ bao giờ có 2 file: tom-multitask.vault (đã mã hoá) + README.md. Commit: "vault update <ngày giờ UTC>", đứng tên nick đã chọn.
const fs = require('fs');
const path = require('path');
const G = require('./git');
const V = require('./vault');

const ALLOWED = new Set([V.FILE, 'README.md']);

async function sh(args, opts, what, token) {
  const r = await G.run(args, opts);
  if (r.code !== 0) throw new Error(`${what} thất bại: ${G.scrub((r.err || r.out).trim(), token).slice(0, 400)}`);
  return r.out;
}

function prep(cfg) {
  const branch = (cfg.branch || 'main').trim() || 'main';
  if (!/^[\w./-]+$/.test(branch)) throw new Error('Tên nhánh không hợp lệ.');
  const url = G.normUrl(cfg.url, cfg.acc);
  const a = G.auth(cfg.acc, cfg.token, url);
  fs.mkdirSync(cfg.workDir, { recursive: true });
  return { branch, url, a };
}

async function fetchBranch(cfg, p) {
  const { workDir, token } = cfg;
  if (!fs.existsSync(path.join(workDir, '.git'))) await sh(['init', '-q', workDir], {}, 'Tạo thư mục két sắt');
  const f = await G.run([...p.a.args, 'fetch', '--no-tags', p.url, `+refs/heads/${p.branch}:refs/remotes/origin/${p.branch}`], { cwd: workDir, env: p.a.env });
  if (f.code === 0) return true;
  if (/couldn't find remote ref/i.test(f.err)) return false;   // repo trống / chưa có nhánh này
  throw new Error('Tải repo két sắt thất bại: ' + G.scrub(f.err.trim(), token).slice(0, 400));
}

// cfg: { acc, token, url, branch, workDir }; text = nội dung file két (đã mã hoá)
async function push(cfg, text) {
  if (!/"app":"tom-multitask-vault"/.test(text) || !/"ct":"/.test(text)) throw new Error('Chặn: chỉ đẩy file két sắt đã mã hoá.');
  const p = prep(cfg); const { workDir, token, acc } = cfg;
  const git = (args, what) => sh(args, { cwd: workDir, env: p.a.env }, what, token);
  const who = ['-c', `user.name=${acc.user || 'tom-multitask'}`, '-c', `user.email=${acc.email || 'tom-multitask@users.noreply.local'}`];
  for (let attempt = 0; attempt < 3; attempt++) {
    const hasRemote = await fetchBranch(cfg, p);
    if (hasRemote) await git(['checkout', '-q', '-f', '-B', p.branch, `origin/${p.branch}`], 'Chuẩn bị nhánh');
    else {
      const head = await G.run(['rev-parse', '--verify', 'HEAD'], { cwd: workDir });
      if (head.code !== 0) await git(['checkout', '-q', '--orphan', p.branch], 'Tạo nhánh mới');
    }
    // thư mục làm việc chỉ được có 2 file; file lạ (nếu có) không bao giờ được thêm vào commit
    fs.writeFileSync(path.join(workDir, V.FILE), text, 'utf8');
    fs.writeFileSync(path.join(workDir, 'README.md'), V.README, 'utf8');
    await git(['add', '--', V.FILE, 'README.md'], 'Thêm file');
    const staged = (await git(['diff', '--cached', '--name-only'], 'Kiểm file')).split('\n').map((s) => s.trim()).filter(Boolean);
    if (staged.some((f) => !ALLOWED.has(f))) throw new Error('Chặn: có file lạ trong thư mục két sắt.');
    if (!staged.length) return { pushed: false, url: p.url };
    const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
    await git([...who, 'commit', '-q', '-m', `vault update ${when}`], 'Commit');
    const r = await G.run([...p.a.args, 'push', p.url, `HEAD:refs/heads/${p.branch}`], { cwd: workDir, env: p.a.env });
    if (r.code === 0) return { pushed: true, url: p.url };
    if (!/rejected|non-fast-forward|fetch first/i.test(r.err)) throw new Error('Đẩy két sắt lên thất bại: ' + G.scrub(r.err.trim(), token).slice(0, 400));
  }
  throw new Error('Đẩy két sắt thất bại sau 3 lần thử (máy khác đang đẩy cùng lúc?).');
}

// tải file két mới nhất về (chữ). Không có file → lỗi tiếng Việt.
async function pull(cfg) {
  const p = prep(cfg);
  if (!(await fetchBranch(cfg, p))) throw new Error(`Repo chưa có nhánh ${p.branch} (chưa sao lưu lần nào?).`);
  const s = await G.run(['show', `origin/${p.branch}:${V.FILE}`], { cwd: cfg.workDir, maxBuffer: 64 << 20 });
  if (s.code !== 0) throw new Error(`Repo không có file ${V.FILE} (chưa sao lưu lần nào?).`);
  return s.out;
}

module.exports = { push, pull };
