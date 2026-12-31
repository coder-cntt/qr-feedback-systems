# Hệ thống tiếp nhận ý kiến đóng góp qua QR

Ứng dụng tiếp nhận, quản lý và tra cứu ý kiến đóng góp. Người dùng gửi góp ý thông qua mã QR gắn với từng hòm thư; nhân viên quản trị xử lý góp ý, phản hồi và công khai các góp ý đã được giải quyết.

## 1. Công nghệ

- **Frontend và API:** Next.js 16, React 19, TypeScript, Tailwind CSS.
- **Backend và lưu trữ:** Google Apps Script và Google Sheets.
- **Cache:** Next.js Cache Components ở máy chủ, SWR ở trình duyệt.
- **Xác thực giữa máy chủ:** HMAC-SHA256, timestamp và nonce.
- **Phiên quản trị:** Cookie HttpOnly, chữ ký HMAC và thời hạn 8 giờ.
- **Triển khai:** Vercel hoặc nền tảng hỗ trợ Node.js.

> Trình duyệt chỉ giao tiếp với API Next.js. Không gọi trực tiếp Google Apps Script từ frontend và không đưa khóa bí mật vào biến môi trường `NEXT_PUBLIC_*`.

## 2. Chức năng chính

### Người gửi góp ý
- Xem các hòm thư đang hoạt động.
- Gửi ý kiến đóng góp qua biểu mẫu hoặc đường dẫn từ mã QR.
- Nhận mã `FeedbackID` để tra cứu tiến độ.
- Xem góp ý công khai theo từng hòm thư, kèm địa điểm. Tên đơn vị phụ trách mặc định hiện, ADMIN có thể ẩn trong Cài đặt.
- Tra cứu trạng thái xử lý bằng `FeedbackID`, dạng `SD330-BOX0001-000001-K7QM4XTP`. Tiền tố đổi được trong Cài đặt, mã đã cấp vẫn dùng được. Tám ký tự cuối là ngẫu nhiên để người khác không đoán được mã.
- Xem được nội dung và phản hồi khi góp ý đã `RESOLVED` hoặc `REJECTED`, kể cả khi không công khai. Khi đang xử lý, chỉ hiển thị mã, hòm thư, trạng thái và thời gian.
- Mã cũ không có đuôi ngẫu nhiên vẫn tra cứu được trạng thái, nhưng chỉ hiển thị nội dung và phản hồi khi góp ý đã `RESOLVED` và được công khai.

### Người xem góp ý công khai
- Xem danh sách góp ý đã được giải quyết và được đánh dấu công khai.
- Lọc theo hòm thư, tìm kiếm từ khóa và chuyển trang.
- Chỉ góp ý có trạng thái hiện tại `RESOLVED` và `IsPublic = TRUE` mới được hiển thị công khai.

### Khu vực quản trị
- Đăng nhập bằng tài khoản được cấp.
- Xem tổng quan và danh sách góp ý.
- Quản lý hòm thư.
- Gán hòm thư cho đơn vị; góp ý mới tự về đơn vị phụ trách.
- Kiến nghị góp ý vượt thẩm quyền lên phòng ban cấp trên.
- Theo dõi thời hạn xử lý và lịch sử chuyển xử lý.
- Cập nhật trạng thái, phản hồi và quản lý việc công khai góp ý.
- Quản lý đơn vị, tài khoản và cài đặt (chỉ ADMIN).
- **Công khai góp ý:** STAFF tự xem lại, che thông tin nhạy cảm rồi công khai góp ý của đơn vị mình. ADMIN có thể bật bước duyệt trong Cài đặt; khi đó STAFF chỉ đề nghị và mọi phản hồi mới của STAFF trên góp ý đang công khai phải duyệt lại.
- **Bản công khai riêng:** màn hình công khai hiện nguyên văn, cảnh báo cụm từ giống phiên hiệu, vị trí, số điện thoại, email, mã tra cứu và gợi ý bản thay bằng `[ẩn]`. Cán bộ dùng gợi ý hoặc tự sửa, rồi phải tích xác nhận mới đăng được. Trang công khai chỉ hiện và chỉ tìm kiếm trên bản này. Cán bộ và người gửi có mã đầy đủ vẫn đọc được nguyên văn.
- **Báo cáo:** chọn theo tháng, quý, 6 tháng, năm hoặc khoảng ngày tùy ý. STAFF chỉ xem đơn vị mình. Xuất báo cáo chính, Phụ lục I (bảng số liệu), Phụ lục II (nội dung góp ý) thành các file Word riêng và danh sách Excel, nằm chung một thư mục nén.
- **Lĩnh vực góp ý:** hệ thống gợi ý theo từ khóa, cán bộ xác nhận khi xử lý hoặc xác nhận hàng loạt ở trang Báo cáo. ADMIN sửa danh sách và từ khóa trong Cài đặt.
- Bộ nhận diện (`src/lib/sensitive-terms.ts`) có thể bỏ sót, ví dụ tên người, quân số, vũ khí hoặc số viết bằng chữ, nên vẫn cần đọc kỹ.

