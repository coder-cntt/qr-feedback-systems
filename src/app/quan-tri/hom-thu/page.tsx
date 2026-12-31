"use client";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import {
  FEEDBACK_STATUS_LABELS,
  getFeedbackStatusClass,
} from "@/lib/feedback-status";
import { useSnackbar } from "@/components/snackbar";
import SubmitButton from "@/components/submit-button";
import { useUnits } from "@/lib/admin-client";

type MailboxStats = {
  total: number;
  NEW: number;
  RECEIVED: number;
  IN_PROGRESS: number;
  RESOLVED: number;
  REJECTED: number;
};

type Mailbox = {
  mailboxId: string;
  name: string;
  description: string;
  location: string;
  status: "ACTIVE" | "INACTIVE";
  unitId: string;
  unitName: string;
  canEdit: boolean;
  overdueCount: number;
  stats: MailboxStats;
};

type MailboxResult = {
  success: boolean;
  message?: string;
  viewer?: { role: string; unitId: string; unitName: string };
  total?: number;
  items?: Mailbox[];
  mailbox?: Mailbox;
};

const EMPTY_STATS: MailboxStats = {
  total: 0,
  NEW: 0,
  RECEIVED: 0,
  IN_PROGRESS: 0,
  RESOLVED: 0,
  REJECTED: 0,
};

function getMailboxUrl(mailboxId: string) {
  if (typeof window === "undefined") return "";

  return `${window.location.origin}/gop-y/${encodeURIComponent(mailboxId)}`;
}

function getQrUrl(mailboxId: string) {
  const targetUrl = getMailboxUrl(mailboxId);

  return `https://api.qrserver.com/v1/create-qr-code/?size=500x500&margin=16&ecc=H&format=png&data=${encodeURIComponent(targetUrl)}`;
}

function formatNumber(value: number | undefined) {
  return (value ?? 0).toLocaleString("vi-VN");
}

function getStatusClass(status: string) {
  return status === "ACTIVE"
    ? "bg-green-100 text-green-700"
    : "bg-slate-100 text-slate-600";
}

