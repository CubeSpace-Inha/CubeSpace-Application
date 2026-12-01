import { useRef } from "react";
import { FRAMES, type Snapshot } from "@cubespace/protocol";
import { useGlide } from "../../hooks/useGlide";
import type { Draft } from "../../model/draft";
import { frameIcon } from "../../model/held";
import { presetGroups, type PresetRow } from "../../model/presets";
import { CubeTile } from "../../parts/CubeTile";
import { Face } from "../../parts/Face";

// 프리셋 화면 왼쪽 목록(시안 lib()): [새 프리셋], 만들거나 고치는 중인 초안, 사용할 프리셋과 쓰지 않는 프리셋 두 묶음.
// 줄을 누르면 오른쪽에 그 프리셋이 열린다(초안의 줄은 selected가 "draft").
export function PresetLib({
  s,
  draft,
  selected,
  onSelect,
  onNew,
}: {
  s: Snapshot;
  draft: Draft | null;
  selected: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useGlide(ref, '[aria-current="true"]');
  const { used, unused } = presetGroups(s);
  const row = ({ u, frame, holders }: PresetRow, un: boolean) => {
    const names = [...new Set(holders.map((h) => h.cube.name))];
    const label = `${u.name} 프리셋, ${frame} 틀 ${u.version}판, ${un ? "쓰지 않음" : `큐브 ${names.join(", ")}에 담김`}`;
    return (
      <button
        key={u.id}
        type="button"
        className={un ? "pitem un" : "pitem"}
        aria-current={selected === u.id}
        aria-label={label}
        onClick={() => onSelect(u.id)}
      >
        <Face icon={frameIcon(u.frame)} tiny dim={un} />
        <b>{u.name}</b>
        <small>
          {names.map((n) => (
            <CubeTile key={n} name={n} />
          ))}
          {frame} 틀, {u.version}판
        </small>
      </button>
    );
  };
  return (
    <aside ref={ref} className="lib" aria-label="프리셋 목록">
      <button type="button" className="btn" onClick={onNew}>
        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        새 프리셋
      </button>
      {draft && (
        <>
          <h3>{draft.editId ? "고치는 중" : "만드는 중"}</h3>
          <button
            type="button"
            className="pitem"
            aria-current={selected === "draft"}
            aria-label={`${draft.name || "이름 없음"} 초안, ${FRAMES[draft.frame].name} 틀`}
            onClick={() => onSelect("draft")}
          >
            <Face icon={frameIcon(draft.frame)} tiny />
            <b>{draft.name || "이름 없음"}</b>
            <small>
              {draft.loads.map((l) => (
                <CubeTile key={l.slot} name={s.cubes.find((c) => c.slot === l.slot)?.name ?? "ABCDEF"[l.slot]!} />
              ))}
              {FRAMES[draft.frame].name} 틀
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
          <h3 aria-label={`사용할 프리셋 ${used.length}`}>
            사용할 프리셋<i>{used.length}</i>
          </h3>
          {used.length ? (
            used.map((r) => row(r, false))
          ) : (
            <p className="note libnote">큐브에 담은 프리셋이 없어요. 프리셋을 열어 큐브에 담으면 여기로 올라와요.</p>
          )}
          {unused.length > 0 && (
            <>
              <h3 aria-label={`쓰지 않는 프리셋 ${unused.length}`}>
                쓰지 않는 프리셋<i>{unused.length}</i>
              </h3>
              {unused.map((r) => row(r, true))}
            </>
          )}
        </>
      )}
    </aside>
  );
}