Trạng thái góp ý:

| Trạng thái | Ý nghĩa |
|---|---|
| `NEW` | Mới tiếp nhận (mặc định khi tạo) |
| `IN_PROGRESS` | Đang xử lý |
| `RESOLVED` | Đã giải quyết |
| `REJECTED` | Từ chối xử lý |

Người có quyền xử lý có thể chuyển góp ý giữa **bất kỳ** trạng thái nào, không bắt buộc theo thứ tự. Mỗi lần thay đổi được ghi vào sheet `StatusHistory`. Nếu góp ý đang công khai bị chuyển khỏi `RESOLVED`, góp ý sẽ không còn hiển thị công khai.

Vai trò:
- **ADMIN:** quản lý hệ thống, đơn vị, tài khoản, hòm thư; phân công và xử lý mọi góp ý.
- **STAFF:** thuộc một đơn vị hoặc phòng ban. Xem được mọi góp ý và hòm thư, nhưng chỉ sửa của đơn vị mình.

### Quy trình theo đơn vị

1. ADMIN gán mỗi hòm thư cho một đơn vị tại `/quan-tri/hom-thu`. Góp ý mới tự về đơn vị đó; các góp ý chưa phân công của hòm thư cũng được chuyển theo.
2. Đơn vị có **7 ngày** để xử lý: tự giải quyết, hoặc **kiến nghị cấp trên** (chọn phòng ban, bắt buộc ghi lý do).
3. Phòng ban có **3 ngày** để **tiếp nhận** và trực tiếp giải quyết, hoặc **trả lại** đơn vị kèm ý kiến chỉ đạo. Sau khi tiếp nhận hoặc trả lại, thời hạn xử lý là 7 ngày.
4. Từ lần kiến nghị thứ hai, ADMIN quyết định nơi xử lý.

Lưu ý:

- Hòm thư chưa có đơn vị thì góp ý do ADMIN xử lý.
- Đổi đơn vị phụ trách chỉ áp dụng cho góp ý mới; góp ý đã phân công vẫn ở đơn vị cũ.
- Lý do kiến nghị và ý kiến chỉ đạo là nội bộ, người gửi góp ý không xem được.
- Góp ý quá hạn được tô đỏ và nhắc ở trang tổng quan; hệ thống chưa gửi email hay tin nhắn.
- Quyền được kiểm tra trong Apps Script, không chỉ ở giao diện. Thời hạn được đặt bằng `UNIT_DEADLINE_DAYS` và `DEPARTMENT_DEADLINE_DAYS` trong `Code.gs`.

### Cách tính báo cáo

- Còn tồn = tồn kỳ trước + nhận mới - đã xong. "Đã xong" gồm đã giải quyết và từ chối, tính theo lần chuyển trạng thái gần nhất trong `StatusHistory`.
- Góp ý được tính cho đơn vị đang phụ trách, nên số theo đơn vị của kỳ cũ có thể đổi nếu góp ý được chuyển sau đó.
- Tỷ lệ đúng hạn chỉ tính góp ý có thời hạn, so với thời hạn cuối cùng được giao.
- Vấn đề lặp lại: từ 3 góp ý cùng hòm thư và cùng lĩnh vực trong kỳ.

## 3. Kiến trúc tổng quan

```text
Người dùng / Nhân viên
        |
        v
   Next.js (UI + API)
        |
        | HMAC-SHA256 signed request
        v
 Google Apps Script Web App
        |
        v
    Google Sheets
```

