'use strict';
// 3.0 bước 3 — nick Git: MỘT nick kéo (pull) chung cho mọi hồ sơ (nick riêng của chủ máy, Cài đặt › Git) + MỖI hồ sơ
// MỘT nick đẩy (push, đứng tên commit). Thuần node (không Electron) để test được bằng `node test/gitacc.test.js`.
//
// Dữ liệu:
//   cfg.settings.gitPullAcc       id nick kéo chung (null = chưa chọn)
//   cfg.settings.legacyPullAccs   [{ profileId, profileName, accId }] — hồ sơ 2.8 từng dùng nick nguồn KHÁC nick chung (giữ lại, không xoá)
//   cfg.settings.legacyPullSeen   đã đóng ghi chú một lần ở Cài đặt › Git
//   profile.gitPush               id nick đẩy của hồ sơ
// Trường cũ (profile.gitPair, pair.srcAcc/dstAcc) giữ nguyên để quay về 2.8 vẫn chạy; app 3.0 cập nhật chúng theo nick mới.

// Chuyển dữ liệu 2.8 (mỗi hồ sơ 1 cặp nick) sang mô hình mới. Chạy nhiều lần cũng không đổi gì thêm. Trả về true nếu có đổi.
function migrate(cfg) {
  const s = cfg.settings = cfg.settings || {};
  const profiles = cfg.profiles || [];
  const pairs = cfg.pairs || [];
  let changed = false;
  // nick đẩy của từng hồ sơ = nick đích của cặp nick cũ (hoặc của dự án đầu tiên của hồ sơ)
  for (const p of profiles) {
    if (p.gitPush !== undefined) continue;
    const pr = pairs.find((x) => x.profileId === p.id && x.dstAcc);
    const dst = (p.gitPair && p.gitPair.dstAcc) || (pr && pr.dstAcc) || null;
    if (dst) { p.gitPush = dst; changed = true; }
  }
  if (s.gitPullAcc === undefined) {
    // nick kéo chung = nick nguồn của hồ sơ đầu tiên có cặp nick; không có thì của dự án đầu tiên có nick nguồn
    const srcOf = (p) => (p.gitPair && p.gitPair.srcAcc) || ((pairs.find((x) => x.profileId === p.id && x.srcAcc) || {}).srcAcc) || null;
    const first = profiles.map(srcOf).find(Boolean) || ((pairs.find((x) => x.srcAcc) || {}).srcAcc) || null;
    s.gitPullAcc = first || null;
    const legacy = [];
    for (const p of profiles) {
      const src = srcOf(p);
      if (src && src !== s.gitPullAcc) legacy.push({ profileId: p.id, profileName: p.name || '', accId: src });
    }
    if (legacy.length) { s.legacyPullAccs = [...(s.legacyPullAccs || []), ...legacy]; s.legacyPullSeen = false; }
    changed = true;
  }
  return changed;
}

// Nick dùng cho một dự án Git: kéo = nick chung, đẩy = nick của hồ sơ sở hữu dự án.
// Dự án không thuộc hồ sơ nào (hồ sơ đã xoá) thì dùng nick đích cũ của chính dự án. Lỗi viết sẵn tiếng Việt cho giao diện.
function resolve(cfg, pair) {
  const s = cfg.settings || {};
  const accs = cfg.gitAccounts || [];
  const acc = (id) => (id ? accs.find((a) => a.id === id) || null : null);
  const owner = pair && pair.profileId ? (cfg.profiles || []).find((p) => p.id === pair.profileId) : null;
  const srcId = s.gitPullAcc || null;
  const dstId = owner ? (owner.gitPush || null) : (pair && pair.dstAcc) || null;
  const src = acc(srcId); const dst = acc(dstId);
  let error = '';
  if (!srcId) error = 'Chưa chọn nick kéo chung. Vào Cài đặt › Git để chọn.';
  else if (!src) error = 'Nick kéo chung đã bị xoá. Vào Cài đặt › Git để chọn lại.';
  else if (!dstId) error = owner ? `Hồ sơ "${owner.name}" chưa có nick đẩy. Vào Cài đặt › Hồ sơ › Git để chọn.` : 'Dự án chưa có nick đẩy.';
  else if (!dst) error = 'Nick đẩy của hồ sơ đã bị xoá. Chọn lại ở Cài đặt › Hồ sơ › Git.';
  else if (src.id === dst.id) error = 'Nick kéo và nick đẩy đang là cùng một nick. Chọn nick đẩy khác cho hồ sơ.';
  return { src, dst, srcId, dstId, error };
}

// Nick đang được dùng ở đâu (để chặn xoá nick đang dùng)
function usage(cfg, accId) {
  const out = [];
  if ((cfg.settings || {}).gitPullAcc === accId) out.push('nick kéo chung');
  for (const p of cfg.profiles || []) if (p.gitPush === accId) out.push(`nick đẩy của hồ sơ ${p.name}`);
  if ((cfg.projSync || {}).accId === accId) out.push('đồng bộ dự án');
  if ((((cfg.settings || {}).vault || {}).repo || {}).accId === accId) out.push('sao lưu két sắt');
  return out;
}

module.exports = { migrate, resolve, usage };
