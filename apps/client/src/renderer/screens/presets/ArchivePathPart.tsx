type Option = { value: string; label: string };

export function ArchivePathPart({
  kind,
  value,
  options,
  disabled,
  onChange,
}: {
  kind: "preset" | "stage";
  value: string;
  options: Option[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const label = kind === "preset" ? "프리셋" : "과정";
  const current = options.find((option) => option.value === value);
  const placeholder = `${label} 선택`;
  return (
    <label className="archiveCrumb" data-kind={kind} data-empty={!current}>
      <svg className="archiveCrumbIcon" viewBox="0 0 24 24" aria-hidden="true">
        {kind === "preset" ? (
          <path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9zM3.5 7.5 12 12l8.5-4.5M12 12v9" />
        ) : (
          <path d="M6 4v10a4 4 0 0 0 4 4h8m-4-4 4 4-4 4M6 7h8m-3-3 3 3-3 3" />
        )}
      </svg>
      <span className="archiveCrumbCopy" aria-hidden="true">
        <small>{label}</small>
        <strong>{current?.label ?? placeholder}</strong>
      </span>
      <svg className="archiveCaret" viewBox="0 0 12 12" aria-hidden="true">
        <path d="m3 4.5 3 3 3-3" />
      </svg>
      <select
        aria-label={`담을 ${label}`}
        value={current?.value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
