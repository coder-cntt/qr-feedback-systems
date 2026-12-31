-- Mặc định hiện tên đơn vị phụ trách trên trang công khai.
-- ADMIN có thể ẩn trong trang Cài đặt.
ALTER TABLE settings ALTER COLUMN show_unit_public SET DEFAULT true;
UPDATE settings SET show_unit_public = true;

-- Đánh dấu đã chạy, để "npm run db:migrate" bỏ qua nếu bạn dán file này bằng tay.
INSERT INTO schema_migrations (name) VALUES ('003_show_unit_by_default.sql');
