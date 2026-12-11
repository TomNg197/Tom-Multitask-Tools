## Tom Multitask 3.0.3

**Dịch (Ctrl/Cmd + Shift + E, chuột phải → Dịch) không còn báo "Google Dịch đang không phản hồi (HTTP 302)":**
- App gọi Google Dịch qua mạng của trình duyệt trong hồ sơ (đi qua proxy của máy và dùng cookie Google đã đăng nhập), chỉ khi không được mới gọi theo đường cũ.
- Nếu Google vẫn chặn, thông báo nói rõ lý do (bắt captcha vì mạng gửi nhiều yêu cầu, hoặc bắt đồng ý cookie) và có nút **Mở Google Dịch**: mở trang Google Dịch có sẵn đoạn chữ trong Trình duyệt của hồ sơ. Giải captcha ở đó một lần thì lần dịch sau trong app chạy lại bình thường.

## Tom Multitask 3.0.2

**Sao chép / Cắt / Dán bằng menu trong Google Docs, Trang tính, Trang trình bày:**
- Menu **Chỉnh sửa** và **chuột phải** của Google Docs/Sheets/Slides giờ **Cắt / Sao chép / Dán được ngay trong app** — không còn hộp thoại "Cho phép sao chép, cắt và dán?" bắt cài tiện ích Chrome. Phím Ctrl/Cmd + X / C / V vẫn như cũ. Dùng được cả ở tab tách ra cửa sổ riêng.
- Lỡ bấm link cài tiện ích Chrome (Chrome Web Store) trong trang Google: app không mở trang đó nữa mà báo một câu ngắn (app không cài được tiện ích Chrome, và không cần).

## Tom Multitask 3.0.1

**Dễ đọc, dễ dùng bằng bàn phím hơn — không đổi cách làm việc:**
- **Phóng to khung app (Ctrl/Cmd + =) không còn bị trang Slack/Trình duyệt đè lên** cột dịch vụ, dải hồ sơ, thanh địa chỉ và nút "Tách cửa sổ" (cả cửa sổ tách ra).
- Nút chính (⇪ Đẩy, + Dự án, Lưu…) giữ màu cam–hồng nhưng **chữ tối, đọc rõ**; màu trạng thái (đã khớp / chưa đẩy / lỗi, trễ hạn) ở giao diện sáng đậm hơn cho dễ đọc.
- **Hộp thư**: dạng danh sách gọn, tin chưa đọc có vạch cam–hồng bên trái; tin đã đọc không còn mờ. **"Xoá danh sách" chuyển vào nút "…"**, chỉ xoá các tin đang lọc và có **"Hoàn tác"**. Hộp thư **nhớ tin qua lần mở app sau** (200 tin, cất mã hoá trên máy).
- Số tin nhảy (Slack, Discord…) **không làm mất chỗ đang đọc / ô đang chọn** trong Hộp thư và cột trái.
- **Ctrl + Tab / Ctrl + Shift + Tab** đổi tab Trình duyệt; tab và ô chọn màu dùng được bằng phím (← →, Enter, Delete, Shift+F10).
- Hộp thoại (thêm nick Git, dự án, đồng bộ…) giữ con trỏ bên trong, Esc để đóng; **lỗi hiện ngay trong form** thay vì chỉ thoáng qua ở dưới đáy.
- Biểu tượng Hộp thư, Git, Dự án, Cài đặt thành nét đơn gọn; logo Slack/Discord/Trello/Teams giữ nguyên. Trình đọc màn hình đọc được tên mọi công tắc báo tin và ô nhập.

## Tom Multitask 3.0.0

