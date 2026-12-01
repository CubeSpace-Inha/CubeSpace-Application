import type { PresetDrag } from "../../hooks/usePresetDrag";

// 끌 때 뜨는 놓을 자리 둘째: 쓰지 않는 프리셋 쪽(시안 [data-dropn]). 놓으면 담긴 큐브 모두에서 빠진다.
export function DropUnused({ drag }: { drag: PresetDrag }) {
  return (
    <div
      className={drag.over === "unused" ? "dzone dover" : "dzone"}
      role="group"
      aria-label="쓰지 않는 프리셋에 놓기"
      data-dropn=""
    >
      여기에 놓으면 모든 큐브에서 빠져요
    </div>
  );
}
