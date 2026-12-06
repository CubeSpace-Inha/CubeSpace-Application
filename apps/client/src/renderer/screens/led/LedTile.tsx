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
  hasPic,
  selected,
  onClick,
}: {
  name: string;
  pic: LedPic | null;
  state: ItemState;
  hasPic: boolean; // 사용자가 넣은 그림. 기본 도안은 아니다. 올리기에 실패해도 점은 남는다
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ledTile"
      aria-label={`${name}, ${STATE_TEXT[state]}`}
      data-state={state}
      aria-pressed={selected}
      onClick={onClick}
    >
      <span className="ledCube" aria-hidden="true">
        <PicView pic={pic ?? OFF} size={44} label={`${name} 그림`} />
        {hasPic && <i className="ledDot" />}
        {state === "failed" && <i className="ledBang">!</i>}
      </span>
      <span className="ledName" aria-hidden="true">
        {name}
      </span>
    </button>
  );
}
