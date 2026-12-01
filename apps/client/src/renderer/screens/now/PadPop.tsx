import type { Snapshot } from "@cubespace/protocol";
import { Pop } from "../../parts/Pop";
import { cubeView } from "../../model/devices";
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
  const linked = s.cubes.map((c) => cubeView(s, c)).filter((v) => v.kind !== "lost").length;
  const bad = s.pad.badSensors.length;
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
        <dd>{usb ? linked : 0} / 6</dd>
        <dt>광센서</dt>
        <dd>{!usb ? "알 수 없음" : bad === 0 ? "77개 모두 정상" : `${77 - bad}개 정상, ${bad}개 이상`}</dd>
        <dt>LED</dt>
        <dd>24 × 16칸, 밝기 60%</dd>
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
