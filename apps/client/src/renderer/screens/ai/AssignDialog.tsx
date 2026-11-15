import { useState, type CSSProperties } from "react";
import type { Cube, Snapshot, Usage } from "@cubespace/protocol";
import { Dialog } from "../../components/Dialog";
import { cubeCol, linked } from "../../model/ai";
import { cubeSettingText } from "../../model/usages";
import "../../components/PillTabs.css";
import "./AssignDialog.css";

type Props = { s: Snapshot; usage: Usage | null; onClose: () => void; onAdd: (cube: Cube, stage: string) => void };

// 용도를 어느 큐브에 담을까: 단계 하나 / 사이클 전체를 고르고 큐브를 누르면 그 큐브의 전환 목록 끝에 덧붙는다
export function AssignDialog({ s, usage: u, onClose, onAdd }: Props) {
  const [whole, setWhole] = useState(true);
  const [stage, setStage] = useState<string | null>(null);
  const key = stage ?? u?.stages[0]?.key ?? "all";
  const radio = (on: boolean, name: string, click: () => void) => (
    <button key={name} type="button" role="radio" aria-checked={on} className={on ? "on" : undefined} onClick={click}>
      {name}
    </button>
  );
  return (
    <Dialog open={!!u} onClose={onClose} title={u ? `${u.name} · 어느 큐브에?` : ""}>
      <div className="ptabs" role="radiogroup" aria-label="담을 범위">
        {radio(!whole, "단계 하나", () => setWhole(false))}
        {radio(whole, "사이클 전체", () => setWhole(true))}
      </div>
      {!whole && u && (
        <div className="ptabs" role="radiogroup" aria-label="단계">
          {u.stages.map((x) => radio(x.key === key, x.title, () => setStage(x.key)))}
        </div>
      )}
      <div className="aopts">
        {s.cubes.filter(linked).map((c) => (
          <button key={c.slot} type="button" className="aopt" onClick={() => onAdd(c, whole ? "all" : key)}>
            <span className="tok" style={{ "--c": cubeCol(c) } as CSSProperties}>
              {c.name}
            </span>
            <span className="oc">
              <b>큐브 {c.name}</b>
              <small>{cubeSettingText(s, c) ?? "세팅 없음"}</small>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
