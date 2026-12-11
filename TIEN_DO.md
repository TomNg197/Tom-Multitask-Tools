# MetaTools 2.0 (Electron): tiến độ

Sếp duyệt hướng B (tin 1543, 08/10 00:41 giờ VN): một app Electron chạy trên Mac và Windows, không qua trình duyệt, **gắn tài khoản Git vào mỗi tài khoản Slack**. Đã báo kế hoạch ở tin 1545: khoảng 1 ngày làm việc, xong phần nào báo phần đó.

## Thiết kế
- **Hồ sơ** (profile) gồm: tab Slack (partition `persist:p-<id>`), tab Google (Drive/Gmail, dùng chung partition), tab Git (tài khoản PAT và các cặp).
- **Thông báo:** preload-web (2.7.0: trước là preload-slack, nay dùng cho Slack/Gmail/Trello/Discord) chèn hook vào main world bằng webFrame.executeJavaScript, chuyển qua postMessage có nonce, preload gửi ipc lên main. Main hiện Notification thật của hệ điều hành, bấm vào thì nhảy đúng hồ sơ.
- **Badge:** đọc page-title-updated. Mac dùng app.setBadgeCount; Windows dùng overlay icon và tooltip tray.
- **Khay hệ thống:** đóng cửa sổ thì ẩn xuống khay. Dùng single instance lock. Lúc before-quit gọi session.flushStorageData() để chống văng đăng nhập.
- **User agent:** UA Chrome bỏ đi phần token Electron/MetaTools.
- **Link:** window.open tới *.google.com mở trong tab Google của hồ sơ; link khác mở bằng shell.openExternal.
- **Git (lib/git.js):**
  - Chỉ dùng PAT; kiểm tra nick qua API: GitHub /user (Enterprise /api/v3/user), GitLab /api/v4/user. Báo hạn token.
  - Xác thực: `-c credential.helper= -c http.<url>.extraheader=Authorization: Basic b64(user:token)`.
  - Snapshot: fetch các nhánh nguồn, chọn nhánh mới nhất. Ở repo đích: `git fetch <srcdir> <sha>`, rồi `commit-tree <tree> -p <dst head>` với env tác giả là nick đích, rồi push `<commit>:refs/heads/<br>` (không force). Lịch sử nguồn không đi theo.
  - Token mã hoá bằng safeStorage, lưu ở userData/secrets.json.

## Trạng thái
- [x] Khung project, main.js, preload-slack (hook Notification qua postMessage+nonce), preload-ui, ui/ (sidebar, tab Slack/Drive/Git, Tin mới, Cài đặt, form, bảng xác nhận)
- [x] lib/git.js (PAT + SSH, rule nhánh, mẫu commit), test 17/17
- [x] Electron 44.7 (Chromium 152, vì Chromium 140 bị Slack báo sắp ngừng hỗ trợ). Selftest trong app thật (test/selftest.js, Xvfb) đạt 17/17
- [x] Đóng gói: dist/MetaTools-2.0-{Windows-x64,Mac-AppleChip,Mac-Intel}.zip; bản Mac ký ad-hoc bằng rcodesign (~/.local/bin); zip giữ symlink
- [x] HUONG_DAN.md; đã gửi ảnh và báo cáo (tin 1561, 1562)
- [x] Giao bằng GitHub Releases: repo TomNg197/Tom-Multitask-Tools; v2.0.0 (sếp đã tải bản Mac), v2.1.0 thêm dịch (selftest 20/20)

- [x] v2.3.0 (21/10): **cập nhật trong app** (mục dưới). Unit 64/64, e2e Electron 37/37 (kênh công khai + dự phòng token với GitHub API giả, 302 sang host khác không mang token), selftest 26/26, git 17/17. Commit ở máy, chưa push, chưa tag.

## Cập nhật trong app (2.3.0)
**Cách làm: cập nhật phần JS (asar-level).** App gốc (Electron + app.asar trong bộ cài) giữ nguyên. Bản mới là 1 file `MetaTools-payload-<ver>.asar` lưu ở `userData/updates/payloads/`. Lúc mở app, `bootstrap.js` chọn chạy payload hay code gốc.
- **Kênh (chốt 21/10, repo chuyển sang công khai):** app đọc `https://github.com/TomNg197/Tom-Multitask-Tools/releases/latest/download/metatools-update.json` (`DEFAULT_MANIFEST_URL` trong lib/updater.js). **Không cần token.** Link payload trong manifest trỏ tới asset của đúng release đó. Env `METATOOLS_UPDATE_URL` dùng để đổi sang kênh khác (test, mirror).
- **Token chỉ là dự phòng, không bắt buộc:** nằm trong ô thu gọn ở Cài đặt → Cập nhật. App chỉ dùng token khi link manifest công khai trả 401/403/404 (ví dụ repo bị đổi lại thành private) **và** đã có token. Lúc đó app đọc `api.github.com/repos/.../releases/latest`, tải asset với `Accept: application/octet-stream`, và khi bị 302 sang S3 thì **bỏ header Authorization** (`ghGet`). Token cất bằng safeStorage giống token của nick Git, có thể chọn "Dùng token của nick …". Token không ghi log, không hiện lại, chỉ gửi tới api.github.com. Repo công khai thì không bao giờ dùng tới token.
- **Kiểm tra trước khi cài:** sha256 trong manifest (bắt buộc), kích thước, file đúng dạng asar có main.js, package.json đúng tên `metatools` và đúng version. Sai một điểm thì xoá file, không cài.
- **Quay về bản cũ (lib/boot.js):**
  - Bản mới chạy ở chế độ thử. Sau `did-finish-load` 10 giây không lỗi thì `markGood`.
  - Nếu lúc nạp ném lỗi hoặc có uncaughtException trong khi thử, app ghi crash và relaunch.
  - Nếu 2 lần mở mà chưa xác nhận thì về bản tốt trước đó hoặc code gốc. Bản lỗi bị ghi vào `bad` và không được gợi ý lại.
  - sha256 được kiểm lại mỗi lần mở. Bộ cài đầy đủ mới hơn hoặc bằng payload thì code gốc thắng.