Next.js giữ các thông tin bí mật ở phía máy chủ, ký request trước khi gọi Apps Script. Apps Script xác minh chữ ký, thời gian và nonce trước khi xử lý action.

### Cache

| Dữ liệu | Ở máy chủ | Ở trình duyệt |
|---|---|---|
| Cài đặt | 1 giờ | Theo trang |
| Hòm thư đang hoạt động, góp ý công khai | 5 phút | 60 giây |
| Dữ liệu quản trị | Không cache | 30 giây, trong bộ nhớ của tab |
| Tra cứu theo mã, phiên đăng nhập | Không cache | Không cache |

Thay đổi qua ứng dụng thì cache liên quan bị xóa ngay. **Sửa tay trong Google Sheets thì trang công khai có thể hiện dữ liệu cũ tới 1 giờ**, nên hãy thu hồi góp ý công khai bằng nút trong trang quản trị.

## 4. Yêu cầu trước khi cài đặt

- Node.js 20.9 trở lên.
- npm.
- Tài khoản Google có quyền tạo Google Sheets và Google Apps Script.
- Tài khoản GitHub (nếu clone mã nguồn).
- Tài khoản Vercel (nếu triển khai trực tuyến).

## 5. Cài đặt ứng dụng Next.js

### Bước 1: Clone repository

```bash
git clone https://github.com/coder-cntt/qr-feedback-systems.git
cd qr-feedback-systems
```

### Bước 2: Cài đặt thư viện

```bash
npm install
```

### Bước 3: Tạo biến môi trường

Sao chép `env.example` thành `.env.local` tại thư mục gốc rồi điền giá trị thật:

```env
APPS_SCRIPT_WEB_APP_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
APPS_SCRIPT_SHARED_SECRET=YOUR_LONG_RANDOM_SECRET
SESSION_SECRET=YOUR_64_CHARACTER_HEX_SECRET
```

Ý nghĩa:

| Biến | Mô tả |
|---|---|
| `APPS_SCRIPT_WEB_APP_URL` | URL Web App của Google Apps Script, thường kết thúc bằng `/exec`. |
| `APPS_SCRIPT_SHARED_SECRET` | Bí mật dùng chung giữa Next.js và Apps Script. Phải trùng với Script Property `API_SHARED_SECRET`. |
| `SESSION_SECRET` | Khóa ký session của Next.js, phải gồm đúng 64 ký tự hexadecimal. |

Có thể tạo `SESSION_SECRET` bằng lệnh:

```bash
openssl rand -hex 32
```

Tạo một giá trị bí mật ngẫu nhiên đủ mạnh cho `APPS_SCRIPT_SHARED_SECRET`. Không sử dụng cùng một khóa cho hai biến.

**Bảo mật:**
- Không commit `.env.local` lên Git.
- Không chia sẻ các giá trị secret trong ảnh chụp màn hình, mã nguồn frontend hoặc tài liệu công khai.
- Khi triển khai Vercel, khai báo ba biến trên trong Project Settings → Environment Variables.
- Nếu thay đổi secret, phải cập nhật đồng bộ ở cả Vercel và Apps Script.

### Bước 4: Chạy ứng dụng ở môi trường phát triển

