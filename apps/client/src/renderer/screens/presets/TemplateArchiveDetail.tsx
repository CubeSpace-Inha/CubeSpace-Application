import { type ReactNode } from "react";
import { LedIcon } from "../../parts/LedIcon";

export function TemplateArchiveDetail({
  title,
  busy,
  onBack,
  children,
}: {
  title: string;
  busy?: boolean;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <section className="templatePane" aria-label={title}>
      <div className="templatePage">
        <button
          type="button"
          className="btn sm ghost templateBack"
          disabled={busy}
          onClick={(e) => {
            const parent = e.currentTarget.closest<HTMLElement>(".templateSpace");
            onBack();
            parent?.focus();
          }}
        >
          <LedIcon name="left" size={14} />
          목록으로
        </button>
        {children}
      </div>
    </section>
  );
}
