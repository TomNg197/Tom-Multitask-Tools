'use strict';
// Config (profiles, git accounts, pairs) in userData/config.json; secrets (PAT tokens) encrypted with the OS keystore
// (safeStorage: Keychain on macOS, DPAPI on Windows) in userData/secrets.json. Tokens are never exported.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const B = require('./browser');
const GA = require('./gitacc');

class Store {
  constructor(dir, safeStorage) {
    this.dir = dir;
    this.safe = safeStorage;
    this.cfgPath = path.join(dir, 'config.json');
    this.secPath = path.join(dir, 'secrets.json');
    fs.mkdirSync(dir, { recursive: true });
    this._load();
  }

  // 3.0 bước 4: khôi phục từ két sắt ghi config.json mới rồi nạp lại (giữ nguyên đối tượng Store đang được dùng)
  reload() { this._load(); }

  _load() {
    this.cfg = this._read(this.cfgPath, { version: 2, profiles: [], gitAccounts: [], pairs: [], settings: {} });
    this.cfg.profiles = this.cfg.profiles || [];
    this.cfg.gitAccounts = this.cfg.gitAccounts || [];
    this.cfg.pairs = this.cfg.pairs || [];
    this.cfg.projects = this.cfg.projects || [];   // 2.6.0: theo dõi dự án, gắn với hồ sơ
    this.cfg.projTomb = this.cfg.projTomb || {};   // id dự án đã xoá → lúc xoá (để đồng bộ không hồi sinh)
    this.cfg.projSync = this.cfg.projSync || {};   // { accId, url, branch, lastSync }
    this.cfg.settings = this.cfg.settings || {};
    // 2.8: one nick pair per profile; repo pairs become the profile's projects. Old configs: take the first pair's nicks.
    for (const p of this.cfg.profiles) {
      if (p.gitPair) continue;
      const first = this.cfg.pairs.find((x) => x.profileId === p.id && x.srcAcc && x.dstAcc);
      if (first) p.gitPair = { srcAcc: first.srcAcc, dstAcc: first.dstAcc };
    }
    for (const x of this.cfg.pairs) if (x.message === 'Sync {branch} @ {sha}') x.message = 'Cập nhật {branch} {date}';   // old default leaked the source sha
    // 3.0: tab Google/Web cũ gộp vào dịch vụ "Trình duyệt" có tab (Drive + Gmail ghim sẵn), lưu theo hồ sơ; vị trí cửa sổ tách ra;
    // giao diện sáng/tối. Không xoá trường cũ nào (quay về 2.8 vẫn đọc được config này).
    this.cfg.browser = this.cfg.browser && typeof this.cfg.browser === 'object' ? this.cfg.browser : {};
    this.cfg.popouts = this.cfg.popouts && typeof this.cfg.popouts === 'object' ? this.cfg.popouts : {};
    for (const p of this.cfg.profiles) B.ensure(this.cfg, p);
    // 3.0 bước 3: một nick kéo chung + mỗi hồ sơ một nick đẩy (cặp nick cũ giữ nguyên, xem lib/gitacc.js)
    GA.migrate(this.cfg);
    if (!['', 'light', 'dark'].includes(this.cfg.settings.theme || '')) this.cfg.settings.theme = '';
    if (!this.cfg.schema || this.cfg.schema < 3) this.cfg.schema = 3;
    this.sec = this._read(this.secPath, {});
  }

  _read(p, def) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return def; }
  }

  _write(p, obj) {
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, p);
  }

  save() { this._write(this.cfgPath, this.cfg); }

  static id() { return crypto.randomBytes(6).toString('hex'); }

  // ---- secrets
  setToken(accId, token) {
    if (!token) { delete this.sec[accId]; this._write(this.secPath, this.sec); return; }
    if (!this.safe || !this.safe.isEncryptionAvailable()) {
      if (process.env.METATOOLS_GIT_TEST === '1') { this.sec[accId] = 'test:' + Buffer.from(token).toString('base64'); this._write(this.secPath, this.sec); return; }
      throw new Error('Máy không có kho bảo mật để cất token (Keychain/DPAPI).');
    }
    this.sec[accId] = this.safe.encryptString(token).toString('base64');
    this._write(this.secPath, this.sec);
  }

  getToken(accId) {
    const v = this.sec[accId];
    if (!v) return null;
    if (v.startsWith('test:')) return process.env.METATOOLS_GIT_TEST === '1' ? Buffer.from(v.slice(5), 'base64').toString() : null;
    try { return this.safe.decryptString(Buffer.from(v, 'base64')); } catch (_) { return null; }
  }

  hasToken(accId) { return !!this.sec[accId]; }

  // ---- export / import (no tokens, no key files)
  exportData() {
    const strip = (a) => { const { keyPath, ...rest } = a; return { ...rest, keyPath: keyPath ? '(key riêng của máy cũ, tạo lại hoặc chọn key)' : undefined }; };
    return { metatools: 2, gitPullAcc: this.cfg.settings.gitPullAcc || null, profiles: this.cfg.profiles, gitAccounts: this.cfg.gitAccounts.map(strip), pairs: this.cfg.pairs.map(({ last, ...p }) => p), projects: this.cfg.projects };
  }

  importData(d) {
    if (!d || d.metatools !== 2 || !Array.isArray(d.profiles)) throw new Error('File không phải dữ liệu MetaTools 2.');
    let added = 0, updated = 0;
    const merge = (list, items, clean) => {
      for (const it of items || []) {
        if (!it || !it.id) continue;
        const v = clean ? clean(it) : it;
        const i = list.findIndex((x) => x.id === it.id);
        if (i >= 0) { list[i] = { ...list[i], ...v }; updated++; } else { list.push(v); added++; }
      }
    };
    merge(this.cfg.profiles, d.profiles);
    merge(this.cfg.gitAccounts, d.gitAccounts, (a) => { const c = { ...a }; if (!c.keyPath || c.keyPath.startsWith('(')) delete c.keyPath; return c; });
    merge(this.cfg.pairs, d.pairs);
    merge(this.cfg.projects, d.projects);
    if (d.gitPullAcc && !this.cfg.settings.gitPullAcc && this.cfg.gitAccounts.some((a) => a.id === d.gitPullAcc)) this.cfg.settings.gitPullAcc = d.gitPullAcc;
    GA.migrate(this.cfg);   // hồ sơ 2.8 nhập vào: cặp nick cũ → nick đẩy
    for (const p of this.cfg.profiles) B.ensure(this.cfg, p);   // 3.0: hồ sơ mới nhập có sẵn tab Drive + Gmail
    this.save();
    return { added, updated };
  }
}

module.exports = Store;