```bash
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000).

### Bước 5: Kiểm tra kết nối Apps Script

Sau khi cấu hình URL và secret, truy cập:

```text
/api/health
```

Ví dụ chạy local: [http://localhost:3000/api/health](http://localhost:3000/api/health).

Kết quả thành công có `success: true` và thông tin phiên bản Apps Script. Nếu lỗi, kiểm tra URL Web App, secret và quyền triển khai Apps Script.

## 6. Cấu hình Google Sheets và Apps Script

Google Sheets là nơi lưu dữ liệu; Google Apps Script cung cấp các API backend để Next.js đọc và ghi dữ liệu.

### Bước 1: Chuẩn bị Google Sheets

Tạo một Spreadsheet dành riêng cho hệ thống. Có thể tải file mẫu `app-script/QR_Feedback_Database_example.xlsx` lên Google Drive và chuyển thành Google Sheets; file đã có sẵn các sheet và tiêu đề cột cần thiết:

| Sheet | Các cột |
|---|---|
| `Mailboxes` | MailboxID, Name, Description, Location, Status, UnitID |
| `Feedbacks` | FeedbackID, MailboxID, Content, Status, IsPublic, CreatedAt, UpdatedAt, RespondedAt, AssignedUnitID, OwnerUnitID, EscalationState, EscalationCount, DueAt; các cột SenderName, SenderPhone, SenderRank, SenderUnit được tự thêm khi có góp ý mới |
| `Responses` | ResponseID, FeedbackID, AdminID, Content, CreatedAt |
| `Users` | UserID, Username, PasswordHash, FullName, Role, Status, CreatedAt, UnitID |
| `StatusHistory` | HistoryID, FeedbackID, OldStatus, NewStatus, ChangedBy, Note, CreatedAt |
| `Units` | UnitID, Name, Description, Status, CreatedAt, Type |
| `PublicReview` | FeedbackID, Type, ItemID, Content, UpdatedBy, UpdatedAt. Do `setupPublicReview` tạo |
| `FeedbackTopics` | FeedbackID, TopicID, UpdatedBy, UpdatedAt. Do `setupFeedbackTopics` tạo |
| `AssignmentHistory` | HistoryID, FeedbackID, FromUnitID, ToUnitID, ChangedBy, Note, CreatedAt, Action |

Không đổi tên sheet hoặc cột nếu chưa cập nhật mã tương ứng.

### Bước 2: Chuẩn bị mã nguồn Apps Script

Mã Apps Script nằm trong thư mục `app-script/`:

- `Config.gs`: tên các sheet, phiên bản và múi giờ.
- `Code.gs`: toàn bộ API backend.

Các bước cài đặt:

1. Trong Spreadsheet, mở **Extensions → Apps Script**.
2. Tạo hai file `Config.gs` và `Code.gs`, sao chép nội dung tương ứng từ repository.
3. Cấu hình Script Property theo hướng dẫn bên dưới.

Thay đổi trong `app-script/` không tự cập nhật lên Google. Mỗi khi sửa, phải sao chép lại và cập nhật deployment để tương thích với Next.js.

### Bước 3: Cấu hình Script Properties

Trong Apps Script, mở **Project Settings → Script Properties**, thêm:

| Property | Giá trị |
|---|---|
| `API_SHARED_SECRET` | Giá trị giống hệt `APPS_SCRIPT_SHARED_SECRET` ở Next.js/Vercel. |

Không đặt secret trực tiếp trong mã nguồn Apps Script.

### Bước 4: Kiểm tra và triển khai Web App

1. Chạy hàm `testConnection` trong Apps Script và xác nhận không thiếu Sheet.
2. Deploy → New deployment → Web app.
3. Chọn cấu hình thực thi và quyền truy cập phù hợp với cách vận hành của hệ thống.
4. Sao chép URL Web App có đuôi `/exec`.
5. Đặt URL đó vào `APPS_SCRIPT_WEB_APP_URL`.
6. Nếu cập nhật mã Apps Script sau này, cập nhật deployment để URL mà ứng dụng đang sử dụng trỏ tới phiên bản mới nhất.

Không công khai thông tin bí mật; URL Web App không thay thế cơ chế xác thực HMAC.

### Nâng cấp Google Sheets

Làm các bước này mỗi khi cập nhật từ bản cũ:

1. Sao lưu Google Sheets.
2. Chép **cả** `Config.gs` và `Code.gs` mới vào Apps Script.
3. Chọn hàm `setupUnitAssignment` và bấm **Run**. Hàm thêm các sheet và cột còn thiếu, tạo sẵn các đơn vị trong `DEFAULT_UNITS`, đặt thời hạn 7 ngày cho góp ý đang mở. Dữ liệu cũ được giữ nguyên và có thể chạy lại nhiều lần.
4. Chọn hàm `setupPublicReview` và bấm **Run**. Hàm chỉ thêm một sheet mới tên `PublicReview` để lưu việc duyệt và bản đã che, không đụng tới các sheet khác.
5. Chọn hàm `setupFeedbackTopics` và bấm **Run**. Hàm chỉ thêm một sheet mới tên `FeedbackTopics` để lưu lĩnh vực.
6. Cập nhật deployment Apps Script (**New version**), rồi deploy Next.js. `/api/health` phải báo `appsScriptVersion` bằng `CODE_VERSION` trong `Code.gs`.
7. ADMIN kiểm tra đơn vị tại `/quan-tri/don-vi`, gán đơn vị cho tài khoản STAFF tại `/quan-tri/tai-khoan` và gán hòm thư cho đơn vị tại `/quan-tri/hom-thu`.

Cho đến khi được gán đơn vị, tài khoản STAFF chỉ xem được góp ý.

Nếu Next.js mới chạy với `Code.gs` cũ: gửi, tra cứu và xử lý góp ý vẫn bình thường; công khai góp ý và trang Cài đặt tạm khóa cho đến khi cập nhật.

Cài đặt của ADMIN lưu trong Script Properties (`APP_SETTINGS`), không nằm trong Google Sheets.

## 7. Tạo và quản lý tài khoản quản trị

Tài khoản quản trị được lưu trong dữ liệu người dùng của Google Sheets và được xác thực thông qua Apps Script.

- Tài khoản phải có trạng thái `ACTIVE`.
- Vai trò hợp lệ là `ADMIN` hoặc `STAFF`.
- Mật khẩu được lưu dưới dạng hash `scrypt`, không lưu mật khẩu thuần.
- Mật khẩu cần tối thiểu 12 ký tự.

Tạo tài khoản ADMIN đầu tiên:

1. Chạy lệnh sau và nhập mật khẩu (mật khẩu không hiện trên màn hình):

   ```bash
   node scripts/create-admin-hash.mjs
   ```

2. Thêm một dòng vào sheet `Users`: `UserID` là một mã duy nhất, `Username` viết thường, `PasswordHash` là chuỗi vừa tạo, điền `FullName`, `Role` là `ADMIN`, `Status` là `ACTIVE`, `CreatedAt` là ngày tạo.

Không nhập mật khẩu thuần vào Sheet. Sau đó ADMIN tạo các tài khoản STAFF tại `/quan-tri/tai-khoan`.

Truy cập trang đăng nhập tại `/dang-nhap`. Khu vực quản trị nằm tại `/quan-tri`.

## 8. Các trang sử dụng

| Đường dẫn | Mục đích |
|---|---|
| `/` | Trang chủ |
| `/gop-y/[mailboxId]` | Gửi ý kiến tới một hòm thư, ví dụ `/gop-y/BOX0001` (đường dẫn trong mã QR) |
| `/tra-cuu` | Tra cứu trạng thái và phản hồi bằng FeedbackID |
| `/dang-nhap` | Đăng nhập quản trị |
| `/quan-tri` | Tổng quan quản trị |
| `/quan-tri/danh-sach` | Danh sách góp ý |
| `/quan-tri/chi-tiet/[id]` | Chi tiết và xử lý góp ý |
| `/quan-tri/hom-thu` | Quản lý hòm thư, đơn vị phụ trách và mã QR |
| `/quan-tri/don-vi` | Quản lý đơn vị và phòng ban (chỉ ADMIN) |
| `/quan-tri/tai-khoan` | Quản lý tài khoản (chỉ ADMIN) |
| `/quan-tri/bao-cao` | Báo cáo theo kỳ, xuất Word và Excel |
| `/quan-tri/cai-dat` | Tên, logo, tiền tố mã, quy tắc công khai và lĩnh vực (chỉ ADMIN) |
| `/api/health` | Kiểm tra kết nối Next.js và Apps Script |

Một số trang quản trị yêu cầu đăng nhập và quyền phù hợp.

## 9. Kiểm tra trước khi triển khai

Chạy các lệnh:

```bash
npm run lint
npm run build
npm test
```

`npm test` chạy `Code.gs` trên các sheet giả trong bộ nhớ, không kết nối tới Google.

Nếu các lệnh hoàn tất thành công, có thể đưa mã nguồn lên GitHub và triển khai.

## 10. Triển khai lên Vercel

1. Push repository lên GitHub.
2. Đăng nhập Vercel và tạo project từ repository.
3. Chọn framework Next.js.
4. Thêm các biến môi trường:
   - `APPS_SCRIPT_WEB_APP_URL`
   - `APPS_SCRIPT_SHARED_SECRET`
   - `SESSION_SECRET`
5. Deploy.
6. Mở `https://<your-domain>/api/health` để kiểm tra kết nối backend.
7. Thử gửi góp ý, tra cứu FeedbackID và đăng nhập quản trị.

