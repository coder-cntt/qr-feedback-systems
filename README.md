# Hệ thống tiếp nhận ý kiến đóng góp qua QR

Ứng dụng tiếp nhận, quản lý và tra cứu ý kiến đóng góp. Người dùng gửi góp ý thông qua mã QR gắn với từng hòm thư; nhân viên quản trị xử lý góp ý, phản hồi và công khai các góp ý đã được giải quyết.

## 1. Công nghệ

- **Frontend và API:** Next.js 16, React 19, TypeScript, Tailwind CSS.
- **Lưu trữ:** PostgreSQL chuẩn (Neon, hoặc máy chủ của đơn vị), truy vấn bằng thư viện `pg`.
- **Cache:** Next.js Cache Components ở máy chủ, SWR ở trình duyệt.
- **Phiên quản trị:** Cookie HttpOnly, chữ ký HMAC và thời hạn 8 giờ.
- **Triển khai:** Vercel hoặc nền tảng hỗ trợ Node.js.

> Trình duyệt chỉ giao tiếp với API Next.js, không kết nối thẳng tới cơ sở dữ liệu. Không đưa khóa bí mật vào biến môi trường `NEXT_PUBLIC_*`.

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
- Chỉ góp ý đang `RESOLVED` và đã được duyệt công khai mới hiển thị.

### Khu vực quản trị
- Đăng nhập bằng tài khoản được cấp.
- Xem tổng quan và danh sách góp ý.
- Quản lý hòm thư.
- Gán hòm thư cho đơn vị; góp ý mới tự về đơn vị phụ trách.
- Kiến nghị góp ý vượt thẩm quyền lên phòng ban cấp trên.
- Theo dõi thời hạn xử lý và lịch sử chuyển xử lý.
- Cập nhật trạng thái, phản hồi và quản lý việc công khai góp ý.
- Quản lý đơn vị, tài khoản và cài đặt (chỉ ADMIN).
- **Duyệt trước khi công khai:** STAFF bấm công khai thì góp ý chuyển sang "Chờ duyệt"; ADMIN duyệt mới hiện. Phản hồi mới của STAFF trên góp ý đang công khai cũng phải duyệt lại. ADMIN có thể tắt bước này trong Cài đặt.
- **Bản công khai riêng:** khi duyệt, hệ thống tự thay cụm từ giống phiên hiệu, vị trí, số điện thoại, email và mã tra cứu bằng `[đã ẩn]`. Người duyệt đọc, sửa thêm rồi mới xác nhận; nếu vẫn còn cụm từ như vậy thì phải tích xác nhận. Trang công khai chỉ hiện và chỉ tìm kiếm trên bản này. Cán bộ và người gửi có mã đầy đủ vẫn đọc được nguyên văn.
- Bộ nhận diện (`src/lib/sensitive-terms.ts`) có thể bỏ sót, ví dụ tên người, quân số, vũ khí hoặc số viết bằng chữ, nên vẫn cần đọc kỹ.

Trạng thái góp ý:

| Trạng thái | Ý nghĩa |
|---|---|
| `NEW` | Mới tiếp nhận (mặc định khi tạo) |
| `IN_PROGRESS` | Đang xử lý |
| `RESOLVED` | Đã giải quyết |
| `REJECTED` | Từ chối xử lý |

Người có quyền xử lý có thể chuyển góp ý giữa **bất kỳ** trạng thái nào, không bắt buộc theo thứ tự. Mỗi lần thay đổi được ghi vào bảng `status_history`. Nếu góp ý đang công khai bị chuyển khỏi `RESOLVED`, góp ý sẽ không còn hiển thị công khai.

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
- Quyền được kiểm tra lại từ cơ sở dữ liệu ở mỗi thao tác, không chỉ ở giao diện. Thời hạn được đặt bằng `UNIT_DEADLINE` và `DEPARTMENT_DEADLINE` trong `src/lib/backend/common.ts`.

## 3. Kiến trúc tổng quan

```text
Trình duyệt (cache SWR)
        |  HTTPS
        v
Next.js: trang và API
        |-- cache máy chủ: chỉ dữ liệu công khai
        v
src/lib/backend: kiểm tra quyền, nghiệp vụ, transaction
        |  TLS
        v
PostgreSQL
```

### Cache

