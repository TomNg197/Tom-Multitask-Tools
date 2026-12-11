'use strict';
// Translate selected text with Google Translate (public web endpoints, no key). Only the text the user selected and
// explicitly asked to translate is sent. Several endpoints are tried in turn (one may be rate-limited: HTTP 429).
const https = require('https');

// Node https: không đi qua proxy hệ thống, không có cookie → dùng làm đường dự phòng
function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 15000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body, location: res.headers.location || '' }));
    });
    req.on('timeout', () => req.destroy(new Error('hết thời gian chờ')));
    req.on('error', reject);
  });
}

const ENDPOINTS = [
  { url: (q, tl) => `https://translate.google.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=${tl}&q=${q}`, parse: gtx },
  { url: (q, tl) => `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=${tl}&q=${q}`, parse: gtx },
  { url: (q, tl) => `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${tl}&q=${q}`, parse: dict },
];

function gtx(body) {
  const j = JSON.parse(body);
  return { text: (j[0] || []).map((seg) => seg[0] || '').join(''), from: j[2] || 'auto' };
}

function dict(body) {
  const j = JSON.parse(body);
  // [["text","vi"]]  or  ["text"]  or [["seg1"],["seg2"]] depending on input
  const parts = Array.isArray(j) ? j.map((x) => (Array.isArray(x) ? x[0] : x)) : [];
  const from = Array.isArray(j[0]) && j[0][1] ? j[0][1] : 'auto';
  return { text: parts.join(''), from };
}

// 3.0.3: 302 = Google chuyển hướng (thường tới google.com/sorry = captcha, hoặc consent = đồng ý cookie).
// Ghi lại nơi bị chuyển tới để báo lỗi rõ ràng.
function why(status, location) {
  const loc = String(location || '');
  if (/\/sorry\//.test(loc)) return `HTTP ${status}: Google tạm chặn vì nghi mạng gửi nhiều yêu cầu (bắt captcha)`;
  if (/consent\./.test(loc)) return `HTTP ${status}: Google bắt đồng ý cookie`;
  if (loc) { try { return `HTTP ${status}: bị chuyển hướng tới ${new URL(loc).host}`; } catch (_) { /* location lạ */ } }
  return `HTTP ${status}`;
}

// fetchers: danh sách hàm url → { status, body, location }, thử lần lượt (main truyền fetch của phiên trình duyệt trước, Node https sau)
async function translate(text, target = 'en', fetchers = [get]) {
  const raw = String(text || '').trim().slice(0, 4500);
  if (!raw) throw new Error('Chưa chọn đoạn chữ nào.');
  const q = encodeURIComponent(raw);
  const tl = encodeURIComponent(target);
  let lastErr = '';
  for (const fetcher of fetchers) {
    for (const ep of ENDPOINTS) {
      try {
        const r = await fetcher(ep.url(q, tl));
        if (r.status !== 200) { lastErr = why(r.status, r.location); continue; }
        // phiên trình duyệt tự đi theo chuyển hướng → nhận về trang HTML (captcha / đồng ý cookie) thay vì JSON
        if (/^\s*</.test(r.body)) {
          const b = r.body;
          lastErr = /\/sorry\/|captcha/i.test(b) ? why(302, 'https://www.google.com/sorry/') : /consent\./.test(b) ? why(302, 'https://consent.google.com/') : 'Google trả về trang web thay vì bản dịch';
          continue;
        }
        const out = ep.parse(r.body);
        if (out.text) return { text: out.text, from: out.from, to: target, source: raw };
        lastErr = 'kết quả rỗng';
      } catch (e) { lastErr = e.message; }
    }
  }
  throw new Error(`Google Dịch đang không phản hồi (${lastErr}). Bấm "Mở Google Dịch" để dịch trên trang web, hoặc thử lại sau ít phút.`);
}

// link mở trang Google Dịch có sẵn đoạn chữ (dự phòng khi gọi thẳng bị chặn; giải captcha ở đó xong thì lần sau gọi lại được)
function webUrl(text, target = 'en') {
  return `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(target)}&op=translate&text=${encodeURIComponent(String(text || '').slice(0, 4500))}`;
}

module.exports = { translate, webUrl, why, get };