Khi thay đổi biến môi trường trên Vercel, cần redeploy để bản triển khai mới nhận cấu hình.

## 11. Cấu trúc thư mục chính

```text
app-script/              # Mã Google Apps Script và file Sheets mẫu
scripts/                 # Tạo PasswordHash cho ADMIN
tests/                   # Kiểm thử Code.gs và bộ nhận diện cụm từ
src/
├── app/
│   ├── api/             # API routes của Next.js
│   ├── dang-nhap/       # Đăng nhập
│   ├── gop-y/[mailboxId]/ # Gửi góp ý theo hòm thư
│   ├── tra-cuu/         # Tra cứu góp ý
│   └── quan-tri/        # Khu vực quản trị
├── components/          # Thành phần giao diện
└── lib/
    ├── admin-api.ts     # Khung xử lý API quản trị
    ├── admin-client.ts  # Gọi API và cache ở trình duyệt
    ├── api-error.ts     # Đổi errorCode thành HTTP status
    ├── app-script.ts    # Gọi Apps Script qua HMAC
    ├── report*.ts       # Tính số liệu, viết câu văn và tạo file báo cáo
    ├── topics.ts        # Lĩnh vực mặc định và gợi ý theo từ khóa
    ├── backend.ts       # Gọi action và xóa cache liên quan
    ├── public-data.ts   # Cache máy chủ cho dữ liệu công khai
    ├── auth.ts          # Xác thực và quản lý session
    └── security.ts      # Hash mật khẩu, ký và xác minh session
```

