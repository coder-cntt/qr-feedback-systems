import { groupTopics, type Topic } from "@/lib/topics";

type Props = {
  topics: Topic[];
  value: string;
  onChange: (topicId: string) => void;
  label: string;
  disabled?: boolean;
  className?: string;
};

export default function TopicSelect({
  topics,
  value,
  onChange,
  label,
  disabled,
  className = "",
}: Props) {
  const current = topics.find((item) => item.id === value);

  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={`min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm ${className}`}
    >
      {/* Lĩnh vực đã ngừng dùng vẫn hiện ở góp ý đã chọn nó. */}
      {current && !current.active && (
        <option value={current.id}>{current.name} (ngừng dùng)</option>
      )}
      {groupTopics(topics).map(([group, items]) => (
        <optgroup key={group} label={group}>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