| Dữ liệu | Ở máy chủ | Ở trình duyệt |
|---|---|---|
| Cài đặt, hòm thư đang hoạt động | 1 giờ | Theo trang |
| Góp ý công khai | 5 phút | 60 giây |
| Dữ liệu quản trị | Không cache | 30 giây, trong bộ nhớ của tab |
| Tra cứu theo mã, phiên đăng nhập | Không cache | Không cache |

- Khi dữ liệu thay đổi qua ứng dụng, cache máy chủ liên quan bị xóa ngay. **Sửa thẳng trong cơ sở dữ liệu thì trang công khai có thể hiện dữ liệu cũ tới 1 giờ.**
- Hết thời gian cache, trình duyệt vẫn hiện dữ liệu cũ trong lúc lấy bản mới.
- Đăng xuất sẽ xóa cache của trình duyệt.

## 4. Yêu cầu trước khi cài đặt

- Node.js 22 trở lên.
- Một cơ sở dữ liệu PostgreSQL 14 trở lên, mã hóa UTF-8.

## 5. Cài đặt

### Bước 1: Tạo cơ sở dữ liệu

Với Neon: tạo project mới, chọn vùng **AWS Asia Pacific (Singapore)**, rồi sao chép chuỗi **Pooled connection**.

### Bước 2: Lấy mã nguồn và cài thư viện

```bash
git clone https://github.com/coder-cntt/qr-feedback-systems.git
cd qr-feedback-systems
npm install
```

### Bước 3: Tạo biến môi trường

Sao chép `env.example` thành `.env.local` rồi điền:

| Biến | Ý nghĩa |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `SESSION_SECRET` | 64 ký tự hex, dùng để ký phiên đăng nhập |

### Bước 4: Tạo bảng

```bash
npm run db:migrate
```

Nếu không chạy được lệnh, mở **SQL Editor** của Neon và chạy lần lượt từng file trong `db/migrations`, theo thứ tự số.

### Bước 5: Đưa dữ liệu vào

Chọn **một** trong hai cách, đều cần cơ sở dữ liệu còn trống:

```bash
# Dữ liệu thử với tên đơn vị giả. In ra mật khẩu ngẫu nhiên một lần.
npm run db:seed

# Dữ liệu cũ từ Google Sheets, xem mục 6.
npm run db:import -- duong-dan/file.xlsx
```

### Bước 6: Chạy

```bash
npm run dev
```

Mở `http://localhost:3000/api/health`; `success: true` là đã kết nối được cơ sở dữ liệu.

## 6. Chuyển dữ liệu từ Google Sheets

1. Tạm ngừng nhận góp ý ở bản cũ để không sót dữ liệu.
2. Trong Google Sheets, chọn **Tệp → Tải xuống → Microsoft Excel (.xlsx)**.
3. Kiểm tra trước, chưa ghi gì:

   ```bash
   npm run db:import -- duong-dan/file.xlsx --dry-run
   ```

4. Xem phần "Đối chiếu" và "Cần xem lại", rồi chạy lại không có `--dry-run`.

Số lượng không khớp thì không có gì được ghi. Mật khẩu và mã tra cứu cũ vẫn dùng được; mọi người cần đăng nhập lại. File `.xlsx` chứa mật khẩu đã băm và thông tin người gửi, hãy xóa sau khi chuyển xong và không đưa lên GitHub.

## 7. Tạo và quản lý tài khoản quản trị

Tạo ADMIN đầu tiên, hoặc đặt lại mật khẩu khi quên:

```bash
npm run db:admin -- ten.dang.nhap "Họ và tên"
```

Mật khẩu được nhập ẩn, tối thiểu 12 ký tự. Sau đó ADMIN tạo tài khoản STAFF tại `/quan-tri/tai-khoan`. Khóa tài khoản hoặc đổi mật khẩu sẽ hủy ngay mọi phiên đăng nhập cũ.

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
| `/quan-tri/cai-dat` | Tên, logo, tiền tố mã và quy tắc công khai (chỉ ADMIN) |
| `/api/health` | Kiểm tra kết nối cơ sở dữ liệu |

Một số trang quản trị yêu cầu đăng nhập và quyền phù hợp.

## 9. Kiểm tra trước khi triển khai

Chạy các lệnh:

```bash
npm run lint
npm run build
npm test
```

