'use strict';
/* global pop */
// 3.0: cửa sổ tách ra — chỉ có thanh điều hướng + chỗ hiện bản dịch; trang web là view do main gắn dưới thanh này.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
document.documentElement.dataset.os = new URLSearchParams(location.search).get('os') || '';
const PANEL_H = 230;
let st = null;
async function call(ch, arg) { const r = await pop.call(ch, arg); if (!r.ok) throw new Error(r.error); return r.data; }

function paint() {
  if (!st) return;
  if (st.theme) document.documentElement.dataset.theme = st.theme; else delete document.documentElement.dataset.theme;
  const p = st.profile || { name: '?', color: '#888' };
  const a = $('pAva'); a.style.background = p.logo ? 'var(--panel)' : p.color;
  a.innerHTML = p.logo ? `<img class="logo" src="${esc(p.logo)}" alt="">` : esc(String(p.name).trim().slice(0, 1).toUpperCase());
  $('pName').textContent = p.name; $('pKind').textContent = '· ' + st.label;
  const isB = st.kind === 'browser';
  $('pAddr').classList.toggle('hidden', !isB); $('pUrl').classList.toggle('hidden', isB);
  if (isB && document.activeElement !== $('pAddr')) $('pAddr').value = st.url === 'about:blank' ? '' : st.url;
  $('pUrl').textContent = String(st.url || '').replace(/^https?:\/\//, '').slice(0, 140);
  document.querySelector('[data-nav=back]').disabled = !st.canBack; document.querySelector('[data-nav=forward]').disabled = !st.canFwd;
  document.title = `${st.title || st.label} · ${p.name}`;
}
async function load() { try { st = await call('state'); paint(); } catch (_) { /* cửa sổ đang đóng */ } }
pop.on('pop:state', (s) => { if (!st || s.reload) return load(); Object.assign(st, { url: s.url, title: s.title, canBack: s.canBack, canFwd: s.canFwd }); paint(); });

document.querySelectorAll('[data-nav]').forEach((b) => { b.onclick = () => call('nav', { action: b.dataset.nav }).catch(() => {}); });
$('pExt').onclick = () => call('nav', { action: 'external' }).catch(() => {});
$('pDock').onclick = () => call('dock').catch(() => {});
$('pAddr').addEventListener('keydown', (e) => { if (e.key === 'Enter' && $('pAddr').value.trim()) { call('go', { url: $('pAddr').value }).then(() => $('pAddr').blur()).catch(() => {}); } });
$('pAddr').addEventListener('focus', () => $('pAddr').select());

// bản dịch (Ctrl/Cmd+Shift+E hoặc chuột phải trong trang này): hiện ở dải dưới, trang co lại cho vừa
function closeTr() { $('ptr').classList.add('hidden'); call('panel', { h: 0 }).catch(() => {}); }
pop.on('pop:translate', (t) => {
  const lang = { en: 'tiếng Anh', vi: 'tiếng Việt' };
  const body = t.state === 'loading' ? '<div class="mute">Đang dịch…</div>' : t.state === 'error' ? `<div class="warnbox">${esc(t.error)}</div>` : `<div class="trOut" id="tr_out">${esc(t.text)}</div>`;
  $('ptr').style.height = PANEL_H + 'px';
  $('ptr').innerHTML = `<div class="row"><b>Dịch sang ${lang[t.to] || t.to}</b><span class="mute small" style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">· ${esc(t.source)}</span>
    <button class="sm" id="tr_swap">${t.to === 'en' ? '⇄ Tiếng Việt' : '⇄ Tiếng Anh'}</button>${t.state === 'error' ? '<button class="sm" id="tr_web">Mở Google Dịch</button>' : ''}${t.state === 'done' ? `<button class="sm" id="tr_copy">Copy</button>${t.editable ? '<button class="sm pri" id="tr_rep">Thay bằng bản dịch</button>' : ''}` : ''}<button class="sm" id="tr_close">Đóng</button></div>${body}`;
  $('ptr').classList.remove('hidden'); call('panel', { h: PANEL_H }).catch(() => {});
  $('tr_close').onclick = closeTr;
  $('tr_swap').onclick = () => call('trAgain', { to: t.to === 'en' ? 'vi' : 'en' }).catch(() => {});
  if (t.state === 'error') $('tr_web').onclick = () => { closeTr(); call('trOpen', {}).catch(() => {}); };
  if (t.state === 'done') {
    $('tr_copy').onclick = () => navigator.clipboard.writeText(t.text);
    if (t.editable) $('tr_rep').onclick = async () => { closeTr(); await call('trReplace', { text: t.text }).catch(() => {}); };
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('ptr').classList.contains('hidden')) closeTr(); });
// 3.0.1: zoom thanh trên (Ctrl/Cmd + = / −) → main đặt lại trang web ngay dưới thanh đã phóng to
let rzT = null; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => call('relayout').catch(() => {}), 60); });
load();
