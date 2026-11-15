import { useState, type CSSProperties } from "react";
import type { Snapshot, Usage } from "@cubespace/protocol";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { cubeCol } from "../../model/ai";
import { usageRows } from "../../model/usages";
import "./UsageList.css";

type Props = { s: Snapshot; onPreview: (u: Usage) => void; onAdd: (u: Usage) => void; onDelete: (u: Usage) => void };

// 저장한 용도 목록(시안 .alist · .arow): 줄을 누르면 미리보기, 오른쪽에 큐브에 담기 · 지우기(한 번 더 눌러야 지움)
export function UsageList({ s, onPreview, onAdd, onDelete }: Props) {
  const [arm, setArm] = useState<string | null>(null);
  const rows = usageRows(s);
  if (!rows.length)
    return <p className="uempty">아직 저장한 용도가 없어요. 위에 용도를 적고 세팅을 만들면 여기에 모여요.</p>;

  const del = (u: Usage) => {
    if (arm !== u.id) return setArm(u.id);
    setArm(null);
    onDelete(u);
  };

  return (
    <div className="alist">
      {rows.map(({ u, frame, chips, meta, flags, holders }) => (
        <div key={u.id} className="arow-wrap">
          <button type="button" className="arow" aria-label={`${u.name} 미리보기`} onClick={() => onPreview(u)}>
            <span className="oc">
              <b>{u.name}</b>
              <small>
                {frame} · {meta}
              </small>
              <span className="mems">
                {chips.map((t) => (
                  <span key={t} className="mem">
                    {t}
                  </span>
                ))}
              </span>
              <span className="mems">
                {flags.map((t) => (
                  <Badge key={t} tone="warn">
                    {t}
                  </Badge>
                ))}
                {holders.length ? (
                  holders.map((h) => (
                    <span
                      key={`${h.cube.slot}-${h.label}`}
                      className={h.now ? "atag now" : "atag"}
                      style={{ "--c": cubeCol(h.cube) } as CSSProperties}
                    >
                      큐브 {h.cube.name} · {h.label}
                      {h.now && " · 지금"}
                    </span>
                  ))
                ) : (
                  <span className="atag none">배정 없음</span>
                )}
              </span>
            </span>
          </button>
          <Button size="sm" aria-label={`${u.name} 큐브에 담기`} onClick={() => onAdd(u)}>
            큐브에 담기
          </Button>
          <Button
            size="sm"
            variant={arm === u.id ? "danger" : "sub"}
            aria-label={`${u.name} 지우기`}
            onClick={() => del(u)}
          >
            {arm === u.id ? "한 번 더 눌러 지우기" : "지우기"}
          </Button>
        </div>
      ))}
    </div>
  );
}