## 12. Thông báo lỗi

Khi có lỗi, Apps Script trả `success: false` kèm `errorCode` và `message` tiếng Việt. Next.js hiển thị `message` và chọn HTTP status theo `errorCode`:

| errorCode | HTTP | Trường hợp |
|---|---|---|
| `INVALID_INPUT` | 400 | Dữ liệu nhập thiếu hoặc sai |
| `UNAUTHORIZED` | 401 | Chưa đăng nhập |
| `FORBIDDEN` | 403 | Không đủ quyền hoặc tài khoản bị khóa |
| `NOT_FOUND` | 404 | Không tìm thấy góp ý, hòm thư hoặc tài khoản |
| `CONFLICT` | 409 | Trùng username, hòm thư ngừng hoạt động... |
| `SYSTEM_ERROR` | 502 | Lỗi cấu hình hoặc nội bộ, như thiếu sheet, thiếu cột |
| `BUSY` | 503 | Hệ thống đang bận |
| `SETUP_REQUIRED` | 503 | Chưa chép `Config.gs` mới hoặc chưa chạy hàm cài đặt |

Với `SYSTEM_ERROR`, người dùng chỉ thấy thông báo chung. Xem nguyên nhân chi tiết tại **Apps Script → Executions**.

Trong `Code.gs`, dùng `throw apiError_(errorCode, message)` cho lỗi cần báo người dùng và `throw new Error(...)` cho lỗi nội bộ.

## 13. Lưu ý vận hành và bảo mật

- Luôn giữ `APPS_SCRIPT_SHARED_SECRET` và `SESSION_SECRET` ở phía server.
- Không cho trình duyệt gọi trực tiếp Apps Script.
- Không chia sẻ tài khoản ADMIN cho người không có trách nhiệm quản trị.
- Sao lưu Google Sheets định kỳ.
- Khi sửa action hoặc cấu trúc dữ liệu trong Apps Script, kiểm tra tính tương thích với các API Next.js trước khi deploy.
- Giới hạn lượt gửi trong 10 phút: 5 lượt mỗi thiết bị, 60 lượt mỗi mạng. Khóa đếm đã được băm và không lưu cùng góp ý.
- Chỉ công khai góp ý đã được giải quyết và được bật quyền công khai.
- Kiểm tra `/api/health` sau mỗi lần thay đổi deployment Apps Script hoặc cấu hình môi trường.

---

**Repository:** https://github.com/coder-cntt/qr-feedback-systems