- **Giới hạn:** payload chỉ thay JS/UI/asset. Nếu đổi Electron hoặc cần bootstrap mới (`updateMinShell` trong package.json, hiện là 2.3.0), app báo "cần tải bản đầy đủ" và mở link zip. Bản 2.2 trở về trước phải cài tay 2.3.0 một lần.
- **CI (release.yml):** job `payload` (ubuntu) đóng gói giống các bản kia, lấy `resources/app.asar` làm `MetaTools-payload-<ver>.asar`, chạy `scripts/make-update-manifest.js` để tạo `metatools-update.json`, rồi đính cả hai vào **release của chính tag đó** trong repo này, cùng chỗ với 3 file zip. Không còn job đẩy sang repo khác.

### Sếp cần làm
1. Chuyển repo `TomNg197/Tom-Multitask-Tools` sang Public (sếp đã định làm).
2. Đẩy tag `v2.3.0`, tải zip 2.3.0 cài tay **lần cuối**.
3. Bản sau: tăng `version` trong package.json, viết RELEASE_NOTES.md (phần trước mục "Tải về" là ghi chú hiện trong app), đẩy tag. Chờ Actions xong là app tự thấy bản mới. Khi đổi Electron hoặc sửa bootstrap.js/lib/boot.js theo cách không tương thích thì tăng `updateMinShell`.
- Không cần tạo token, secret hay biến nào.

### Ưu / nhược
- **Ưu:** không token, không secret trong app, repo hay CI (CI dùng GITHUB_TOKEN mặc định). Đơn giản: đẩy tag là xong. Không đụng chữ ký Mac. Không thêm thư viện nào. Có trial-run + tự quay về bản cũ.
- **Nhược / rủi ro:**
  - **Ai push được tag lên repo (hoặc chiếm được tài khoản GitHub của sếp) thì đẩy được code vào app.** sha256 nằm cùng chỗ với payload nên chỉ chống file hỏng hoặc tải thiếu, không chống người cố ý. Nên bật 2FA và bảo vệ tag `v*`. Bước sau có thể ký manifest bằng ed25519.
  - Repo công khai thì ai cũng xem được code và tải được app. Trong code hiện không có khoá hay token. Từ giờ **đừng commit secret nào** vào repo, kể cả lịch sử cũ: nên rà lịch sử git trước khi chuyển sang Public.
  - "latest" của GitHub bỏ qua draft và pre-release. Muốn phát thử cho riêng mình thì dùng pre-release, app sẽ không thấy.
  - Mac/Windows thật **chưa test** (pod chỉ có Linux). Nên thử một vòng 2.3.0 → 2.3.1 trên máy sếp.

## Chạy test trên pod
`METATOOLS_USERDATA=/tmp/mt2ud METATOOLS_SELFTEST=/tmp/mt2shots METATOOLS_GIT_TEST=1 ~/workspace/tools/elx.sh ~/workspace/tools/MetaTools2`
- elx.sh dùng thư viện ở ~/.local/electronlibs (lấy bằng tools/debfetch.py) và Xvfb-buu (đã vá đường dẫn xkbcomp sang /tmp/xbn).
- Font cấu hình ở fonts-buu.conf.
- Unit test Git: `node test/git.test.js` (17/17).
- Updater: `node test/update.test.js` (64/64), e2e trong Electron thật: `node test/update.e2e.js` (37/37). Bài e2e chạy app 5 lần: A tải 2.3.1, B chạy payload, C payload 2.3.2 lỗi, D tự quay về, G dự phòng token khi kênh trả 404, với API giả (test/fake-update-server.js). Lần G thử các ca: không có token, token sai, dán token, dùng token của nick, và 302 sang host khác không mang theo token. Đặt `E2E_OUT=<thư mục>` để giữ ảnh/log, `E2E_CMD=<script>` để chạy bản đã đóng gói.

## Build lại
`npx @electron/packager . MetaTools --platform=win32 --arch=x64 --out=dist --asar --ignore='^/test' --ignore='^/dist' ...`
Bản darwin thêm `--arch=arm64,x64 --icon=assets/icon.icns --app-bundle-id=vn.metax.metatools`, sau đó ký `rcodesign sign MetaTools.app`.

