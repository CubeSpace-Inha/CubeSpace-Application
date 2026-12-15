import { useRef, useState, type ReactNode } from "react";
import { AiTemplateCard, type TemplateEntry } from "./AiTemplateCard";

export function TemplateCatalog({
  title,
  groups,
  query,
  onPick,
  action,
  selected,
  opened,
  locked = false,
  children,
}: {
  title: string;
  groups: { name: string; entries: TemplateEntry[] }[];
  query: string;
  onPick: (id: string) => void;
  action: ReactNode;
  selected: string;
  opened: boolean;
  locked?: boolean;
  children: ReactNode;
}) {
  const library = useRef<HTMLElement>(null);
  const lastRow = useRef<HTMLButtonElement | null>(null);
  const [category, setCategory] = useState("");
  const term = query.trim().toLocaleLowerCase();
  const matched = groups.map((group) => ({
    ...group,
    entries: group.entries.filter((entry) =>
      [entry.name, entry.description, entry.meta, entry.keywords, ...(entry.stages ?? [])]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term),
    ),
  }));
  const total = matched.reduce((n, g) => n + g.entries.length, 0);
  const visible = matched.filter((g) => !category || category === g.name);
  const count = category ? (visible[0]?.entries.length ?? 0) : total;
  const categories = [{ name: "", count: total }, ...matched.map((g) => ({ name: g.name, count: g.entries.length }))];
  const hasSelection = visible.some((group) => group.entries.some((entry) => entry.id === selected));
  function focusList() {
    requestAnimationFrame(() => {
      const el =
        (lastRow.current?.isConnected && !lastRow.current.disabled ? lastRow.current : null) ??
        library.current?.querySelector<HTMLButtonElement>('.pitem[aria-current="true"]:enabled') ??
        library.current?.querySelector<HTMLButtonElement>(".pitem:enabled") ??
        library.current?.querySelector("select");
      el?.focus();
    });
  }
  return (
    <div
      className="templateSpace"
      data-open={opened}
      onFocusCapture={(e) => {
        if (e.target === e.currentTarget) focusList();
      }}
      tabIndex={-1}
    >
      <aside ref={library} className="lib templateLib" aria-label={title + " 탐색"}>
        {action}
        <label className="templateFilter">
          보관함
          <select className="tin" value={category} disabled={locked} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c.name} value={c.name}>
                {`${c.name || title} (${c.count})`}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label={title + " 목록"} className="templateRows">
          {!count && (
            <p className="note libnote">{term ? "검색 결과가 없어요." : "이 보관함에 저장한 항목이 없어요."}</p>
          )}
          {visible
            .filter((g) => g.entries.length)
            .map((g) => (
              <section key={g.name} aria-label={g.name}>
                <h3>
                  {g.name}
                  <i>{g.entries.length}</i>
                </h3>
                {g.entries.map((entry) => (
                  <AiTemplateCard
                    key={entry.id}
                    entry={entry}
                    active={entry.id === selected}
                    disabled={locked}
                    onPick={(row) => {
                      lastRow.current = row;
                      onPick(entry.id);
                      requestAnimationFrame(() => {
                        if (library.current && !library.current.offsetWidth)
                          library.current.parentElement?.querySelector<HTMLButtonElement>(".templateBack")?.focus();
                      });
                    }}
                  />
                ))}
              </section>
            ))}
        </div>
      </aside>
      {children && (opened || hasSelection) ? (
        children
      ) : (
        <section className="templateIdle">
          <p className="note">{count ? "목록에서 내용을 확인할 템플릿을 선택하세요." : "표시할 템플릿이 없어요."}</p>
        </section>
      )}
    </div>
  );
}
