import { useRef } from "react";
import type { Snapshot } from "@cubespace/protocol";
import { useGlide } from "../../hooks/useGlide";
import type { PresetDrag } from "../../hooks/usePresetDrag";
import type { Draft } from "../../model/draft";
import { frameIcon } from "../../model/held";
import { frameLabel, presetGroups, type PresetRow } from "../../model/presets";
import { CubeTile } from "../../parts/CubeTile";
import { DragGhost } from "../../parts/DragGhost";
import { Face } from "../../parts/Face";

// 프리셋 화면 왼쪽 목록(시안 lib()): [새 프리셋], 만들거나 고치는 중인 초안, 큐브 전환 목록과 보관함 두 묶음.
// 줄을 누르면 오른쪽에 그 프리셋이 열린다(초안의 줄은 selected가 "draft"). 줄을 꾹 눌러 끌면 놓을 자리가 떠서 담고 뺄 수 있다.
export function PresetLib({
  s,
  draft,
  selected,
  drag,
  onSelect,
  onNew,
  onArchive,
  onTemplates,
}: {
  s: Snapshot;
  draft: Draft | null;
  selected: string | null;
  drag: PresetDrag;
  onSelect: (id: string) => void;
  onNew: () => void;
  onArchive: () => void;
  onTemplates: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useGlide(ref, '[aria-current="true"]');
  const { used, unused } = presetGroups(s);
  const dragged = drag.on ? s.usages.find((u) => u.id === drag.id) : undefined;
  const row = ({ u, frame, holders }: PresetRow, un: boolean) => {
    const names = [...new Set(holders.map((h) => h.cube.name))];
    const label = `${u.name} 프리셋, ${frame} ${u.version}판, ${un ? "쓰지 않음" : names.length ? `큐브 ${names.join(", ")}에 담김` : "현재 배정된 큐브 없음"}`;
    return (
      <button
        key={u.id}
        data-preset-row={u.id}
        data-insert-edge={drag.placement?.anchor === u.id ? drag.placement.edge : undefined}
        type="button"
        className={["pitem", un && "un", drag.id === u.id && (drag.on ? "dsrc" : "press")].filter(Boolean).join(" ")}
        data-preset-list={un ? "unused" : "rotation"}
        aria-current={selected === u.id}
        aria-label={label}
        onClick={() => onSelect(u.id)}
        {...drag.rowProps(u.id)}
      >
        <Face icon={frameIcon(u.frame)} tiny dim={un} />
        <b>{u.name}</b>
        <small>
          {names.map((n) => (
            <CubeTile key={n} name={n} />
          ))}
          {frame}, {u.version}판
        </small>
      </button>
    );
  };
  return (
    <aside
      ref={ref}
      data-drop-over={drag.on && typeof drag.over === "string" ? drag.over : undefined}
      className="lib"
      aria-label="프리셋 목록"
    >
      <button type="button" className="btn pri presetCreate" onClick={onNew}>
        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        새 프리셋
      </button>
      <div className="presetLibraries" role="group" aria-label="프리셋 자료실">
        <button type="button" aria-haspopup="dialog" onClick={onArchive}>
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5h16v4H4zM6 9v10h12V9M10 12h4" />
          </svg>
          스킬 아카이브
        </button>
        <button type="button" onClick={onTemplates}>
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 3h12v14H8zM4 7v14h12M11 7h6M11 10h5" />
          </svg>
          AI 템플릿
        </button>
      </div>
      {draft && (
        <>
          <h3>{draft.editId ? "고치는 중" : "만드는 중"}</h3>
          <button
            type="button"
            className="pitem"
            aria-current={selected === "draft"}
            aria-label={`${draft.name || "이름 없음"} 초안, ${frameLabel(s.frames, draft.frame)}`}
            onClick={() => onSelect("draft")}
          >
            <Face icon={frameIcon(draft.frame)} tiny />
            <b>{draft.name || "이름 없음"}</b>
            <small>
              {draft.loads.map((l) => (
                <CubeTile key={l.slot} name={s.cubes.find((c) => c.slot === l.slot)?.name ?? "ABCDEF"[l.slot]!} />
              ))}
              {frameLabel(s.frames, draft.frame)}
            </small>
          </button>
        </>
      )}
      {s.usages.length === 0 ? (
        <>
          <h3>프리셋</h3>
          <p className="note libnote">아직 저장한 프리셋이 없어요.</p>
        </>
      ) : (
        <>
          <h3
            data-preset-list="rotation"
            data-insert-edge={drag.over === "rotation" && drag.placement?.anchor === null ? "after" : undefined}
            aria-label={`큐브 전환 목록 ${used.length}`}
          >
            큐브 전환 목록<i>{used.length}</i>
          </h3>
          {used.length ? (
            used.map((r) => row(r, false))
          ) : (
            <p className="note libnote" data-preset-list="rotation">
              큐브 전환 목록이 비어 있어요. 보관함에서 프리셋을 추가할 수 있어요.
            </p>
          )}
          {(unused.length > 0 || dragged) && (
            <>
              <h3
                data-preset-divider=""
                data-preset-list="unused"
                data-insert-edge={drag.over === "unused" && drag.placement?.anchor === null ? "after" : undefined}
                aria-label={`보관함 ${unused.length}`}
              >
                보관함<i>{unused.length}</i>
              </h3>
              {unused.map((r) => row(r, true))}
            </>
          )}
        </>
      )}
      {dragged && <DragGhost u={dragged} x={drag.x} y={drag.y} />}
    </aside>
  );
}