`npm test` cần biến `TEST_DATABASE_URL` trỏ tới một cơ sở dữ liệu riêng có chữ `test` trong tên. **Toàn bộ dữ liệu ở đó bị xóa mỗi lần chạy.**

Nếu các lệnh hoàn tất thành công, có thể đưa mã nguồn lên GitHub và triển khai.

## 10. Triển khai lên Vercel

1. Push repository lên GitHub.
2. Đăng nhập Vercel và tạo project từ repository.
3. Chọn framework Next.js.
4. Thêm các biến môi trường:
   - `DATABASE_URL`
   - `SESSION_SECRET`
5. Deploy.
6. Mở `https://<your-domain>/api/health` để kiểm tra kết nối backend.
7. Thử gửi góp ý, tra cứu FeedbackID và đăng nhập quản trị.

`vercel.json` đặt máy chủ ở Singapore (`sin1`), nên tạo cơ sở dữ liệu cùng vùng để truy vấn nhanh. Dùng cơ sở dữ liệu khác nhau cho **Production** và **Preview**.

Khi thay đổi biến môi trường trên Vercel, cần redeploy để bản triển khai mới nhận cấu hình.

## 11. Cấu trúc thư mục chính

```text
db/migrations/           # Cấu trúc bảng, chạy theo thứ tự tên file
scripts/                 # Tạo bảng, dữ liệu thử, chuyển dữ liệu, tạo ADMIN
tests/                   # Kiểm thử nghiệp vụ trên PostgreSQL thật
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
    ├── backend/         # Nghiệp vụ và truy vấn, vào qua callBackend()
    ├── db.ts            # Kết nối và transaction
    ├── public-data.ts   # Cache máy chủ cho dữ liệu công khai
    ├── auth.ts          # Xác thực và quản lý session
    └── security.ts      # Hash mật khẩu, ký và xác minh session
```

## 12. Thông báo lỗi

Khi có lỗi, `callBackend()` trả `success: false` kèm `errorCode` và `message` tiếng Việt. Next.js hiển thị `message` và chọn HTTP status theo `errorCode`:

| errorCode | HTTP | Trường hợp |
|---|---|---|
| `INVALID_INPUT` | 400 | Dữ liệu nhập thiếu hoặc sai |
| `UNAUTHORIZED` | 401 | Chưa đăng nhập |
| `FORBIDDEN` | 403 | Không đủ quyền hoặc tài khoản bị khóa |
| `NOT_FOUND` | 404 | Không tìm thấy góp ý, hòm thư hoặc tài khoản |
| `CONFLICT` | 409 | Trùng username, hòm thư ngừng hoạt động... |
| `SYSTEM_ERROR` | 502 | Lỗi cấu hình hoặc nội bộ, như mất kết nối cơ sở dữ liệu |
| `BUSY` | 503 | Hệ thống đang bận |
| `SETUP_REQUIRED` | 503 | Chưa chạy `npm run db:migrate` |

Với `SYSTEM_ERROR`, người dùng chỉ thấy thông báo chung. Xem nguyên nhân chi tiết trong log của Vercel hoặc của máy chủ.

Trong `src/lib/backend`, dùng `throw new AppError(errorCode, message)` cho lỗi cần báo người dùng và `throw new Error(...)` cho lỗi nội bộ.

## 13. Lưu ý vận hành và bảo mật

- Luôn giữ `DATABASE_URL` và `SESSION_SECRET` ở phía server.
- Không chia sẻ tài khoản ADMIN cho người không có trách nhiệm quản trị.
- Sao lưu hằng ngày và cất ngoài dịch vụ đang dùng: `pg_dump "$DATABASE_URL" --format=custom --file=sao-luu.dump`. Thử khôi phục định kỳ bằng `pg_restore`.
- Muốn đổi cấu trúc bảng, thêm file mới trong `db/migrations`, không sửa file đã chạy.
- Giới hạn lượt gửi trong 10 phút: 5 lượt mỗi thiết bị, 60 lượt mỗi địa chỉ mạng. Địa chỉ mạng và mã thiết bị chỉ lưu dạng băm, tách khỏi góp ý.
- Chỉ công khai góp ý đã được giải quyết và được duyệt công khai.
- Kiểm tra `/api/health` sau mỗi lần thay đổi cấu hình môi trường.

---

**Repository:** https://github.com/coder-cntt/qr-feedback-systems
