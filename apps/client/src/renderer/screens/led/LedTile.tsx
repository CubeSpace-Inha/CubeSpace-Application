import type { LedPic } from "@cubespace/protocol";
import type { ItemState } from "../../model/ledList";
import { blankPic } from "../../model/picEdit";
import { PicView } from "../../parts/PicView";

const STATE_TEXT: Record<ItemState, string> = {
  mine: "바꾼 그림",
  failed: "큐브에 못 올림",
  default: "기본",
  noIcon: "기본 아이콘 없음",
};
// 그림이 없으면 꺼진 8 × 8을 보여 준다
const OFF = blankPic();

export function LedTile({
  name,
  pic,
  state,
  selected,
  onClick,
}: {
  name: string;
  pic: LedPic | null;
  state: ItemState;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ledTile"
      aria-label={`${name}, ${STATE_TEXT[state]}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      <span className="ledCube" aria-hidden="true">
        <PicView pic={pic ?? OFF} size={44} label={`${name} 그림`} />
        {state === "mine" && <i className="ledDot" />}
        {state === "failed" && <i className="ledBang">!</i>}
      </span>
      <span className="ledName" aria-hidden="true">
        {name}
      </span>
    </button>
  );
}
