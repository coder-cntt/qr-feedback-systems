"use client";

import { useCallback, useEffect, useState } from "react";
import { useSnackbar } from "@/components/snackbar";

import { useUnits } from "@/lib/admin-client";
import SubmitButton from "@/components/submit-button";

type User = {
  userId: string;
  username: string;
  fullName: string;
  role: "ADMIN" | "STAFF";
  status: "ACTIVE" | "INACTIVE";
  unitId?: string;
  unitName?: string;
  createdAt?: string;
};

async function requestApi(url: string, options?: RequestInit) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.message || result.error || "Có lỗi xảy ra khi xử lý yêu cầu."
    );
  }

  return result;
}

export default function AdminUsersManager() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createError, setCreateError] = useState("");
  const [resetError, setResetError] = useState("");
  const { snackbar, showSnackbar } = useSnackbar();

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [unitId, setUnitId] = useState("");

  const { units, loading: unitsLoading, error: unitsError } = useUnits();
  const activeUnits = units.filter((unit) => unit.status === "ACTIVE");

  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await requestApi("/api/admin/users");

      const rows = Array.isArray(result)
        ? result
        : result.users ?? result.data?.users ?? [];

      setUsers(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tải danh sách tài khoản."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setCreateError("");

    if (password.length < 12) {
      setCreateError("Mật khẩu phải có ít nhất 12 ký tự.");
      return;
    }

    setSubmitting(true);

    try {
      await requestApi("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          username,
          fullName,
          password,
          unitId,
        }),
      });

      setUsername("");
      setFullName("");
      setPassword("");
      setUnitId("");
      showSnackbar(`Đã tạo tài khoản ${username.trim()}.`);

      await loadUsers();
    } catch (err) {
      showSnackbar(
        err instanceof Error ? err.message : "Không thể tạo tài khoản.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword() {
    if (!selectedUser || submitting) return;

    if (newPassword.length < 12) {
      setResetError("Mật khẩu mới phải có ít nhất 12 ký tự.");
      return;
    }

    setSubmitting(true);
    setResetError("");

    try {
      await requestApi(
        `/api/admin/users/${encodeURIComponent(selectedUser.userId)}/password`,
        {
          method: "POST",
          body: JSON.stringify({ password: newPassword }),
        }
      );

      setSelectedUser(null);
      setNewPassword("");
      showSnackbar(
        `Đã đặt lại mật khẩu cho tài khoản ${selectedUser.username}.`
      );
    } catch (err) {
      showSnackbar(
        err instanceof Error ? err.message : "Không thể đặt lại mật khẩu.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleChangeUnit(user: User, nextUnitId: string) {
    setSubmitting(true);

    try {
      const result = await requestApi(
        `/api/admin/users/${encodeURIComponent(user.userId)}/unit`,
        {
          method: "PATCH",
          body: JSON.stringify({ unitId: nextUnitId }),
        }
      );

      showSnackbar(result.message || "Đã cập nhật đơn vị.");
      await loadUsers();
    } catch (err) {
      showSnackbar(
        err instanceof Error ? err.message : "Không thể cập nhật đơn vị.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStatus(user: User) {
    const nextStatus =
      user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

    const confirmed = window.confirm(
      nextStatus === "INACTIVE"
        ? `Bạn có chắc muốn khóa tài khoản ${user.username}?`
        : `Bạn có chắc muốn kích hoạt tài khoản ${user.username}?`
    );

    if (!confirmed) return;

    setSubmitting(true);

    try {
      await requestApi(
        `/api/admin/users/${encodeURIComponent(user.userId)}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      showSnackbar(
        nextStatus === "ACTIVE"
          ? `Đã mở khóa tài khoản ${user.username}.`
          : `Đã khóa tài khoản ${user.username}.`
      );

      await loadUsers();
    } catch (err) {
      showSnackbar(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Quản lý tài khoản
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Tạo và quản lý tài khoản nhân viên sử dụng hệ thống.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="admin-panel p-4 sm:p-5">
        <h3 className="font-bold text-[#35451A]">
          Tạo tài khoản STAFF
        </h3>

        <form
          onSubmit={handleCreateUser}
          className="mt-4 grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-sm font-medium">
              Tên đăng nhập
            </label>
            <input
              required
              minLength={3}
              maxLength={50}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="nguyenvana"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Họ và tên
            </label>
            <input
              required
              maxLength={150}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn A"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Mật khẩu ban đầu
            </label>
            <input
              required
              type="password"
              minLength={12}
              maxLength={1024}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Ít nhất 12 ký tự"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="staffUnit"
              className="mb-1 block text-sm font-medium"
            >
              Đơn vị
            </label>
            <select
              id="staffUnit"
              required
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Chọn đơn vị</option>
              {activeUnits.map((unit) => (
                <option key={unit.unitId} value={unit.unitId}>
                  {unit.name}
                </option>
              ))}
            </select>

            {unitsError ? (
              <p className="mt-1 text-xs text-red-700">{unitsError}</p>
            ) : (
              !unitsLoading &&
              activeUnits.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  Chưa có đơn vị. Hãy thêm tại mục Quản lý đơn vị trước.
                </p>
              )
            )}
          </div>

          <div className="flex items-end">
            <SubmitButton
              type="submit"
              pending={submitting}
              pendingText="Đang xử lý..."
              className="admin-btn-primary min-h-11 w-full sm:w-auto"
            >
              Tạo tài khoản
            </SubmitButton>
          </div>

          {createError && (
            <p role="alert" className="col-span-full text-sm font-medium text-red-700">
              {createError}
            </p>
          )}
        </form>
      </section>

      <section className="admin-panel p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-slate-900">
            Danh sách tài khoản
          </h3>

          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loading}
            className="admin-btn-secondary min-h-11 shrink-0"
          >
            Làm mới
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Đang tải dữ liệu...
          </p>
        ) : users.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Chưa có tài khoản nào.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm sm:min-w-[820px]">
              <thead className="admin-table-head hidden sm:table-header-group">
                <tr>
                  <th className="px-3 py-3">Tài khoản</th>
                  <th className="px-3 py-3">Họ và tên</th>
                  <th className="px-3 py-3">Vai trò</th>
                  <th className="px-3 py-3">Đơn vị</th>
                  <th className="px-3 py-3">Trạng thái</th>
                  <th className="px-3 py-3">Thao tác</th>
                </tr>
              </thead>

              <tbody className="block divide-y divide-slate-100 sm:table-row-group">
                {users.map((user) => (
                  <tr key={user.userId} className="admin-table-row block py-2 sm:table-row sm:py-0">
                    <td className="block px-1 py-1 font-bold sm:table-cell sm:px-3 sm:py-3 sm:font-medium">
                      {user.username}
                    </td>

                    <td className="block px-1 py-1 sm:table-cell sm:px-3 sm:py-3">
                      {user.fullName || "—"}
                    </td>

                    <td className="block px-1 py-1 sm:table-cell sm:px-3 sm:py-3">
                      <span className="text-slate-500 sm:hidden">Vai trò: </span>
                      {user.role}
                    </td>

                    <td className="block px-1 py-1 sm:table-cell sm:px-3 sm:py-3">
                      <span className="text-slate-500 sm:hidden">Đơn vị: </span>
                      {user.role === "ADMIN" ? (
                        "Tất cả đơn vị"
                      ) : (
                        <select
                          aria-label={`Đơn vị của ${user.username}`}
                          value={user.unitId || ""}
                          disabled={submitting}
                          onChange={(event) =>
                            void handleChangeUnit(user, event.target.value)
                          }
                          className="min-h-11 w-full min-w-36 rounded-lg border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm"
                        >
                          <option value="">Chưa gán</option>
                          {user.unitId &&
                            !activeUnits.some(
                              (unit) => unit.unitId === user.unitId
                            ) && (
                              <option value={user.unitId}>
                                {user.unitName || user.unitId}
                              </option>
                            )}
                          {activeUnits.map((unit) => (
                            <option key={unit.unitId} value={unit.unitId}>
                              {unit.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>

                    <td className="block px-1 py-1 sm:table-cell sm:px-3 sm:py-3">
                      <span
                        className={
                          user.status === "ACTIVE"
                            ? "rounded-full bg-green-50 px-2 py-1 text-xs text-green-700"
                            : "rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600"
                        }
                      >
                        {user.status === "ACTIVE" ? "Hoạt động" : "Đã khóa"}
                      </span>
                    </td>

                    <td className="block px-1 py-1 sm:table-cell sm:px-3 sm:py-3">
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setSelectedUser(user);
                            setNewPassword("");
                            setResetError("");
                          }}
                          className="inline-flex min-h-11 items-center rounded-lg border border-[#C5D3A0] bg-primary-light px-3 py-2 text-xs font-semibold text-primary-dark transition hover:bg-[#D5DEB6] disabled:opacity-50"
                        >
                          Đặt lại mật khẩu
                        </button>

                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleToggleStatus(user)}
                          className="inline-flex min-h-11 items-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                        >
                          {user.status === "ACTIVE" ? "Khóa" : "Mở khóa"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedUser && (
        <section className="rounded-2xl border border-[#C5D3A0] bg-[#F5F7EF] p-5 shadow-sm">
          <h3 className="font-semibold text-slate-900">
            Đặt lại mật khẩu: {selectedUser.username}
          </h3>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="password"
              minLength={12}
              maxLength={1024}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nhập mật khẩu mới, tối thiểu 12 ký tự"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
            />

            <SubmitButton
              type="button"
              onClick={() => void handleResetPassword()}
              pending={submitting}
              pendingText="Đang đặt lại..."
              className="min-h-11 w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
            >
              Xác nhận
            </SubmitButton>

            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setSelectedUser(null);
                setNewPassword("");
              }}
              className="disabled:opacity-50 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm sm:w-auto"
            >
              Hủy
            </button>
          </div>

          {resetError && (
            <p role="alert" className="mt-2 text-sm font-medium text-red-700">
              {resetError}
            </p>
          )}
        </section>
      )}

      {snackbar}
    </div>
  );
}