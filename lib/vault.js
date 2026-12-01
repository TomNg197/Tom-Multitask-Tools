'use strict';
// 3.0 bước 4 — "Két sắt": mã hoá toàn bộ dữ liệu cần mang sang máy mới (cấu hình, token / SSH key của nick Git, cookie đăng
// nhập của từng hồ sơ) bằng MẬT KHẨU CHÍNH. Thuần node (chỉ dùng crypto + zlib có sẵn) để test bằng `node test/vault.test.js`.
//
// Khoá: scrypt(mật khẩu, salt 16 byte ngẫu nhiên, N=2^16, r=8, p=1) → 64 byte = enc (32, AES-256-GCM) + mac (32, HMAC-SHA256).
//   kcv = HMAC(mac, hằng số) 16 byte: kiểm mật khẩu đúng/sai (máy cất kcv trong config để mở khoá app mà không cần file két).
// File (.vault, UTF-8 JSON một dòng):
//   { v:1, app:'tom-multitask-vault', kdf:{name:'scrypt',N,r,p}, salt, cipher:'aes-256-gcm', z:'gzip', iv, kcv, tag, ct }
//   ct = AES-256-GCM(gzip(JSON nội dung)), IV 12 byte ngẫu nhiên mỗi lần; AAD = JSON của phần đầu (trừ tag/ct) → sửa bất kỳ
//   trường nào của phần đầu (kdf, salt, iv...) hay của ct đều bị phát hiện. Không có tên máy, tên người hay ngày trong file.
const crypto = require('crypto');
const zlib = require('zlib');

const APP = 'tom-multitask-vault';
const VERSION = 1;
const DEFAULT_KDF = { name: 'scrypt', N: 1 << 16, r: 8, p: 1 };   // 64 MB RAM, ~0,5–1 s trên máy yếu
const KCV_LABEL = 'tom-multitask-vault-kcv-1';
const FILE = 'tom-multitask.vault';

function vErr(code, msg) { const e = new Error(msg); e.code = code; return e; }

function checkKdf(k) {
  if (!k || k.name !== 'scrypt') throw vErr('BAD_FORMAT', 'File két sắt dùng cách tạo khoá lạ (không phải scrypt).');
  const { N, r, p } = k;
  // giới hạn để file lạ không bắt máy tốn hàng GB RAM, và không cho hạ độ khó xuống quá thấp
  if (!Number.isInteger(N) || N < (1 << 14) || N > (1 << 20) || (N & (N - 1)) !== 0) throw vErr('BAD_FORMAT', 'Thông số scrypt N không hợp lệ.');
  if (!Number.isInteger(r) || r < 8 || r > 16 || !Number.isInteger(p) || p < 1 || p > 4) throw vErr('BAD_FORMAT', 'Thông số scrypt r/p không hợp lệ.');
  return { name: 'scrypt', N, r, p };
}

// mật khẩu + salt → { enc, mac } (Buffer 32 byte mỗi cái). scrypt bất đồng bộ (thread pool), không chặn giao diện.
function deriveKey(password, saltB64, kdf = DEFAULT_KDF) {
  const k = checkKdf(kdf);
  if (typeof password !== 'string' || !password) return Promise.reject(vErr('WRONG_PASSWORD', 'Nhập mật khẩu chính.'));
  const salt = Buffer.from(String(saltB64 || ''), 'base64');
  if (salt.length < 16) return Promise.reject(vErr('BAD_FORMAT', 'Salt của két sắt không hợp lệ.'));
  return new Promise((ok, bad) => {
    crypto.scrypt(password.normalize('NFC'), salt, 64, { N: k.N, r: k.r, p: k.p, maxmem: 160 * k.N * k.r + (32 << 20) }, (err, buf) => {
      if (err) return bad(err);
      ok({ enc: buf.subarray(0, 32), mac: buf.subarray(32, 64) });
    });
  });
}

