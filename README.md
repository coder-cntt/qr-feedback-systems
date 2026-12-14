# Hệ thống tiếp nhận ý kiến đóng góp qua QR

Ứng dụng tiếp nhận, quản lý và tra cứu ý kiến đóng góp. Người dùng gửi góp ý thông qua mã QR gắn với từng hòm thư; nhân viên quản trị xử lý góp ý, phản hồi và công khai các góp ý đã được giải quyết.

## 1. Công nghệ

- **Frontend và API:** Next.js 16, React 19, TypeScript, Tailwind CSS.
- **Backend và lưu trữ:** Google Apps Script và Google Sheets.
- **Xác thực giữa máy chủ:** HMAC-SHA256, timestamp và nonce.
- **Phiên quản trị:** Cookie HttpOnly, chữ ký HMAC và thời hạn 8 giờ.
- **Triển khai:** Vercel hoặc nền tảng hỗ trợ Node.js.

> Trình duyệt chỉ giao tiếp với API Next.js. Không gọi trực tiếp Google Apps Script từ frontend và không đưa khóa bí mật vào biến môi trường `NEXT_PUBLIC_*`.

## 2. Chức năng chính

### Người gửi góp ý
- Xem các hòm thư đang hoạt động.
- Gửi ý kiến đóng góp qua biểu mẫu hoặc đường dẫn từ mã QR.
- Nhận mã `FeedbackID` để tra cứu tiến độ.
- Tra cứu nội dung góp ý và phản hồi từ bộ phận xử lý.

### Người xem góp ý công khai
- Xem danh sách góp ý đã được giải quyết và được đánh dấu công khai.
- Lọc theo hòm thư, tìm kiếm từ khóa và chuyển trang.
- Chỉ góp ý có trạng thái hiện tại `RESOLVED` và `IsPublic = TRUE` mới được hiển thị công khai.

### Khu vực quản trị
- Đăng nhập bằng tài khoản được cấp.
- Xem tổng quan và danh sách góp ý.
- Quản lý hòm thư.
- Cập nhật trạng thái, phản hồi và quản lý việc công khai góp ý.
- Quản lý tài khoản (chỉ ADMIN).

Quy trình trạng thái góp ý:

`NEW → IN_PROGRESS → RESOLVED` hoặc `REJECTED`.

Vai trò:
- **ADMIN:** quản lý hệ thống, hòm thư, tài khoản và góp ý.
- **STAFF:** xử lý và quản lý góp ý theo quyền được cấp; không truy cập chức năng quản lý tài khoản.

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

Tạo file `.env.local` tại thư mục gốc:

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

Tạo hoặc sử dụng Spreadsheet dành riêng cho hệ thống. Các tên Sheet và tiêu đề cột phải đúng với cấu hình mà mã Apps Script yêu cầu. Không tự ý đổi tên Sheet hoặc cột nếu chưa cập nhật mã tương ứng.

### Bước 2: Chuẩn bị mã nguồn Apps Script

Mã Apps Script hiện được quản lý riêng với repository Next.js. Repository này **chưa chứa bản `Code.gs` đã được xác nhận đồng bộ với deployment đang hoạt động**.

Vì vậy, khi cài đặt một bản mới:

1. Nhận bản `Code.gs` chính xác từ người quản lý dự án.
2. Mở Apps Script gắn với Spreadsheet và đưa mã nguồn vào project.
3. Kiểm tra cấu hình Spreadsheet và các Sheet cần thiết.
4. Cấu hình Script Property theo hướng dẫn bên dưới.

Không sử dụng một bản `Code.gs` cũ hoặc không rõ phiên bản; các action giữa Next.js và Apps Script phải tương thích với nhau.

### Bước 3: Cấu hình Script Properties

Trong Apps Script, mở **Project Settings → Script Properties**, thêm:

| Property | Giá trị |
|---|---|
| `API_SHARED_SECRET` | Giá trị giống hệt `APPS_SCRIPT_SHARED_SECRET` ở Next.js/Vercel. |