export default function MailboxManagementPage() {
  const [mailboxes, setMailboxes] = useState<Mailbox[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const { snackbar, showSnackbar } = useSnackbar();

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("ALL");

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingMailboxId, setEditingMailboxId] = useState<string | null>(
    null
  );

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [unitId, setUnitId] = useState("");
  const [viewer, setViewer] = useState<MailboxResult["viewer"]>();
  const { units, error: unitsError } = useUnits();

  const isAdmin = viewer?.role === "ADMIN";
  const activeUnits = units.filter((unit) => unit.status === "ACTIVE");
  const staffCounts = new Map(
    units.map((unit) => [unit.unitId, unit.staffCount])
  );

  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE">("ACTIVE");

  const loadMailboxes = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/admin/mailboxes", {
        method: "GET",
        cache: "no-store",
      });

      const result: MailboxResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Không thể tải danh sách hòm thư."
        );
      }

      setMailboxes(result.items ?? []);
      setViewer(result.viewer);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi tải dữ liệu."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMailboxes();
  }, [loadMailboxes]);

  function resetForm() {
    setName("");
    setDescription("");
    setLocation("");
    setUnitId("");
    setStatus("ACTIVE");
    setEditingMailboxId(null);
    setShowCreateForm(false);
  }

  function openCreateForm() {
    setError("");
    setEditingMailboxId(null);
    setName("");
    setDescription("");
    setLocation("");
    setUnitId("");
    setStatus("ACTIVE");
    setShowCreateForm(true);
  }

  function openEditForm(mailbox: Mailbox) {
    setError("");

    if (editingMailboxId === mailbox.mailboxId) {
      setEditingMailboxId(null);
      return;
    }

    setShowCreateForm(false);
    setEditingMailboxId(mailbox.mailboxId);
    setName(mailbox.name);
    setDescription(mailbox.description || "");
    setLocation(mailbox.location || "");
    setStatus(mailbox.status);
  }

  /** ADMIN đổi đơn vị phụ trách ngay trên danh sách. */
  async function handleChangeUnit(mailbox: Mailbox, nextUnitId: string) {
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/mailboxes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: mailbox.mailboxId,
          name: mailbox.name,
          description: mailbox.description,
          location: mailbox.location,
          status: mailbox.status,
          unitId: nextUnitId,
        }),
      });

      const result: MailboxResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Không thể đổi đơn vị phụ trách.");
      }

      showSnackbar(result.message || "Đã đổi đơn vị phụ trách.");
      await loadMailboxes();
    } catch (err) {
      showSnackbar(
        err instanceof Error
          ? err.message
          : "Không thể đổi đơn vị phụ trách.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) return;

    const cleanName = name.trim();
    const cleanDescription = description.trim();
    const cleanLocation = location.trim();

    if (!cleanName || !cleanLocation) {
      setError("Vui lòng nhập tên hòm thư và địa điểm.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const isEditing = Boolean(editingMailboxId);

      const response = await fetch("/api/admin/mailboxes", {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(isEditing
            ? { mailboxId: editingMailboxId, status }
            : isAdmin
              ? { unitId }
              : {}),
          name: cleanName,
          description: cleanDescription,
          location: cleanLocation,
        }),
      });

      const result: MailboxResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
            (isEditing
              ? "Không thể cập nhật hòm thư."
              : "Không thể tạo hòm thư.")
        );
      }

      resetForm();

      showSnackbar(
        isEditing
          ? "Đã cập nhật hòm thư thành công!"
          : "Đã tạo hòm thư mới thành công!"
      );

      await loadMailboxes();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi. Vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyUrl(mailboxId: string) {
    const url = getMailboxUrl(mailboxId);

    try {
      await navigator.clipboard.writeText(url);
      showSnackbar("Đã sao chép liên kết hòm thư!");
    } catch {
      showSnackbar(
        "Không thể sao chép đường dẫn. Vui lòng thử lại.",
        "error"
      );
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function generateAllQrImages() {
      const results = await Promise.all(
        mailboxes.map(async (mailbox) => {
          try {
            const url = getMailboxUrl(mailbox.mailboxId);

            const image = await generateQrWithLogo(url);

            return {
              mailboxId: mailbox.mailboxId,
              image,
            };
          } catch (error) {
            console.error(
              `Không thể tạo mã QR cho hòm thư ${mailbox.mailboxId}:`,
              error,
            );

            return null;
          }
        }),
      );

      if (cancelled) return;

      const images: Record<string, string> = {};

      for (const result of results) {
        if (result) {
          images[result.mailboxId] = result.image;
        }
      }

      setQrImages(images);
    }

    void generateAllQrImages();

    return () => {
      cancelled = true;
    };
  }, [mailboxes]);
  