function kcvOf(key) { return crypto.createHmac('sha256', key.mac).update(KCV_LABEL).digest().subarray(0, 16).toString('base64'); }
function checkKey(key, kcv) {
  if (!key || !kcv) return false;
  const a = Buffer.from(kcvOf(key), 'base64'); const b = Buffer.from(String(kcv), 'base64');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// mật khẩu mới → { kdf, salt, kcv, key }
async function newKey(password, kdf = DEFAULT_KDF) {
  if (typeof password !== 'string' || password.length < 8) throw vErr('WEAK', 'Mật khẩu chính phải có ít nhất 8 ký tự.');
  const salt = crypto.randomBytes(16).toString('base64');
  const key = await deriveKey(password, salt, kdf);
  return { kdf: checkKdf(kdf), salt, kcv: kcvOf(key), key };
}

// key (Buffer 64 byte, để cất bằng safeStorage) ↔ { enc, mac }
function packKey(key) { return Buffer.concat([key.enc, key.mac]).toString('base64'); }
function unpackKey(b64) { const b = Buffer.from(String(b64 || ''), 'base64'); if (b.length !== 64) return null; return { enc: b.subarray(0, 32), mac: b.subarray(32) }; }

function headerAad(h) { return Buffer.from(JSON.stringify({ v: h.v, app: h.app, kdf: h.kdf, salt: h.salt, cipher: h.cipher, z: h.z, iv: h.iv, kcv: h.kcv })); }

// nội dung (object) → chữ của file két. meta = { kdf, salt } của khoá đang dùng.
function seal(obj, key, meta) {
  const kdf = checkKdf(meta && meta.kdf);
  const h = { v: VERSION, app: APP, kdf, salt: String(meta.salt), cipher: 'aes-256-gcm', z: 'gzip', iv: crypto.randomBytes(12).toString('base64'), kcv: kcvOf(key) };
  const c = crypto.createCipheriv('aes-256-gcm', key.enc, Buffer.from(h.iv, 'base64'));
  c.setAAD(headerAad(h));
  const ct = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'))), c.final()]);
  return JSON.stringify({ ...h, tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }) + '\n';
}

function parse(text) {
  let h;
  try { h = JSON.parse(String(text)); } catch (_) { throw vErr('BAD_FORMAT', 'File két sắt không đọc được (không phải JSON).'); }
  if (!h || h.app !== APP) throw vErr('BAD_FORMAT', 'Đây không phải file két sắt của Tom Multitask.');
  if (typeof h.v !== 'number') throw vErr('BAD_FORMAT', 'File két sắt thiếu số phiên bản.');
  if (h.v > VERSION) throw vErr('NEWER_VERSION', `File két sắt tạo bởi bản app mới hơn (định dạng ${h.v}). Cập nhật Tom Multitask rồi khôi phục lại.`);
  if (h.v < 1) throw vErr('BAD_FORMAT', 'Phiên bản file két sắt không hợp lệ.');
  for (const f of ['salt', 'iv', 'kcv', 'tag', 'ct']) if (typeof h[f] !== 'string' || !h[f]) throw vErr('BAD_FORMAT', `File két sắt thiếu trường ${f}.`);
  if (h.cipher !== 'aes-256-gcm' || h.z !== 'gzip') throw vErr('BAD_FORMAT', 'File két sắt dùng cách mã hoá lạ.');
  h.kdf = checkKdf(h.kdf);
  if (Buffer.from(h.iv, 'base64').length !== 12 || Buffer.from(h.tag, 'base64').length !== 16) throw vErr('TAMPERED', 'File két sắt bị sửa hoặc hỏng (IV / tag sai độ dài).');
  return h;
}

function decryptWith(h, key) {
  if (!checkKey(key, h.kcv)) throw vErr('WRONG_PASSWORD', 'Sai mật khẩu chính.');
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key.enc, Buffer.from(h.iv, 'base64'));
    d.setAAD(headerAad(h)); d.setAuthTag(Buffer.from(h.tag, 'base64'));
    const plain = Buffer.concat([d.update(Buffer.from(h.ct, 'base64')), d.final()]);
    return JSON.parse(zlib.gunzipSync(plain).toString('utf8'));
  } catch (_) {
    throw vErr('TAMPERED', 'File két sắt bị sửa hoặc hỏng (không khớp mã kiểm tra). Không dùng file này.');
  }
}

