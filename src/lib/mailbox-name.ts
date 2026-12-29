// Chỉ thêm "Hòm thư" khi tên chưa bắt đầu bằng "Hòm thư" hoặc "Hộp thư".
export function formatMailboxName(name: string) {
  const trimmed = name.trim().normalize("NFC");

  return /^(hòm|hộp) thư(\s|$)/i.test(trimmed) ? trimmed : `Hòm thư ${trimmed}`;
}
