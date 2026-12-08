import { Face } from "../../parts/Face";

export type TemplateEntry = {
  id: string;
  name: string;
  description: string;
  meta: string;
  keywords?: string;
  stages?: string[];
};

export function AiTemplateCard({
  entry,
  active,
  disabled,
  onPick,
}: {
  entry: TemplateEntry;
  active: boolean;
  disabled: boolean;
  onPick: (row: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      className="pitem"
      aria-label={entry.name}
      aria-current={active}
      disabled={disabled}
      onClick={(e) => onPick(e.currentTarget)}
      title={entry.name}
    >
      <Face tiny icon={entry.stages ? "code" : "doc"} />
      <b>{entry.name}</b>
      <small>{entry.meta}</small>
    </button>
  );
}