Không đặt secret trực tiếp trong mã nguồn Apps Script.

### Bước 4: Kiểm tra và triển khai Web App

1. Chạy hàm kiểm tra kết nối Spreadsheet có trong mã Apps Script và xác nhận không thiếu Sheet.
2. Deploy → New deployment → Web app.
3. Chọn cấu hình thực thi và quyền truy cập phù hợp với cách vận hành của hệ thống.
4. Sao chép URL Web App có đuôi `/exec`.
5. Đặt URL đó vào `APPS_SCRIPT_WEB_APP_URL`.
6. Nếu cập nhật mã Apps Script sau này, cập nhật deployment để URL mà ứng dụng đang sử dụng trỏ tới phiên bản mới nhất.

Không công khai thông tin bí mật; URL Web App không thay thế cơ chế xác thực HMAC.

## 7. Tạo và quản lý tài khoản quản trị

Tài khoản quản trị được lưu trong dữ liệu người dùng của Google Sheets và được xác thực thông qua Apps Script.

- Tài khoản phải có trạng thái `ACTIVE`.
- Vai trò hợp lệ là `ADMIN` hoặc `STAFF`.
- Mật khẩu được lưu dưới dạng hash `scrypt`, không lưu mật khẩu thuần.
- Mật khẩu cần tối thiểu 12 ký tự.
- Việc tạo tài khoản ADMIN đầu tiên phải thực hiện bằng quy trình khởi tạo/quản trị được cung cấp cùng bản Apps Script chính thức. Không tự nhập mật khẩu thuần vào Sheet.

Truy cập trang đăng nhập tại `/dang-nhap`. Khu vực quản trị nằm tại `/quan-tri`.

## 8. Các trang sử dụng

| Đường dẫn | Mục đích |
|---|---|
| `/` | Trang chủ |
| `/gop-y` | Gửi ý kiến đóng góp |
| `/tra-cuu` | Tra cứu góp ý bằng FeedbackID |
| `/dang-nhap` | Đăng nhập quản trị |
| `/quan-tri` | Khu vực quản trị |
| `/api/health` | Kiểm tra kết nối Next.js và Apps Script |

Một số trang quản trị yêu cầu đăng nhập và quyền phù hợp.

## 9. Kiểm tra trước khi triển khai

Chạy các lệnh:

```bash
npm run lint
npm run build
```

Nếu cả hai lệnh hoàn tất thành công, có thể đưa mã nguồn lên GitHub và triển khai.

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
src/
├── app/
│   ├── api/             # API routes của Next.js
│   ├── dang-nhap/       # Đăng nhập
│   ├── gop-y/           # Gửi góp ý
│   ├── tra-cuu/         # Tra cứu góp ý
│   └── quan-tri/        # Khu vực quản trị
├── components/          # Thành phần giao diện
└── lib/
    ├── app-script.ts    # Gọi Apps Script qua HMAC
    ├── auth.ts          # Xác thực và quản lý session
    └── security.ts      # Hash mật khẩu, ký và xác minh session
```

## 12. Lưu ý vận hành và bảo mật

- Luôn giữ `APPS_SCRIPT_SHARED_SECRET` và `SESSION_SECRET` ở phía server.
- Không cho trình duyệt gọi trực tiếp Apps Script.
- Không chia sẻ tài khoản ADMIN cho người không có trách nhiệm quản trị.
- Sao lưu Google Sheets định kỳ.
- Khi sửa action hoặc cấu trúc dữ liệu trong Apps Script, kiểm tra tính tương thích với các API Next.js trước khi deploy.
- Chỉ công khai góp ý đã được giải quyết và được bật quyền công khai.
- Kiểm tra `/api/health` sau mỗi lần thay đổi deployment Apps Script hoặc cấu hình môi trường.

---

**Repository:** https://github.com/coder-cntt/qr-feedback-systems
