"use client";

import { useSyncExternalStore } from "react";

// Kiểm tra lại mỗi phút để năm tự đổi mà không cần tải lại trang.
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

export default function CurrentYear() {
  const year = useSyncExternalStore(
    subscribe,
    () => new Date().getFullYear(),
    () => null
  );

  return <span>{year}</span>;
}
