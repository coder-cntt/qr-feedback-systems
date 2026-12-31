-- Bản được duyệt để hiện công khai. NULL nghĩa là dùng nguyên văn.
-- Nội dung gốc ở cột content luôn được giữ nguyên.
ALTER TABLE feedbacks ADD COLUMN public_content text;
ALTER TABLE responses ADD COLUMN public_content text;

-- Đánh dấu đã chạy, để "npm run db:migrate" bỏ qua nếu bạn dán file này bằng tay.
INSERT INTO schema_migrations (name) VALUES ('002_public_version.sql');
