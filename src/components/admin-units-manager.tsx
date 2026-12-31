"use client";

import { useState, type FormEvent } from "react";

import SubmitButton from "@/components/submit-button";
import {
  getErrorMessage,
  requestJson,
  useUnits,
  type Unit,
} from "@/lib/admin-client";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

export default function AdminUnitsManager() {
  const { units, loading, error: loadError, reload } = useUnits();

  const [editing, setEditing] = useState<Unit | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<Unit["type"]>("UNIT");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function resetForm() {
    setEditing(null);
    setName("");
    setDescription("");
    setType("UNIT");
  }

  async function save(method: "POST" | "PATCH", body: object) {
    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const result = await requestJson<{
        success: boolean;
        message?: string;
      }>("/api/admin/units", method, body);

      resetForm();
      setMessage(result.message || "Đã lưu đơn vị.");
      await reload();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    void (editing
      ? save("PATCH", {
          unitId: editing.unitId,
          status: editing.status,
          name,
          description,
          type,
        })
      : save("POST", { name, description, type }));
  }

  function handleToggleStatus(unit: Unit) {
    const status = unit.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

    if (
      status === "INACTIVE" &&
      !window.confirm(
        `Ngừng hoạt động đơn vị ${unit.name}? Đơn vị sẽ không nhận góp ý mới.`
      )
    ) {
      return;
    }

    void save("PATCH", { ...unit, status });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Quản lý đơn vị
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Đơn vị phụ trách hòm thư. Phòng ban cấp trên nhận góp ý do đơn vị
          kiến nghị.
        </p>
      </div>

      {(error || loadError) && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error || loadError}
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          {message}
        </div>
      )}

      <section className="admin-panel p-4 sm:p-5">
        <h3 className="font-bold text-[#35451A]">
          {editing ? `Sửa đơn vị ${editing.unitId}` : "Thêm đơn vị"}
        </h3>

        <form
          onSubmit={handleSubmit}
          className="mt-4 grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label
              htmlFor="unitName"
              className="mb-1 block text-sm font-medium"
            >
              Tên đơn vị
            </label>
            <input
              id="unitName"
              required
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="unitType"
              className="mb-1 block text-sm font-medium"
            >
              Loại
            </label>
            <select
              id="unitType"
              value={type}
              onChange={(event) =>
                setType(event.target.value as Unit["type"])
              }
              className={inputClass}
            >
              <option value="UNIT">Đơn vị cơ sở</option>
              <option value="DEPARTMENT">Phòng ban cấp trên</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="unitDescription"
              className="mb-1 block text-sm font-medium"
            >
              Mô tả (không bắt buộc)
            </label>
            <input
              id="unitDescription"
              maxLength={1000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <SubmitButton
              type="submit"
              pending={submitting}
              pendingText="Đang lưu..."
              className="admin-btn-primary min-h-11"
            >
              {editing ? "Lưu thay đổi" : "Thêm đơn vị"}
            </SubmitButton>

            {editing && (
              <button
                type="button"
                onClick={resetForm}
                disabled={submitting}
                className="admin-btn-secondary min-h-11"
              >
                Hủy
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="admin-panel p-4 sm:p-5">
        <h3 className="font-semibold text-slate-900">Danh sách đơn vị</h3>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Đang tải dữ liệu...
          </p>
        ) : units.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Chưa có đơn vị nào.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="admin-table-head">
                <tr>
                  <th className="px-3 py-3">Đơn vị</th>
                  <th className="px-3 py-3">Loại</th>
                  <th className="px-3 py-3">Hòm thư</th>
                  <th className="px-3 py-3">Tài khoản</th>
                  <th className="px-3 py-3">Đang xử lý / Tổng</th>
                  <th className="px-3 py-3">Trạng thái</th>
                  <th className="px-3 py-3">Thao tác</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {units.map((unit) => (
                  <tr key={unit.unitId} className="admin-table-row">
                    <td className="px-3 py-3">
                      <p className="font-medium">{unit.name}</p>
                      <p className="text-xs text-slate-500">
                        {unit.unitId}
                        {unit.description && ` · ${unit.description}`}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {unit.type === "DEPARTMENT"
                        ? "Phòng ban cấp trên"
                        : "Đơn vị cơ sở"}
                    </td>
                    <td className="px-3 py-3">{unit.mailboxCount}</td>
                    <td className="px-3 py-3">
                      {unit.staffCount > 0 || unit.status !== "ACTIVE" ? (
                        unit.staffCount
                      ) : (
                        <span className="font-semibold text-amber-800">
                          Chưa có
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {unit.openCount} / {unit.totalCount}
                    </td>
                    <td className="px-3 py-3">
                      {unit.status === "ACTIVE"
                        ? "Hoạt động"
                        : "Ngừng hoạt động"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setEditing(unit);
                            setName(unit.name);
                            setDescription(unit.description);
                            setType(unit.type);
                            setError("");
                            setMessage("");
                          }}
                          className="inline-flex min-h-11 items-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                        >
                          Sửa
                        </button>

                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleToggleStatus(unit)}
                          className="inline-flex min-h-11 items-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                        >
                          {unit.status === "ACTIVE"
                            ? "Ngừng hoạt động"
                            : "Kích hoạt"}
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
    </div>
  );
}
