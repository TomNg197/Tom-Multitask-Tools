'use strict';
// 3.0.2 — Google Docs / Sheets / Slides: menu Chỉnh sửa / chuột phải → Cắt / Sao chép / Dán.
// Docs chỉ chạy lệnh Dán từ menu khi document.queryCommandSupported('paste') = true (cờ "docs-erpep", Chrome thật
// cho phép execCommand('paste') sau quyền clipboard-read); không thì Docs hiện hộp thoại "Cho phép sao chép, cắt và dán?"
// bắt cài tiện ích Chrome. Electron tắt execCommand('paste') mặc định → bật lại bằng enableDeprecatedPaste cho view web.
// (Mọi trang đã có quyền clipboard-read từ setupSession, nên không mở thêm quyền đọc clipboard nào mới.)
const WEB_PREFS = Object.freeze({ enableDeprecatedPaste: true });

// Trang tiện ích Chrome (nút "Cài đặt" trong hộp thoại của Docs) — cài không được trong app, nên không mở
const WEBSTORE_RE = /^https?:\/\/(chromewebstore\.google\.com(?=[/?#]|$)|chrome\.google\.com\/webstore(?=[/?#]|$))/i;
function isWebStore(url) { return WEBSTORE_RE.test(String(url || '')); }

const WEBSTORE_NOTE = {
  title: 'Tiện ích Chrome không cần trong app',
  message: 'Tom Multitask không cài được tiện ích Chrome — và không cần.',
  detail: 'Cắt / Sao chép / Dán bằng menu Chỉnh sửa hoặc chuột phải của Google Docs, Trang tính, Trang trình bày đã chạy thẳng trong app. Phím Ctrl/Cmd + X / C / V cũng dùng được.',
};

module.exports = { WEB_PREFS, isWebStore, WEBSTORE_NOTE };
