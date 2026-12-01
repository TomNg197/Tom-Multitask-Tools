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
Làm theo bản mẫu đã duyệt (`~/workspace/tools/TomMultitask3_proto/index.html`). Bước 1 (khung mới) + bước 2 (trình duyệt có tab + tách cửa sổ) đã xong, commit ở máy, **chưa push, chưa tag**. Bước 3–4 (Git một nút, Dự án kanban, két mã hoá + khoá app) chưa làm.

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
