import { useRef } from "react";
import type { Snapshot } from "@cubespace/protocol";
import { useGlide } from "../../hooks/useGlide";
import { frameIcon } from "../../model/held";
import { presetGroups, type PresetRow } from "../../model/presets";
import { CubeTile } from "../../parts/CubeTile";
import { Face } from "../../parts/Face";

// 프리셋 화면 왼쪽 목록(시안 lib()): 사용할 프리셋과 쓰지 않는 프리셋 두 묶음. 줄을 누르면 오른쪽에 그 프리셋이 열린다.
export function PresetLib({
  s,
  selected,
  onSelect,
}: {
  s: Snapshot;
  selected: string | null;
  onSelect: (id: string) => void;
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