**Giao diện mới:**
- **Cột trái là dịch vụ**: Hộp thư, Slack, Discord, Trình duyệt, Trello, Teams, Git, Dự án. Số tin trên mỗi dịch vụ cộng từ mọi hồ sơ.
- **Đổi tài khoản ở góc trên trái** (giống Gmail): xem nhanh mỗi hồ sơ có bao nhiêu tin ở đâu, bấm Ctrl/Cmd+1…9 để đổi. Trong Slack/Discord/… có dải hồ sơ để đổi tài khoản cho đúng dịch vụ đó.
- **Hộp thư chung**: tin mới của mọi hồ sơ, mọi dịch vụ ở một chỗ; lọc theo dịch vụ hoặc hồ sơ; bấm tin là mở đúng chỗ.
- **Ctrl/Cmd+K**: gõ không dấu để mở nhanh hồ sơ, dịch vụ, dự án, đẩy Git, cài đặt.
- **Sáng / tối**: Cài đặt → Giao diện (Theo máy / Sáng / Tối) hoặc nút ◐.
- **Cài đặt chia mục**: Hồ sơ, Thông báo (bật/tắt từng hồ sơ × dịch vụ), Hiệu năng, Giao diện, Phím tắt, Cập nhật.

**Trình duyệt có tab** (thay tab Drive/Gmail và tab Web cũ):
- Drive và Gmail ghim sẵn, đúng tài khoản Google của hồ sơ, không phải đăng nhập lại. Thêm tab, thanh địa chỉ, quay lại / đi tiếp; app nhớ các tab đang mở.
- Link Drive/Docs và link web trong Slack, Discord… mở thành tab ngay trong app.

**Tách cửa sổ:** nút "Tách cửa sổ" (hoặc kéo tab ra ngoài) đưa Slack, Drive, một tab bất kỳ… ra cửa sổ riêng mà trang không tải lại. Đóng cửa sổ đó là trang về lại app. App nhớ vị trí cửa sổ.

**Teams (tuỳ chọn):** bật trong Cài đặt → Hồ sơ cho hồ sơ cần dùng Microsoft Teams.

**Git một nút:**
- **Một nick kéo chung** cho mọi hồ sơ (Cài đặt → Git), **mỗi hồ sơ một nick đẩy** (Sửa hồ sơ). Cặp nick cũ tự chuyển sang.
- Mỗi dự án một thẻ: còn mấy commit chưa đẩy / đã khớp / đích mới hơn. Bấm **⇪ Đẩy** → ngăn bên phải hiện file thay đổi, ô gõ commit, kiểm dấu vết nguồn rồi đẩy. Lỗi báo bằng tiếng Việt dễ hiểu.
- **Kéo** chỉ kiểm tra trạng thái, không ghi lên repo đích.

**Dự án kéo-thả:** 4 cột Chưa làm / Đang làm / Chờ duyệt / Xong, quá hạn hiện đỏ. Bấm thẻ để xem checklist, ghi chú, mở nhanh Slack/Trello/Git.

**Két sắt + khoá app (tuỳ chọn, bật ở Cài đặt → Két sắt):**
- Mở app bằng mật khẩu chủ (Mac: Touch ID; Windows: "Ghi nhớ trên máy này"). Tự khoá khi không dùng, khoá tay Ctrl/Cmd+Shift+L.
- Cookie mọi hồ sơ + cài đặt + nick Git được mã hoá (AES-256) và sao lưu lên repo Git riêng của bạn. Máy mới: "Khôi phục từ két sắt" là có lại hết hồ sơ.
- Quên mật khẩu chủ thì không khôi phục được két sắt. Google/Microsoft có thể vẫn bắt đăng nhập lại ở máy mới.

Dữ liệu cũ (hồ sơ, phiên đăng nhập, nick Git, dự án, cài đặt) giữ nguyên.

## Tom Multitask 2.8.0

**Git theo dự án:**
- **Mỗi hồ sơ = 1 cặp nick** (nguồn → đích), chọn ở đầu tab Git. Đổi cặp nick thì mọi dự án của hồ sơ đổi theo.
- **Nhiều dự án trong 1 cặp nick:** mỗi dự án là 1 repo nguồn + 1 repo đích + quy tắc nhánh; Pull / Pull + Push từng dự án.
- **Tự gõ nội dung commit khi đẩy** (mẫu điền sẵn: `Cập nhật {branch} {date}`, {branch} = nhánh đích, {date} = ngày đẩy).
- **Không để lại dấu vết nguồn:** commit đứng tên nick đích; mẫu cũ có mã commit nguồn `{sha}` đã bỏ; nội dung có tên nick/email/repo/mã commit nguồn bị chặn trước khi đẩy.
- **Lịch sử đẩy từng dự án** (50 lần gần nhất), copy lại nội dung được.
- Cấu hình cũ tự chuyển, không mất cặp nào.