## 2.7.0 (26/10)
- Số tin + báo tin riêng từng app (Slack/Gmail/Trello/Discord) mỗi hồ sơ: `unread[pid][kind]`, event có `k`, `badgeTable()` gửi UI; `notifyOn(p, kind)` + `p.notifyApps`.
- Gmail đọc feed Atom (`/mail/u/<gmail>/feed/atom`) bằng `session.fetch` của hồ sơ, mỗi 60 s; lần đầu chỉ ghi nhớ, không báo dồn.
- Bảng Hồ sơ: `app:peek` chụp ảnh web view → UI hiện `#frozen` → gỡ view; đóng thì gắn lại (không đổi bounds).
- Link lạ → tab `web` của hồ sơ (routeLink); forms.gle/goo.gl coi là Google.
- Test: `METATOOLS_27_SELFTEST=<dir> METATOOLS_GMAIL_FEED=http://127.0.0.1:39177/{gmail} METATOOLS_GMAIL_POLL_MS=3600000 elx.sh .` → 19/19; selftest 32/32; IME 8/8; unit 64/64 + projsync 7/7.
- Chưa test được trên máy thật: feed Gmail với tài khoản Google thật, Trello có bắn Notification hay không (phải bật thông báo desktop trong Trello).

## 2.7.1 (26/10) — đỡ RAM (sếp: 1,4 GB / 11 tiến trình)
- `sleepIdle()` mỗi 60 s: view không hiện quá `settings.sleepMin` phút (mặc định 10, 0 = tắt), không `notifyOn` (Google luôn ngủ được vì Gmail dùng feed), không `isCurrentlyAudible` → `wc.close()`, nhớ URL trong `slept[pid][kind]`; `ensureView` mở lại đúng URL. `lastSeen` cập nhật trong `layout()` + `ensureView`.
- `notifyOn` mặc định: Slack + Gmail (nếu có Gmail); Trello/Discord phải tick.
- selftest-27 25/25 (thêm 6 bài ngủ app + mặc định).

## 3.0
Làm theo bản mẫu đã duyệt (`~/workspace/tools/TomMultitask3_proto/index.html`). Bước 1 (khung mới) + bước 2 (trình duyệt có tab + tách cửa sổ) + bước 3 (Git một nút, Dự án kanban) + bước 4 (két sắt mã hoá + khoá app) đã xong, commit ở máy, **chưa push, chưa tag**.

### 3.0.2 (menu Dán của Google Docs) — 04/12
Lỗi: trong tab Trình duyệt, menu Chỉnh sửa / chuột phải → Dán của Docs/Sheets/Slides hiện hộp thoại "Cho phép sao chép, cắt và dán? … cài đặt tiện ích dành cho Google Chrome". **Nguyên nhân (đọc mã JS của Docs/Sheets):** lệnh Dán từ menu chỉ chạy khi `document.queryCommandSupported('paste')` = true (cờ `docs-erpep` = true) hoặc có tiện ích Docs Offline với quyền clipboardRead (`window._docs_chrome_extension_exists`); không thì bắn sự kiện mở hộp thoại tiện ích. Electron tắt `execCommand('paste')` mặc định → false. Không phải do UA / userAgentData (Docs nhận Chrome qua chuỗi UA, đã đúng sau cleanUA). Cắt / Sao chép đi đường `queryCommandSupported('copy')` nên vốn đã chạy (đã thử Sao chép trên Sheet mẫu công khai → clipboard có chữ).
**Sửa:** `lib/webclip.js` — `WEB_PREFS = { enableDeprecatedPaste: true }` trải vào webPreferences của mọi view web (`ensureView`, nên cả cửa sổ tách) + popup cùng phiên (`popupInProfile`). Không mở thêm quyền: mọi trang vốn đã có `clipboard-read` từ setupSession. Link Chrome Web Store (`isWebStore`) → `routeLink` / `will-navigate` chặn, hiện hộp báo ngắn (`WEBSTORE_NOTE`, 3 giây một lần).
**Test (pod, 04/12):** unit git 30/30, update 64/64, projsync 7/7, gitacc 21/21, browser 8/8, vault 44/44, **webclip 5/5 (mới)**; selftest 39/39, selftest-28 19/19, **selftest-30 73/73 (+2: execCommand paste trong tab tách, link Web Store bị chặn)**, selftest-31 37/37, selftest-32 58/58, selftest-33 40/40. Trang Google thật (Sheet mẫu công khai, chỉ xem): `queryCommandSupported('paste')` false → true, menu Sao chép vẫn chép đúng ô. Dán bằng menu trên trang Google thật CHƯA thử được (không có tài liệu công khai cho sửa mà không đăng nhập; Dán bị mờ ở chế độ chỉ xem) — sếp thử trên file thật.

### 3.0.1 (unslop) — 02/12
Sửa theo bản đánh giá `.unslop-anything/visits/2026-12-02-0949-main.md` (sếp đã duyệt): zoom 200% (main nhân RAIL/TOPBAR/WEBBAR/TABSTRIP/POPBAR với zoom của khung, đặt lại khi zoom đổi, vẫn không gỡ/gắn lại view), nút cam–hồng chữ tối, icon nét cho Hộp thư/Git/Dự án/Cài đặt, "Xoá danh sách" vào menu "…" + theo bộ lọc + Hoàn tác (`feed:clear` trả tin đã xoá, `feed:restore`), số tin đổi giữ focus + cuộn, tên cho công tắc / ô nhập, tab trình duyệt dùng phím + Ctrl(+Shift)+Tab, hộp thoại giữ focus + Esc + trả focus, màu trạng thái sáng đậm hơn, lỗi form hiện trong form (`.ferr`), Hộp thư lưu `userData/inbox.json` (200 tin, safeStorage; không vào config/két), danh sách Hộp thư dạng dòng, bỏ ✦/👋/glow/chấm màu, prefers-reduced-motion.
**Test (pod, 02/12):** unit git 30/30, update 64/64, projsync 7/7, gitacc 21/21, browser 8/8, vault 44/44; selftest 39/39, selftest-28 19/19, selftest-30 71/71, selftest-31 37/37, selftest-32 58/58 (43 + 15; đọc lỗi trong form thay cho toast), selftest-ime 8/8, **selftest-33 40/40 (mới)** (`METATOOLS_USERDATA=<tmp> METATOOLS_GIT_TEST=1 METATOOLS_NO_TRAY=1 METATOOLS_33_SELFTEST=<dir> elx.sh .`). Detector unslop: 25 → 0. Ảnh: `~/workspace/tools/TomMultitask3_shots/unslop_after/` (+ compare_*.jpg).

