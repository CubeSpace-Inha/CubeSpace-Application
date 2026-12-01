import { createPortal } from "react-dom";
import type { Usage } from "@cubespace/protocol";
import { frameIcon } from "../model/held";
import { Face } from "./Face";

// 끌려오는 프리셋 줄(시안 .dghost): 마우스 아래쪽에 둔다(놓을 큐브 글자를 가리지 않게). 앱의 포함 상자 밖에 그려야 창 기준으로 놓인다.
export function DragGhost({ u, x, y }: { u: Usage; x: number; y: number }) {
  return createPortal(
    <div className="dghost" style={{ translate: `${x + 10}px ${y + 16}px` }} aria-hidden="true">
      <span>
        <Face icon={frameIcon(u.frame)} tiny />
        {u.name}
      </span>
    </div>,
    document.body,
  );
}