## Tom Multitask 2.7 (trước đây là MetaTools)

**Mới ở bản 2.7.1 (đỡ RAM):**
- **Ngủ app không dùng:** app web nào không mở quá 10 phút (Cài đặt → "Ngủ app không dùng sau", chọn 5 phút…1 giờ hoặc Không ngủ), không bật báo tin và không đang gọi/phát tiếng sẽ tắt hẳn; bấm vào lại thì mở lại đúng trang cũ (2–4 giây).
- **Mặc định chỉ Slack chạy ngầm:** Trello và Discord chỉ chạy ngầm khi tick báo tin trong Sửa hồ sơ (bản 2.7.0 tự bật khi hồ sơ có link). Gmail vẫn báo thư qua feed, gần như không tốn RAM.

**Mới ở bản 2.7.0:**
- **Thông báo riêng từng app của mỗi hồ sơ:** Slack, Gmail, Trello, Discord đều có số tin chưa đọc riêng: hiện trên nút tab của app, dưới tên hồ sơ trong bảng Hồ sơ (vd "Gmail 3 · Discord 1") và cộng vào icon app. Thông báo hệ điều hành ghi rõ "Hồ sơ · App · tiêu đề", bấm vào mở đúng hồ sơ và đúng app. Mở app nào thì số của app đó về 0.
- **Bật/tắt báo tin từng app:** Sửa hồ sơ → tick Slack / Gmail / Trello / Discord. App được bật sẽ chạy ngầm để nhận tin (tốn thêm RAM). Mặc định: Slack bật; Gmail/Trello/Discord bật nếu hồ sơ đã điền Gmail/link tương ứng.
- **Gmail không cần mở:** đếm thư chưa đọc và báo thư mới mỗi phút qua feed của Google bằng phiên đăng nhập của hồ sơ (phải đăng nhập Google trong tab Drive/Gmail một lần).
- **Bảng Hồ sơ trượt ra không làm trang co giãn nữa:** trang web giữ nguyên kích thước, bảng trượt đè lên trên.
- **Mọi link mở ngay trong app:** link trước đây bị đẩy ra trình duyệt (Google Form rút gọn forms.gle, web bất kỳ…) giờ mở trong tab **Web** mới của đúng hồ sơ, chung phiên đăng nhập. Cần ra trình duyệt ngoài thì bấm ↗.

**Bản 2.6.0:**
- **Tab Discord cho mỗi hồ sơ:** đăng nhập Discord riêng từng hồ sơ, chạy nền vẫn nhận tin, số tin chưa đọc cộng vào icon app. Sửa hồ sơ → ô Discord để mở sẵn một server/kênh. Link discord.gg / discord.com bấm từ tab khác tự mở vào tab Discord của đúng hồ sơ.
- **Nút Hồ sơ gọn:** cột trái chỉ còn nút Hồ sơ (ảnh hồ sơ đang mở + tổng tin chưa đọc), Dự án, Tin mới, Cài đặt. Di chuột vào Hồ sơ là bảng danh sách hồ sơ trượt ra bên phải. Phím tắt **Ctrl/Cmd + 1…9** chuyển nhanh hồ sơ.
- **Quản lý dự án:** thẻ dự án có trạng thái, hạn chót (trễ đỏ, sắp tới hạn vàng), người phụ trách, tiến độ %, checklist việc, ghi chú, link tài liệu, gắn với nhiều hồ sơ và nút mở nhanh Slack / Trello / Discord / Git của từng hồ sơ.
- **Đồng bộ dự án giữa các máy:** dự án lưu thành `projects.json` trong một repo Git riêng (nên private). Bấm **⟳ Đồng bộ** để kéo bản mới, gộp với máy này rồi đẩy lên; bấm ⚙ để chọn repo + nick Git. Hai máy sửa cùng dự án thì bản sửa sau cùng được giữ; dự án đã xoá không bị hồi sinh.