### Bước 1 — khung mới
- **Cột trái = dịch vụ**: Hộp thư, Slack, Discord, Trình duyệt, Trello, Teams (chỉ hiện khi có hồ sơ bật Teams), Git, Dự án; Cài đặt ở đáy. Số tin từng dịch vụ = cộng mọi hồ sơ (Gmail tính vào Trình duyệt). Kích thước khung: RAIL 76, TOPBAR 44, WEBBAR 40, TABSTRIP 36 (main.js khớp với `--rail-w/--top-h/--bar-h/--tabs-h` trong style.css).
- **Đổi tài khoản** ở góc trên trái (kiểu Gmail): mỗi dòng hồ sơ có số tin từng dịch vụ ("Slack 2 · Trello 3"), Ctrl/Cmd+1…9, "Thêm hồ sơ", "Quản lý hồ sơ". Trong một dịch vụ web có dải hồ sơ (pill) để đổi tài khoản cho đúng dịch vụ đó. Ctrl/Cmd+1…9 bấm trong trang web cũng đổi được (main chặn ở `before-input-event`, gửi `ui:key`).
- **Hộp thư chung**: lấy từ `events` (thông báo trang + feed Gmail), lọc theo dịch vụ / hồ sơ, bấm tin → mở đúng dịch vụ của đúng hồ sơ (Gmail → tab Gmail trong Trình duyệt), "Đánh dấu đã đọc" theo bộ lọc.
- **Hộp lệnh Ctrl/Cmd+K**: tìm không dấu ("cai dat thong bao"), chữ theo thứ tự cũng khớp; hồ sơ × dịch vụ, hồ sơ, dự án, "Đẩy Git · <dự án>" (chạy Pull + Push → bảng xác nhận), mục Cài đặt, sáng/tối, tab mới, kiểm tra cập nhật. Trong trang Slack/Discord, Ctrl+K vẫn là phím của trang (không chiếm).
- **Cài đặt chia mục**: Hồ sơ (danh sách + form sửa: Slack, Discord, Trình duyệt = Gmail + trang mở sẵn, Trello, Teams bật/tắt + link, cặp nick Git, logo, màu; xuất/nhập), Thông báo (bảng hồ sơ × dịch vụ, `prof:notify`), Hiệu năng (ngủ app, chạy khi mở máy, thoát), Giao diện (Theo máy/Sáng/Tối → `nativeTheme.themeSource`), Phím tắt, Cập nhật (thẻ cập nhật cũ giữ nguyên id).
- **Lớp đè lên trang web** (bảng đổi tài khoản, hộp lệnh, hộp thoại, menu tab): dùng lại cơ chế 2.7.0 `app:peek` (chụp ảnh trang, gỡ view, gắn lại đúng kích thước) → không co giãn trang, không mất con trỏ (UniKey).
- **Teams**: dịch vụ tuỳ chọn từng hồ sơ (`p.teams`, `p.teamsUrl`, mặc định https://teams.microsoft.com/v2/), có số tin (tiêu đề "(n)") + báo tin; đăng nhập Microsoft là popup cùng phiên.

### Bước 2 — Trình duyệt có tab + tách cửa sổ
- `lib/browser.js` (thuần node, có test): tab mặc định Drive + Gmail ghim (đúng tài khoản Google của hồ sơ qua authuser), thêm trang mở sẵn của hồ sơ; lưu ở `config.browser[pid] = { tabs, active }`; thanh địa chỉ nhận link / tên miền trơn / từ khoá (tìm Google).
- View của tab: `views[pid]['tab:<id>']`, cùng partition `persist:p-<id>` như tab Google cũ → **không phải đăng nhập lại**. Link Google/web từ Slack/Discord… mở thành tab (tab cùng link thì chọn lại). Ctrl/Cmd+T/W/L trong tab. Kéo thả để đổi thứ tự, chuột giữa đóng, chuột phải: tách / ghim / đóng.
- **Tách cửa sổ** (`popOut`): gỡ view khỏi cửa sổ chính, gắn vào BrowserWindow mới (cùng webContents → trang không tải lại, chữ đang gõ còn nguyên). Đầu cửa sổ là `ui/popout.html` (preload-pop.js, IPC `pop:call` chỉ điều khiển đúng view của cửa sổ đó). Đóng cửa sổ → `close` gỡ view ra TRƯỚC khi cửa sổ huỷ → view về cửa sổ chính. Vị trí nhớ ở `config.popouts['pid|slot']` (và theo dịch vụ), cửa sổ lọt ra ngoài màn hình thì về giữa.
- Cửa sổ tách vẫn: đếm tin, báo tin (bấm thông báo → đưa cửa sổ đó lên), dịch (bản dịch hiện ở dải dưới chính cửa sổ đó, trang co lại), menu chuột phải, chuyển link; **không bao giờ ngủ**.
- Kéo tab ra ngoài cửa sổ = tách ngay chỗ thả (dựa vào toạ độ `dragend`; máy nào Chromium báo toạ độ 0 thì dùng chuột phải → Tách).

### Dữ liệu cũ
- `lib/store.js`: thêm `browser`, `popouts`, `schema: 3`, `settings.theme`; không xoá trường nào, `version: 2` giữ nguyên (quay về 2.8 vẫn đọc được). Hồ sơ nhập từ file cũng được tạo tab mặc định. Thư mục userData vẫn "MetaTools", id hồ sơ + partition giữ nguyên.
- Tên tab cũ `google`/`web` (UI, `app:show`, `app:nav`) tự hiểu là `browser`. Khoá số tin Gmail vẫn là `google`.

### Test (pod, 01/12)
- Unit: git 24/24, update 64/64, projsync 7/7, browser 8/8 (`npm test`).
- `METATOOLS_30_SELFTEST=<dir> METATOOLS_GMAIL_FEED=http://127.0.0.1:39178/feed/{gmail} METATOOLS_GMAIL_POLL_MS=3600000 elx.sh .` → kiểm khung mới + trình duyệt + tách cửa sổ, ảnh ghép bằng `/usr/bin/python3 test/compose30.py <dir> <đích>`.
- Selftest cũ đã sửa theo giao diện mới (giữ ý kiểm): selftest, selftest-ui, selftest-27, selftest-28, selftest-ime, selftest-update, update.e2e.
- Test giao diện: selftest-30 71/71 (01/12 21:30). Trên pod phải chạy Electron với --disable-dev-shm-usage (đã thêm vào elx.sh): /dev/shm chỉ 64 MB, thiếu cờ thì trang Slack/Teams thật báo ERR_INSUFFICIENT_RESOURCES và renderer UI sập.

### Bước 3 — Git một nút + Dự án kanban (01/12)
**Git (theo quyết định của sếp):**
- **Một nick kéo chung** cho mọi hồ sơ (nick của sếp), chọn một lần ở **Cài đặt › Git** (mục mới: nick kéo chung + danh sách mọi nick, Thêm / Kiểm tra / Sửa). **Mỗi hồ sơ một nick đẩy**, chọn ở Cài đặt › Hồ sơ › mục Git (không cho chọn trùng nick kéo). Không có nick / email nào viết cứng trong code hay test.
- Luồng giữ nguyên: kéo repo nguồn bằng nick kéo → đẩy 1 commit snapshot sang repo đích KHÁC bằng nick đẩy của hồ sơ, đứng tên nick đẩy; vẫn chặn dấu vết nguồn (tên / email / repo / mã commit) và lưu lịch sử đẩy.
- `lib/gitacc.js` (thuần node, có test): `migrate(cfg)` chuyển dữ liệu 2.8, `resolve(cfg, pair)` chọn nick cho dự án (kéo = nick chung, đẩy = nick của hồ sơ; dự án mồ côi dùng nick đích cũ của chính nó), lỗi tiếng Việt; `usage()` chặn xoá nick đang dùng.
- **Chuyển dữ liệu** (chạy khi mở config, chạy lại không đổi gì): `settings.gitPullAcc` = srcAcc của hồ sơ ĐẦU TIÊN có cặp nick (không có thì của dự án đầu tiên); mỗi hồ sơ `gitPush` = dstAcc của cặp nick cũ; hồ sơ nào kéo bằng nick KHÁC → ghi vào `settings.legacyPullAccs` [{profileId, profileName, accId}] + ghi chú một lần ở Cài đặt › Git ("Đã hiểu" → `legacyPullSeen`). Không xoá trường nào: `profile.gitPair`, `pair.srcAcc/dstAcc` giữ nguyên và vẫn được cập nhật theo nick mới (quay về 2.8 vẫn chạy). Xuất hồ sơ có thêm `gitPullAcc`; nhập hồ sơ 2.8 thì cặp nick cũ → nick đẩy.
- **Màn Git**: tiêu đề + "⟳ Kéo mới tất cả"; dải "Nick kéo: X → Nick đẩy của hồ sơ <tên>: Y" + "Đổi" (ngăn bên phải chọn 2 nick); thẻ từng dự án: repo nguồn → đích (gọn owner/repo), luật nhánh, lần đẩy cuối, nhãn trạng thái (**n commit chưa đẩy / Đã khớp / Đích mới hơn / lỗi**), nút **⇪ Đẩy** (chính), Lịch sử, Kéo, Sửa; thẻ "＋ Thêm dự án"; Nhật ký thu gọn ở dưới.
- "Kéo" = `G.status()` mới trong lib/git.js: tải nguồn + đích, so cây thư mục (khớp), nhánh đích có commit khác commit app đẩy lần cuối (đích mới hơn), đếm commit nguồn từ lần đẩy cuối (`rev-list --count`). Không tạo commit, không ghi gì lên đích. "Kéo mới tất cả" = một việc Git chạy lần lượt mọi dự án của hồ sơ, dự án lỗi không chặn dự án sau.
- **Ngăn Đẩy** (bên phải): mở ngay ("Đang kéo code nguồn và chuẩn bị commit…" + bước đang chạy) → danh sách file thay đổi (git diff snapshot vs nhánh đích, + / − / ~), ô nội dung commit điền sẵn từ mẫu, nhãn kiểm dấu vết (kiểm khi gõ, có dấu vết thì khoá nút), nút "⇪ Đẩy lên <repo đích>" → thanh chạy → đóng ngăn + toast. Lỗi hiện ngay trong ngăn bằng tiếng Việt dễ hiểu (`G.friendly`: sai token, thiếu quyền ghi, không tìm thấy repo, mất mạng, nhánh được bảo vệ), có "Thử lại" / "Chuẩn bị lại". Lịch sử = ngăn bên phải, mỗi lần đẩy có nút Copy nội dung.
- Ctrl/Cmd+K "Đẩy Git · <dự án>" mở thẳng ngăn Đẩy của dự án đó.
- Lệnh cũ `git:saveProfilePair` vẫn còn (đặt nick kéo chung + nick đẩy của hồ sơ) cho test/lệnh cũ.

**Dự án kanban:**
- 4 cột **Chưa làm / Đang làm / Chờ duyệt / Xong** ↔ trạng thái đã lưu: `todo` (mới) + `paused` cũ (hiện nhãn "Tạm dừng" trong cột Chưa làm) / `doing` / `waiting` (2.x gọi "Chờ") / `done`. Không đổi giá trị cũ nào trong dữ liệu; kéo thẻ sang cột nào thì ghi trạng thái chính của cột đó, thả lại đúng cột thì không đổi gì. Dự án mới mặc định `todo`.
- Thẻ: tên, hạn chót (đỏ "trễ" nếu quá hạn mà chưa xong; dự án Xong chỉ hiện ngày), người phụ trách, avatar hồ sơ, thanh tiến độ, số việc xong.
- Kéo thả giữa cột → `proj:patch` (sang Xong thì progress = 100) → lưu + **tự đồng bộ** (`projSyncSoon`, 1,5 giây sau lần sửa cuối, chỉ khi đã cài repo đồng bộ; đang đồng bộ thì xếp hàng chạy lại). Đồng bộ gửi bản chụp rồi gộp lại với dữ liệu hiện tại → sửa trong lúc đang đồng bộ không bị mất.
- Bấm thẻ → ngăn chi tiết: trạng thái, hạn chót, việc cần làm (tick lưu ngay, thêm việc bằng Enter), ghi chú (tự lưu), link, "Mở nhanh" Slack / Trello / Git của từng hồ sơ gắn với dự án, "Sửa đầy đủ…" (form cũ). Ctrl+K "Dự án · …" mở ngăn này.
- Sửa lỗi cũ: tính "trễ / hôm nay / còn n ngày" theo ngày (trước đây hạn hôm qua vẫn hiện "hôm nay").

**Test (pod, 01/12):**
- Unit `npm test`: git 30/30 (thêm status khớp / chưa đẩy / đích mới hơn + lỗi tiếng Việt), update 64/64, projsync 7/7, **gitacc 21/21 (mới: chuyển dữ liệu + chọn nick)**, browser 8/8.
- `METATOOLS_USERDATA=<tmp> METATOOLS_GIT_TEST=1 METATOOLS_NO_TRAY=1 METATOOLS_31_SELFTEST=<dir> METATOOLS_SHOTS=<thư mục ảnh> elx.sh .` → **selftest-31 37/37**: chuyển dữ liệu, Cài đặt › Git + ghi chú một lần, form hồ sơ chọn nick đẩy, màn Git, Kéo mới tất cả, ngăn Đẩy (file + ô commit + chặn dấu vết + đẩy thật vào repo giả), Lịch sử, Ctrl+K, lỗi tiếng Việt, kanban kéo thả + lưu + đồng bộ, ngăn chi tiết tick việc / ghi chú / thêm việc / đổi trạng thái / Mở nhanh. Chỉ dùng repo giả trên máy, không đụng GitHub.
- selftest-30 71/71, selftest-28 19/19, selftest 39/39 (sửa theo giao diện mới: ngăn Đẩy thay bảng xác nhận, Cài đặt có mục Git).
- Ảnh: `~/workspace/tools/TomMultitask3_shots/3x_*.png` (Git sáng/tối, ngăn Đẩy sáng/tối, Lịch sử, Cài đặt › Git, kanban sáng/tối, ngăn dự án sáng/tối).

### Bước 4 — Két sắt (mã hoá) + khoá app (01/12)
**Khoá app (theo quyết định của sếp):**
- Khoá bằng **mật khẩu chính**. Máy chỉ cất `kcv` (mã kiểm mật khẩu) + salt + thông số scrypt ở `config.settings.vault`; **không cất mật khẩu, không cất khoá** — trừ khi bật:
  - **"Ghi nhớ trên máy này"** (Windows: DPAPI, Mac: Keychain, Linux: chỉ khi có keyring thật): khoá cất bằng `safeStorage` (`secrets.json` › `__vaultKey`) → mở app không hỏi mật khẩu. Tự khoá / khoá tay vẫn phải nhập mật khẩu (hoặc Touch ID).
  - **Touch ID** (Mac, `systemPreferences.canPromptTouchID()`): bật sau khi đã mở khoá bằng mật khẩu; khoá cất bằng safeStorage (`__vaultTouch`), chỉ lấy ra sau `promptTouchID`. Mở app trên Mac thì hỏi Touch ID luôn; có nút "Mở bằng Touch ID" ở màn khoá. Windows Hello chưa làm (sếp chốt chưa cần).
- **Tự khoá** sau N phút không dùng máy (Cài đặt › Két sắt, mặc định 30, 0 = không) theo `powerMonitor.getSystemIdleTime()`; khoá luôn khi máy khoá màn hình / ngủ. **Khoá tay**: Ctrl/Cmd+Shift+L (trong khung app, trong trang web, cả cửa sổ tách ra), Ctrl+K "Khoá app", menu khay "Khoá app", nút "Khoá ngay".
- **Đang khoá**: mọi trang web gỡ khỏi cửa sổ (không huỷ, mở khoá là gắn lại, không tải lại), cửa sổ tách ra bị ẩn (không đóng), giao diện xoá nội dung đã vẽ + che khung app, main chặn mọi lệnh của giao diện trừ mở khoá (`LOCK_FREE`), `app:state` không trả hồ sơ / dự án, khay không hiện tên hồ sơ, **thông báo chỉ hiện "Tom Multitask — Có tin mới (Slack). Mở khoá để xem."** (không tên hồ sơ, người gửi, nội dung). Slack/Gmail… vẫn chạy ngầm để nhận tin.
- Sai mật khẩu 5 lần → chờ 15 giây, tăng dần tới 5 phút. "Quên mật khẩu chính?" ở màn khoá: hỏi 2 lần rồi **xoá mọi phiên đăng nhập + token + SSH key trên máy** để mở app (không thì khoá vô nghĩa); hồ sơ, dự án giữ nguyên.
- **Người dùng cũ (2.8 / 3.0 bước 1–3)**: két TẮT, app chạy như cũ, không khoá. Chỉ có gợi ý nhẹ ở đầu Cài đặt › Hồ sơ ("Xem" / "Để sau") + nhãn "mới" ở mục Két sắt.

**Két sắt (`lib/vault.js`, thuần node, chỉ dùng crypto + zlib):**
- Khoá: `scrypt(mật khẩu NFC, salt 16 byte, N=2^16, r=8, p=1)` → 64 byte = 32 byte AES-256-GCM + 32 byte HMAC-SHA256 (kcv + phát hiện thay đổi). ~0,8 s / lần trên pod, RAM 64 MB.
- File `tom-multitask.vault` (JSON 1 dòng): `{v:1, app, kdf:{name:'scrypt',N,r,p}, salt, cipher:'aes-256-gcm', z:'gzip', iv (12 byte ngẫu nhiên mỗi lần), kcv, tag, ct}`; `ct` = AES-GCM(gzip(JSON nội dung)), AAD = phần đầu → sửa salt / iv / kdf / ct đều bị phát hiện. Sai mật khẩu và file bị sửa báo lỗi khác nhau. `v` lớn hơn bản app → "cập nhật app rồi khôi phục". scrypt N chỉ nhận 2^14…2^20 (không cho hạ độ khó, không cho file lạ ăn hết RAM).
- **Nội dung**: toàn bộ config (hồ sơ, cài đặt, nick Git, dự án, dự án Git, tab trình duyệt…; bỏ `updateCheckedAt`), token của mọi nick + token cập nhật (bản rõ, chỉ nằm trong file đã mã hoá; về máy mới thì cất lại bằng safeStorage của máy đó), file SSH key, **cookie mọi hồ sơ** (`session.cookies.get({})` của `persist:p-<id>`, giữ httpOnly / secure / sameSite / hạn / hostOnly, **cả cookie phiên**). localStorage chưa làm.
- **Đổi mật khẩu**: salt + khoá mới, ghi nhớ / Touch ID cập nhật theo, lần sao lưu sau mã hoá bằng mật khẩu mới.

**Sao lưu lên repo Git riêng (`lib/vaultgit.js`):**
- Cài ở Cài đặt › Két sắt: link repo (ô trống, link của sếp chỉ là chữ gợi ý — **không viết cứng**), nick Git (token hoặc SSH key, cùng cách đăng nhập với đồng bộ dự án), nhánh. Nick đang dùng cho két không xoá được.
- Repo chỉ bao giờ có `tom-multitask.vault` + `README.md` (chặn file lạ, chặn đẩy thứ không phải file két đã mã hoá). Commit `vault update <ngày giờ UTC>`, đứng tên nick đã chọn. Bị từ chối vì máy khác vừa đẩy → tải lại, thử lại (tối đa 3 lần).
- Khi nào: "Sao lưu ngay"; khi **khoá app**; khi **thoát app** (`before-quit`, tối đa 20 giây); **mỗi X giờ** (mặc định 6, chọn 1/3/6/12/24/không). Tự động thì chỉ đẩy khi nội dung đổi (so HMAC, không cất bản rõ).

**Khôi phục (máy mới):** màn chào (chưa có hồ sơ) có "Khôi phục từ két sắt" → link repo + username + token (chỉ dùng để tải, không lưu; hoặc chọn nick có sẵn) + nhánh + mật khẩu chính → tải về, giải mã, ghi config, cất lại token (safeStorage máy mới), ghi SSH key vào `userData/keys` (quyền 600 / ACL Windows), **nạp cookie vào đúng phân vùng từng hồ sơ** (`cookies.set`, url dựng từ domain + secure + path; cookie hostOnly / `__Host-` không truyền domain; SameSite=None không secure → Lax), rồi nạp lại cửa sổ + chạy ngầm app báo tin. Ghi nhớ / Touch ID tắt trên máy mới. Cài đặt › Két sắt › "Khôi phục…" làm được trên máy đang có dữ liệu (ghi đè, có cảnh báo).

**Test (pod, 01/12):**
- Unit `npm test`: git 30/30, update 64/64, projsync 7/7, gitacc 21/21, browser 8/8, **vault 44/44 (mới: đúng/sai mật khẩu, sửa ct / tag / iv / salt, hạ N, file lạ, thiếu trường, định dạng mới hơn, đổi mật khẩu, cookie → url, đẩy / tải qua repo giả, chỉ 2 file, không lộ bản rõ, chặn file lạ)**.
- `test/run-32.sh [thư mục ảnh]` → **selftest-32 58/58** (2 lượt, mỗi lượt 1 Electron): lượt 1 (43/43) người dùng cũ không bị khoá + gợi ý, đặt mật khẩu (không khớp / quá ngắn / đúng), mật khẩu không nằm trên đĩa, cài repo, khoá Ctrl+Shift+L (khung app + trong trang web) / Ctrl+K / tự khoá (`METATOOLS_LOCK_UNIT_MS=1000` → "phút" = giây), trang gỡ ra nhưng không huỷ, cửa sổ tách bị ẩn rồi hiện lại, lệnh bị chặn, thông báo không lộ nội dung, sai + đúng mật khẩu, sao lưu → repo chỉ có file mã hoá (quét mọi object git không thấy token / cookie / tên hồ sơ / gmail / mật khẩu), khoá mà không đổi gì thì không commit, ghi nhớ bật / tắt, đổi mật khẩu (sai mật khẩu cũ bị chặn; file mới chỉ mở bằng mật khẩu mới), **thoát app = sao lưu lần cuối**. Lượt 2 (15/15) userData mới tinh: màn chào → sai mật khẩu → repo không có → đúng → 3 hồ sơ (cả hồ sơ thêm ngay trước khi thoát), nick + token, cookie từng phân vùng (httpOnly / secure / SameSite / hạn / hostOnly / cookie phiên / cookie tên miền), không lẫn hồ sơ, khoá + mở trên máy mới, sao lưu từ máy mới.
- selftest-31 37/37, selftest-30 71/71 (sửa: Cài đặt có thêm mục Két sắt), selftest-28 19/19, selftest 39/39.
- Ảnh: `~/workspace/tools/TomMultitask3_shots/4x_*.png` (màn khoá sáng/tối + sai mật khẩu, Cài đặt › Két sắt chưa bật / đang bật sáng / tối, màn chào khôi phục, hộp khôi phục sáng/tối + sai mật khẩu, sau khi khôi phục).

**Rủi ro / chưa kiểm được:**
- **Touch ID (Mac) và "Ghi nhớ" bằng DPAPI (Windows) chưa chạy thật** — pod là Linux, test dùng kho giả của `METATOOLS_GIT_TEST`. Cần sếp thử trên Mac + Windows: bật ghi nhớ → tắt hẳn app → mở lại không hỏi; bật Touch ID → khoá → mở bằng vân tay.
- Tự khoá dựa vào thời gian máy không dùng của hệ điều hành; Linux không có thông tin này thì không tự khoá (khoá tay vẫn được).
- **Quên mật khẩu chính = mất két.** Lộ cả file lẫn mật khẩu = lộ mọi tài khoản. Đổi mật khẩu không xoá các bản cũ trong lịch sử repo (vẫn mở được bằng mật khẩu cũ) — lộ mật khẩu cũ thì nên tạo repo két mới.
- Google / Microsoft có thể vẫn bắt đăng nhập lại trên máy mới (cookie gắn với thiết bị); localStorage / IndexedDB không mang theo (Slack, Discord thường vẫn giữ đăng nhập bằng cookie, chưa thử với tài khoản thật).
- Hai máy cùng dùng một repo két: bản sao lưu là bản chụp cả máy, máy đẩy sau cùng thắng (không gộp như đồng bộ dự án).
- Khoá chỉ che giao diện: dữ liệu trên máy (cookie Chromium, config) vẫn như trước, không mã hoá thêm; khoá nằm trong RAM khi app đã mở khoá một lần (để sao lưu lúc khoá / thoát).


## 11/12/2026 — 3.0.3: sửa dịch HTTP 302
- Ảnh sếp: 'Google Dịch đang không phản hồi (HTTP 302)'. Pod gọi 3 endpoint đều 200 → máy sếp bị Google chuyển hướng (sorry/captcha hoặc consent) hoặc proxy.
- lib/translate.js: nhận danh sách fetcher; báo lý do theo nơi bị chuyển tới / trang HTML trả về; webUrl() mở trang Google Dịch. main.js: fetcher qua session.fromPartition(hồ sơ).fetch (Electron: redirect 'manual' ném lỗi nên dùng follow + soi HTML), dự phòng Node https; nút 'Mở Google Dịch' (tr:open / trOpen) ở hộp dịch + dải dịch cửa sổ tách.
- Test: test/translate.test.js 5/5; Electron thật dịch được qua phiên; selftest 24/25 (1 lỗi có sẵn: pod không có Keychain).
