
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[65vh] items-center justify-center px-5 py-16">
      <div className="max-w-xl text-center">
        <p className="text-8xl font-extrabold tracking-tight text-primary">
          404
        </p>

        <h1 className="mt-5 text-3xl font-bold text-slate-900">
          Không tìm thấy trang
        </h1>

        <p className="mt-4 leading-7 text-slate-600">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
          Vui lòng kiểm tra lại địa chỉ.
        </p>

        <Link
          href="/trang-chu"
          className="mt-8 inline-flex rounded-lg bg-primary px-6 py-3 font-semibold text-white transition hover:bg-primary-dark"
        >
          Quay về trang chủ
        </Link>
      </div>
    </div>
  );
}