**Bản 2.5.0:**
- **Đổi tên thành Tom Multitask**, có logo mới (chồng cửa sổ trên nền cam–hồng) cho icon app, khay hệ thống và thông báo.
- **Giao diện đồng bộ với logo:** màu nhấn đổi từ tím sang cam–hồng, nút chính dùng dải màu của logo, màn hình chào và mục Cài đặt có logo.
- **Dữ liệu giữ nguyên:** hồ sơ, phiên đăng nhập và token vẫn nằm trong thư mục cũ `MetaTools`, nên không phải đăng nhập lại.
- Cập nhật trong app (từ 2.3 trở lên) thì đổi được tên, giao diện, icon cửa sổ và icon khay. **Icon của file exe/app và lối tắt trên Desktop/taskbar vẫn là icon cũ** cho tới khi tải bộ cài 2.5 mới (giải nén đè hoặc sang thư mục mới đều được, dữ liệu không mất).

**Bản 2.4.2:**
- **Logo cho từng hồ sơ:** Sửa hồ sơ → Logo → Chọn ảnh (app tự cắt vuông, thu nhỏ 128 px). Bấm "Bỏ logo" để quay về chữ viết tắt + màu.
- **Sửa nội dung commit trước khi push:** khung xác nhận có ô commit điền sẵn theo mẫu, sửa xong mới bấm Đẩy lên (code, nhánh, người đứng tên giữ nguyên).

**Bản 2.4.1:** cột tab chỉ còn **biểu tượng** (logo Slack, Drive, Trello, Git), không còn chữ, cột hẹp lại để khung nội dung rộng hơn. Rê chuột vào biểu tượng để xem tên.

Một app cho Mac và Windows gồm nhiều tài khoản Slack, mỗi tài khoản có Drive/Gmail riêng và các nick Git gắn kèm. Không cần trình duyệt, không có server riêng.

**Mới ở bản 2.4:**
- **Gõ tiếng Việt bằng UniKey ổn định hơn.** Trước đây mỗi lần số tin chưa đọc thay đổi, app gỡ rồi gắn lại khung Slack, làm ô soạn tin mất con trỏ giữa chừng nên UniKey bỏ dấu sai hoặc mất chữ. Lỗi này đã sửa.
- **Giao diện mới kiểu macOS 26:** cột bên mờ trong suốt (Mac, Windows 11), góc bo tròn, font hệ thống, nút dạng viên thuốc. Sáng/tối theo máy.
- **Tab dạng cột dọc:** chọn hồ sơ thì Slack, Drive/Gmail, Trello, Git hiện thành một cột ngay cạnh cột hồ sơ. Dùng được phím ↑/↓ và Enter.
- Có bản 2.3 rồi thì cập nhật ngay trong app (Cài đặt → Cập nhật).

**Từ bản 2.3:** **cập nhật ngay trong app**. App tự kiểm tra bản mới, tải về, kiểm tra mã sha256 rồi chỉ cần khởi động lại, không phải tải zip cài lại. Nếu bản mới lỗi khi mở, app tự quay về bản trước. (Bản 2.3 cần cài tay một lần.)

**Từ bản 2.2:** mỗi hồ sơ có thêm **tab Trello** riêng, đăng nhập Trello riêng theo hồ sơ. Bấm link Trello trong Slack thì link mở thẳng trong tab Trello của đúng hồ sơ đó. Trong Sửa hồ sơ có ô dán link bảng hoặc workspace để mở sẵn.

**Từ bản 2.1:** bôi đen chữ, chuột phải hoặc bấm Ctrl/Cmd+Shift+E để **dịch sang tiếng Anh/Việt**; có nút **Thay bằng bản dịch** khi đang soạn tin; chuột phải có đủ Cắt/Copy/Dán và gợi ý chính tả.

**Tải về**

| Máy | File |
|---|---|
| Windows 10/11 | `TomMultitask-Windows-x64.zip` |
| Mac chip Apple (M1/M2/M3/M4) | `TomMultitask-Mac-AppleChip.zip` |
| Mac chip Intel | `TomMultitask-Mac-Intel.zip` |

Lần đầu mở app sẽ có cảnh báo vì app chưa ký số chính thức:
- Windows: bấm **More info → Run anyway**.
- Mac: vào **System Settings → Privacy & Security → Open Anyway**, hoặc chạy `xattr -cr "/Applications/Tom Multitask.app"`.

Hướng dẫn đầy đủ nằm trong file `HUONG_DAN.md` (có sẵn trong file zip).
