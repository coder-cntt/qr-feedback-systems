import type { ButtonHTMLAttributes } from "react";

type SubmitButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  pending: boolean;
  pendingText: string;
};

/**
 * Nút gửi dữ liệu. Trong lúc gửi, nút được ẩn và thay bằng thông báo
 * để không thể bấm nhiều lần.
 *
 * Hàm xử lý vẫn cần tự bỏ qua khi đang gửi, vì nhấn Enter
 * trong ô nhập có thể gửi form khi không còn nút.
 */
export default function SubmitButton({
  pending,
  pendingText,
  type = "button",
  children,
  ...props
}: SubmitButtonProps) {
  if (pending) {
    return (
      <span
        role="status"
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 px-2 text-sm font-semibold text-[#35451A]"
      >
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-[#C5D3A0] border-t-[#35451A] motion-reduce:animate-none"
        />
        {pendingText}
      </span>
    );
  }

  return (
    <button type={type} {...props}>
      {children}
    </button>
  );
}
