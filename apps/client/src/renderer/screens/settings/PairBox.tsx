import { usePairing } from "../../hooks/usePairing";
import { freeSlot, placeText } from "../../model/pairing";
import type { GroupProps } from "./GroupProps";

// 장치 추가(시안 장치 추가 줄): 빈 자리가 있으면 등록을 시작하고, 시작하면 켜진 미등록 큐브를 확인점에 올린 순서대로 등록한다.
// 자리가 다 찼으면 시안의 안내 글만 보인다. 이 상자를 떠나면(usePairing) 등록을 끝낸다
export function PairBox({ s, api, toast }: GroupProps) {
  const { phase, start, stop } = usePairing(s, api, (slot) => toast(`큐브 ${"ABCDEF"[slot]}를 등록했어요`));
  const note =
    s.pairing && phase === "place"
      ? placeText(s.pairing)
      : phase === "done"
        ? "큐브를 모두 등록했어요."
        : phase === "none"
          ? "켜진 큐브를 찾지 못했어요. 등록할 큐브를 켜고 다시 시작해 주세요."
          : freeSlot(s) === undefined
            ? "큐브 자리 여섯이 모두 차 있어요. 하나를 등록 해제하면 새 큐브를 더할 수 있어요."
            : "켜진 새 큐브를 패드 가운데에 하나씩 놓으세요. 큐브 윗면이 깜빡이면 등록된 거예요.";
  const canStart = phase === "idle" && freeSlot(s) !== undefined;
  return (
    <>
      <p className="note">{note}</p>
      {(canStart || phase === "place") && (
        <div className="acts">
          {canStart ? (
            <button type="button" className="btn pri sm pairStart" onClick={start}>
              큐브 등록 시작
            </button>
          ) : (
            <button type="button" className="btn sm" onClick={stop}>
              등록 끝내기
            </button>
          )}
        </div>
      )}
      <ol className="steps3">
        <li>
          <b>패드 연결</b>USB로 PC에 꽂아요
        </li>
        <li>
          <b>큐브 등록</b>켜진 큐브를 패드 가운데에 놓아요
        </li>
        <li>
          <b>자리 확인</b>큐브 윗면의 깜빡임을 확인해요
        </li>
      </ol>
    </>
  );
}
