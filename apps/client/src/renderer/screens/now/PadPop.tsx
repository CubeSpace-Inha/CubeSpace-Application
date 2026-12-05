import type { Snapshot } from "@cubespace/protocol";
import { Pop } from "../../parts/Pop";
import { padSummary } from "../../model/padSummary";
import { zones } from "../../model/zones";
import { MiniPad } from "./MiniPad";
import { PopHeader } from "./PopHeader";

// 패드를 누르면 뜨는 창(시안 popHtml() 패드 쪽): 연결 · 센서 · LED · 큐브 놓는 면, 패드 설정으로 가는 단추
export function PadPop({
  s,
  anchor,
  onClose,
  onSettings,
}: {
  s: Snapshot;
  anchor: HTMLElement;
  onClose: () => void;
  onSettings: () => void;
}) {
  const usb = s.pad.session === "up";
  const sum = padSummary(s);
  return (
    <Pop anchor={anchor}>
      <PopHeader
        tile={<MiniPad zs={usb ? zones(s) : []} />}
        title="패드"
        sub={usb ? "USB로 PC에 연결됨" : "USB가 빠져 있어요"}
        onClose={onClose}
      />
      <dl className="facts">
        <dt>큐브 연결</dt>
        <dd>
          {sum.linked} / {sum.total}
        </dd>
        <dt>광센서</dt>
        <dd>{sum.sensors}</dd>
        <dt>LED</dt>
        <dd>24 × 16칸, 밝기 {sum.brightness}%</dd>
        <dt>큐브 놓는 면</dt>
        <dd>200 × 133 mm</dd>
      </dl>
      <div className="acts">
        <button type="button" className="btn sm" onClick={onSettings}>
          패드 설정
        </button>
      </div>
    </Pop>
  );
}
