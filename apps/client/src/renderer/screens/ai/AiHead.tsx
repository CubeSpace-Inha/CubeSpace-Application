import { CubeTile } from "../../parts/CubeTile";
import type { AiView } from "../../model/aiWindow";

// AI 창 머리: 큐브 글자 · 프리셋 이름 · "큐브 B, 전체 과정, 화면 오른쪽 위 칸". 창 단추와 닫기는 두지 않는다
export function AiHead({ view }: { view: AiView }) {
  const label = `큐브 ${view.cube?.name ?? ""}`;
  const title = view.name || label;
  const sub = [view.name ? label : "AI 모드", view.scope, view.cell].filter(Boolean).join(", ");
  return (
    <header className="aih">
      <CubeTile name={view.cube?.name ?? ""} color="var(--z4)" />
      <div>
        <b>{title}</b>
        <small>{sub}</small>
      </div>
    </header>
  );
}
