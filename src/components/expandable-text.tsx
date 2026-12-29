"use client";

import { useEffect, useId, useRef, useState } from "react";

// Rút gọn nội dung dài còn 4 dòng, chỉ hiện nút khi chữ thực sự bị cắt.
export default function ExpandableText({ text }: { text: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    const element = ref.current;

    if (!element || expanded) return;

    // ResizeObserver cũng chạy ngay lần đầu, nên đo lại được khi xoay máy.
    const observer = new ResizeObserver(() => {
      setTruncated(element.scrollHeight > element.clientHeight + 1);
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div>
      <p
        id={id}
        ref={ref}
        className={`whitespace-pre-wrap break-words text-base leading-6 text-slate-900 ${
          expanded ? "" : "line-clamp-4"
        }`}
      >
        {text}
      </p>

      {truncated && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
          className="min-h-9 text-sm font-semibold text-primary underline"
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </div>
  );
}