function handleDownloadQr(mailboxId: string) {
  const qrImage = qrImages[mailboxId];

  if (!qrImage) {
    alert("Mã QR đang được tạo. Vui lòng thử lại sau.");
    return;
  }

  const link = document.createElement("a");

  link.href = qrImage;
  link.download = `QR-${mailboxId}.png`;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

  const filteredMailboxes = mailboxes.filter((mailbox) => {
    const keyword = search.trim().toLowerCase();

    const matchesSearch =
      !keyword ||
      mailbox.name.toLowerCase().includes(keyword) ||
      mailbox.mailboxId.toLowerCase().includes(keyword) ||
      mailbox.location.toLowerCase().includes(keyword);

    const matchesStatus =
      filterStatus === "ALL" || mailbox.status === filterStatus;

    return matchesSearch && matchesStatus;
  });

  const totalFeedbacks = mailboxes.reduce(
    (sum, mailbox) => sum + (mailbox.stats?.total ?? 0),
    0
  );

  const activeCount = mailboxes.filter(
    (mailbox) => mailbox.status === "ACTIVE"
  ).length;

  const inactiveCount = mailboxes.length - activeCount;

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();

      image.onload = () => resolve(image);
      image.onerror = () => {
        reject(new Error(`Không thể tải hình ảnh: ${src}`));
      };

      image.src = src;
    });
  }

  async function generateQrWithLogo(url: string): Promise<string> {
    const canvasSize = 800;

    // Tạo mã QR với mức sửa lỗi cao nhất.
    const qrDataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: "H",
      type: "image/png",
      width: canvasSize,
      margin: 4,
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    });

    // Tải mã QR và logo.
    const [qrImage, logoImage] = await Promise.all([
      loadImage(qrDataUrl),
      loadImage("/branding/logo-su-doan-330.png"),
    ]);

    const canvas = document.createElement("canvas");
    canvas.width = canvasSize;
    canvas.height = canvasSize;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Không thể tạo ảnh mã QR.");
    }

    // Vẽ mã QR.
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, canvasSize, canvasSize);
    context.drawImage(qrImage, 0, 0, canvasSize, canvasSize);

    // Kích thước logo và nền trắng ở chính giữa.
    const logoSize = 64;
    const backgroundSize = 84;

    const center = canvasSize / 2;

    // Vẽ nền trắng để logo không bị lẫn với các ô QR.
    context.fillStyle = "#FFFFFF";
    context.fillRect(
      center - backgroundSize / 2,
      center - backgroundSize / 2,
      backgroundSize,
      backgroundSize,
    );

    // Vẽ logo chính giữa mã QR.
    context.drawImage(
      logoImage,
      center - logoSize / 2,
      center - logoSize / 2,
      logoSize,
      logoSize,
    );

    // Xuất thành một ảnh PNG duy nhất.
    return canvas.toDataURL("image/png");
  }
  function renderMailboxForm(isEditing: boolean, mailboxId?: string) {
    return (
      <section className="border-t border-primary/20 bg-primary-light/10 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-900">
              {isEditing ? "Chỉnh sửa thông tin hòm thư" : "Tạo hòm thư mới"}
            </h4>

            <p className="mt-1 text-xs text-slate-500">
              {isEditing
                ? `Mã hòm thư: ${mailboxId}`
                : "Mã hòm thư sẽ được hệ thống tự động tạo."}
            </p>
          </div>

          <button
            type="button"
            onClick={resetForm}
            disabled={submitting}
            className="min-h-11 shrink-0 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-white"
          >
            Đóng
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor={`mailboxName-${isEditing ? mailboxId : "new"}`}
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Tên hòm thư <span className="text-red-500">*</span>
            </label>

            <input
              id={`mailboxName-${isEditing ? mailboxId : "new"}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              required
              disabled={submitting}
              placeholder="Ví dụ: Hòm thư Phòng Công tác sinh viên"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor={`mailboxLocation-${isEditing ? mailboxId : "new"}`}
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Địa điểm <span className="text-red-500">*</span>
            </label>

            <input
              id={`mailboxLocation-${isEditing ? mailboxId : "new"}`}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              maxLength={300}
              required
              disabled={submitting}
              placeholder="Ví dụ: Tầng 1, khu nhà A"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor={`mailboxDescription-${isEditing ? mailboxId : "new"}`}
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Mô tả
            </label>

            <textarea
              id={`mailboxDescription-${isEditing ? mailboxId : "new"}`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              rows={3}
              disabled={submitting}
              placeholder="Mô tả mục đích hoặc thông tin của hòm thư..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            />
          </div>

          {!isEditing &&
            (isAdmin ? (
              <div>
                <label
                  htmlFor="mailboxUnit-new"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Đơn vị phụ trách
                </label>

                <select
                  id="mailboxUnit-new"
                  value={unitId}
                  onChange={(event) => setUnitId(event.target.value)}
                  disabled={submitting}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary sm:text-sm"
                >
                  <option value="">Chưa gán, góp ý về ADMIN</option>
                  {activeUnits.map((unit) => (
                    <option key={unit.unitId} value={unit.unitId}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                Đơn vị phụ trách:{" "}
                <strong>{viewer?.unitName || "chưa được gán"}</strong>
              </p>
            ))}

          {isEditing && (
            <div>
              <label
                htmlFor={`mailboxStatus-${mailboxId}`}
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Trạng thái
              </label>

              <select
                id={`mailboxStatus-${mailboxId}`}
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as "ACTIVE" | "INACTIVE")
                }
                disabled={submitting}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-primary sm:text-sm"
              >
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="INACTIVE">Ngừng hoạt động</option>
              </select>

              <p className="mt-2 text-xs text-slate-500">
                Hòm thư ngừng hoạt động sẽ không còn nhận góp ý mới,
                nhưng dữ liệu góp ý cũ vẫn được giữ lại.
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={resetForm}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Hủy
            </button>

            <SubmitButton
              type="submit"
              pending={submitting}
              pendingText="Đang lưu..."
              className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isEditing ? "Lưu thay đổi" : "Tạo hòm thư"}
            </SubmitButton>
          </div>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Tiêu đề */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-sans text-2xl font-extrabold tracking-tight text-[#384016]">
            Quản lý hòm thư QR
          </h2>

          <p className="mt-2 text-sm leading-6 text-slate-600">
            {isAdmin
              ? "Gán mỗi hòm thư cho một đơn vị. Góp ý mới sẽ tự về đơn vị đó."
              : "Bạn xem được mọi hòm thư và chỉnh sửa hòm thư của đơn vị mình."}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="w-full sm:w-auto inline-flex min-h-11 items-center justify-center rounded-xl bg-[#4B5320] px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#384016] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A9A52] focus-visible:ring-offset-2"
        >
          + Tạo hòm thư mới
        </button>
      </div>

      {/* Lỗi tải dữ liệu */}
      {error && !showCreateForm && !editingMailboxId && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {unitsError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          {unitsError}
        </div>
      )}

      {/* Form tạo mới */}
      {showCreateForm && (
        <div className="overflow-hidden rounded-xl border border-primary/20 bg-white shadow-sm">
          {renderMailboxForm(false)}
        </div>
      )}

      {/* Thống kê */}
      <section className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
      {[
        {
          label: "Tổng hòm thư",
          value: mailboxes.length,
          icon: "▤",
          color: "border-slate-200 bg-slate-50 text-slate-800",
          iconColor: "bg-slate-200 text-slate-700",
        },
        {
          label: "Đang hoạt động",
          value: activeCount,
          icon: "✓",
          color: "border-emerald-200 bg-emerald-50 text-emerald-800",
          iconColor: "bg-emerald-100 text-emerald-700",
        },
        {
          label: "Ngừng hoạt động",
          value: inactiveCount,
          icon: "Ⅱ",
          color: "border-amber-200 bg-amber-50 text-amber-800",
          iconColor: "bg-amber-100 text-amber-700",
        },
        {
          label: "Tổng lượt góp ý",
          value: totalFeedbacks,
          icon: "✉",
          color: "border-[#DCE4C8] bg-[#F3F5E9] text-[#4B5320]",
          iconColor: "bg-[#E3E9CC] text-[#4B5320]",
        },
      ].map((item) => (
        <div
          key={item.label}
          className={`min-h-[112px] rounded-2xl border p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5 ${item.color}`}
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">{item.label}</p>

            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-base sm:h-10 sm:w-10 sm:text-lg font-bold ${item.iconColor}`}
            >
              {item.icon}
            </span>
          </div>

          <p className="mt-2 text-2xl font-extrabold tabular-nums sm:text-3xl">
            {formatNumber(item.value)}
          </p>
        </div>
      ))}
    </section>

      {/* Tìm kiếm và lọc */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[#DCE4C8] bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm theo tên, mã hoặc địa điểm..."
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-base text-slate-800 sm:text-sm outline-none transition placeholder:text-slate-400 focus:border-[#7A8740] focus:bg-white focus:ring-2 focus:ring-[#7A8740]/20"
        />

        <select
          value={filterStatus}
          onChange={(event) => setFilterStatus(event.target.value)}
          className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-base font-medium text-slate-700 outline-none sm:text-sm transition focus:border-[#7A8740] focus:ring-2 focus:ring-[#7A8740]/20 sm:w-auto"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="INACTIVE">Ngừng hoạt động</option>
        </select>

        <button
          type="button"
          onClick={() => void loadMailboxes()}
          disabled={loading}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#DCE4C8] bg-[#F3F5E9] px-5 py-2.5 text-sm font-bold text-[#4B5320] transition hover:bg-[#E7EBCF] disabled:cursor-not-allowed disabled:opacity-50"
        >
          ↻ Làm mới
        </button>
      </section>

      {/* Danh sách */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Đang tải danh sách hòm thư...
        </div>
      ) : filteredMailboxes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="font-semibold text-slate-700">
            {mailboxes.length === 0
              ? "Chưa có hòm thư nào."
              : "Không tìm thấy hòm thư phù hợp."}
          </p>

          {mailboxes.length === 0 && (
            <p className="mt-2 text-sm text-slate-500">
              Hãy tạo hòm thư đầu tiên để bắt đầu tiếp nhận góp ý.
            </p>
          )}
        </div>
      ) : (
        <section className="space-y-4">
          {filteredMailboxes.map((mailbox) => {
            const stats = mailbox.stats ?? EMPTY_STATS;
            const mailboxUrl = getMailboxUrl(mailbox.mailboxId);
            const isEditing = editingMailboxId === mailbox.mailboxId;

            return (
              <article
                key={mailbox.mailboxId}
                className="overflow-hidden rounded-2xl border border-[#DCE4C8] bg-white shadow-sm transition duration-200 hover:border-[#AAB785] hover:shadow-lg"
              >
                <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_210px] lg:gap-8">
                  {/* Thông tin */}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words text-lg font-extrabold tracking-tight text-[#384016]">
                        {mailbox.name}
                      </h3>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusClass(mailbox.status)}`}
                      >
                        {mailbox.status === "ACTIVE"
                          ? "Đang hoạt động"
                          : "Ngừng hoạt động"}
                      </span>
                    </div>

                    <p className="mt-2 inline-flex max-w-full break-all rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                      Mã: {mailbox.mailboxId}
                    </p>

                    <p className="mt-3 flex flex-wrap items-center gap-1 break-words text-sm text-slate-700">
                      <span className="font-semibold">Địa điểm:</span>{" "}
                      {mailbox.location || "Chưa cập nhật"}
                    </p>

                    {mailbox.description && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-500">
                        {mailbox.description}
                      </p>
                    )}

                    {/* Đơn vị phụ trách */}
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <label
                        htmlFor={`unit-${mailbox.mailboxId}`}
                        className="shrink-0 text-sm font-semibold text-slate-700"
                      >
                        Đơn vị phụ trách:
                      </label>

                      {isAdmin ? (
                        <select
                          id={`unit-${mailbox.mailboxId}`}
                          value={mailbox.unitId}
                          onChange={(event) =>
                            void handleChangeUnit(mailbox, event.target.value)
                          }
                          disabled={submitting}
                          className={`min-h-11 w-full rounded-lg border px-3 py-2 text-base sm:max-w-xs sm:text-sm ${
                            mailbox.unitId
                              ? "border-slate-300 bg-white"
                              : "border-orange-400 bg-orange-50"
                          }`}
                        >
                          <option value="">Chưa có đơn vị</option>
                          {mailbox.unitId &&
                            !activeUnits.some(
                              (unit) => unit.unitId === mailbox.unitId
                            ) && (
                              <option value={mailbox.unitId}>
                                {mailbox.unitName}
                              </option>
                            )}
                          {activeUnits.map((unit) => (
                            <option key={unit.unitId} value={unit.unitId}>
                              {unit.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          id={`unit-${mailbox.mailboxId}`}
                          className="text-sm font-semibold text-[#35451A]"
                        >
                          {mailbox.unitName || "Chưa có đơn vị"}
                        </span>
                      )}

                      {mailbox.overdueCount > 0 && (
                        <span className="w-fit rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                          {formatNumber(mailbox.overdueCount)} góp ý quá hạn
                        </span>
                      )}
                    </div>

                    {isAdmin && !mailbox.unitId && (
                      <p className="mt-2 text-sm text-orange-800">
                        Góp ý của hòm thư này đang về ADMIN.
                      </p>
                    )}

                    {isAdmin && staffCounts.get(mailbox.unitId) === 0 && (
                      <p className="mt-2 text-sm text-orange-800">
                        {mailbox.unitName} chưa có tài khoản STAFF nên chưa ai
                        xử lý góp ý.
                      </p>
                    )}

                    {/* Thống kê góp ý */}
                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-xs font-semibold text-slate-500">
                          Tổng góp ý
                        </p>
                        <p className="mt-2 text-2xl font-extrabold text-slate-800">
                          {formatNumber(stats.total)}
                        </p>
                      </div>

                      {Object.entries(FEEDBACK_STATUS_LABELS).map(([key, label]) => {
                        return (
                          <div
                            key={key}
                            className={`rounded-xl border p-3 ${getFeedbackStatusClass(key)}`}
                          >
                            <p className="text-xs font-semibold">
                              {label}
                            </p>
                            <p className="mt-2 text-xl font-extrabold">
                              {formatNumber(
                                stats[key as keyof MailboxStats] as number
                              )}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Đường dẫn */}
                    <div className="mt-5">
                      <p className="text-xs font-semibold text-slate-500">
                        ĐƯỜNG DẪN GỬI GÓP Ý
                      </p>

                      <p className="mt-1 break-all rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                        {mailboxUrl}
                      </p>
                    </div>
  
                    {/* Thao tác */}
                    <div className="mt-5 flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(mailbox.mailboxId)}
                        className="w-full sm:w-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#C5D3A0] bg-primary-light px-4 py-2.5 text-sm font-bold text-primary-dark transition hover:border-[#AAB785] hover:bg-[#D5DEB6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82964B]"
                      >
                        <span aria-hidden="true">⧉</span>
                        <span>Sao chép đường dẫn</span>
                      </button>

                      {mailbox.canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditForm(mailbox)}
                        className={`w-full sm:w-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 ${
                          isEditing
                            ? "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 focus-visible:ring-slate-300"
                            : "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300 hover:bg-amber-100 focus-visible:ring-amber-300"
                        }`}
                      >
                        <span aria-hidden="true">✎</span>
                        <span>{isEditing ? "Đóng chỉnh sửa" : "Chỉnh sửa"}</span>
                      </button>
                      )}

                      <a
                        href={mailboxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full sm:w-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                      >
                        <span aria-hidden="true">↗</span>
                        <span>Mở trang góp ý</span>
                      </a>
                    </div>
                  </div>

                  {/* QR Code */}
                  <div className="flex flex-col items-center justify-start rounded-2xl border border-[#DCE4C8] bg-[#F7F8F1] p-5">
                    <p className="mb-3 text-sm font-semibold text-slate-700">
                      Mã QR hòm thư
                    </p>

                    <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                      <div className="flex h-40 w-40 items-center justify-center overflow-hidden rounded-lg bg-white">
                        {qrImages[mailbox.mailboxId] ? (
                          <img
                            src={qrImages[mailbox.mailboxId]}
                            alt={`Mã QR ${mailbox.mailboxId}`}
                            width={160}
                            height={160}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="text-center text-xs text-gray-500">
                            Đang tạo mã QR...
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadQr(mailbox.mailboxId)
                      }
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[#4B5320] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#2F3A14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A9A52] focus-visible:ring-offset-2"
                    >
                      Tải ảnh QR
                    </button>
                  </div>
                </div>

                {/* Form chỉnh sửa ngay trong hòm thư */}
                {isEditing && renderMailboxForm(true, mailbox.mailboxId)}
              </article>
            );
          })}
        </section>
      )}

      <p className="text-xs leading-6 text-slate-600">
        Lưu ý: Hòm thư không bị xóa khỏi hệ thống. Khi chuyển sang trạng thái
        ngừng hoạt động, dữ liệu góp ý cũ vẫn được bảo toàn.
      </p>

      {snackbar}
    </div>
  );
}
