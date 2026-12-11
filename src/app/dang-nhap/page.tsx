
export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md px-5 py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-bold text-slate-900">
          Đăng nhập
        </h1>

        <p className="mt-2 text-slate-600">
          Khu vực dành cho người quản trị hệ thống.
        </p>

        <div className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Tên đăng nhập
            </label>
            <input
              type="text"
              autoComplete="username"
              placeholder="Nhập tên đăng nhập"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Mật khẩu
            </label>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-teal-600"
            />
          </div>

          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-lg bg-slate-300 px-6 py-3 font-semibold text-slate-600"
          >
            Chưa kích hoạt đăng nhập
          </button>
        </div>
      </div>
    </div>
  );
}