async function open(text, password) { const h = parse(text); return decryptWith(h, await deriveKey(password, h.salt, h.kdf)); }
function openWithKey(text, key) { return decryptWith(parse(text), key); }
// đổi mật khẩu của một file két (salt mới)
async function rekey(text, oldPw, newPw) {
  const obj = await open(text, oldPw);
  const n = await newKey(newPw);
  return { text: seal(obj, n.key, n), ...n };
}

// "nội dung có đổi không" mà không cất bản rõ: HMAC của JSON nội dung bằng khoá mac
function digest(obj, key) { return crypto.createHmac('sha256', key.mac).update(JSON.stringify(obj)).digest('hex'); }

// ---- cookie
const SAME_SITE = new Set(['unspecified', 'no_restriction', 'lax', 'strict']);
// cookie của session.cookies.get() → bản ghi gọn để cất (giữ httpOnly / secure / sameSite / hạn; cookie phiên cũng giữ)
function cookieOut(c) {
  const o = { name: c.name, value: c.value, domain: c.domain || '', hostOnly: !!c.hostOnly, path: c.path || '/', secure: !!c.secure, httpOnly: !!c.httpOnly, sameSite: SAME_SITE.has(c.sameSite) ? c.sameSite : 'unspecified' };
  if (!c.session && typeof c.expirationDate === 'number') o.expirationDate = c.expirationDate;
  return o;
}
// bản ghi → tham số của session.cookies.set(). null = bỏ (hết hạn / thiếu tên miền).
function cookieToSet(c, now = Date.now() / 1000) {
  if (!c || typeof c.name !== 'string' || !c.domain) return null;
  if (typeof c.expirationDate === 'number' && c.expirationDate <= now) return null;
  const host = String(c.domain).replace(/^\./, '');
  if (!/^[a-z0-9.-]+$/i.test(host)) return null;
  const pth = c.path && c.path.startsWith('/') ? c.path : '/';
  const secure = !!c.secure || c.name.startsWith('__Secure-') || c.name.startsWith('__Host-');
  const d = { url: `${secure ? 'https' : 'http'}://${host}${pth}`, name: c.name, value: String(c.value == null ? '' : c.value), path: pth, secure, httpOnly: !!c.httpOnly };
  // cookie chỉ của một máy chủ (hostOnly, __Host-) thì KHÔNG truyền domain, kẻo thành cookie của cả tên miền
  if (!c.hostOnly && !c.name.startsWith('__Host-')) d.domain = c.domain.startsWith('.') ? c.domain : '.' + c.domain;
  if (c.name.startsWith('__Host-')) d.path = '/';
  let ss = SAME_SITE.has(c.sameSite) ? c.sameSite : 'unspecified';
  if (ss === 'no_restriction' && !secure) ss = 'lax';   // Chromium từ chối SameSite=None không secure
  d.sameSite = ss;
  if (typeof c.expirationDate === 'number') d.expirationDate = c.expirationDate;
  return d;
}

const README = `# Két sắt Tom Multitask

Repo này chỉ chứa file \`${FILE}\`: dữ liệu của app Tom Multitask đã **mã hoá** (AES-256-GCM, khoá tạo từ mật khẩu chính bằng scrypt).

- Không có mật khẩu chính thì không mở được file. Quên mật khẩu chính = không khôi phục được.
- Có cả file lẫn mật khẩu chính = vào được mọi tài khoản đã lưu. Giữ repo ở chế độ **Private**, đừng chia sẻ mật khẩu.
- Khôi phục: mở Tom Multitask trên máy mới → "Khôi phục từ két sắt".
`;

module.exports = { APP, VERSION, FILE, DEFAULT_KDF, README, deriveKey, newKey, kcvOf, checkKey, packKey, unpackKey, seal, parse, open, openWithKey, rekey, digest, cookieOut, cookieToSet, checkKdf };
