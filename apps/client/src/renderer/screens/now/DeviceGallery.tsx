import { useContext, useEffect } from "react";
import { NavIcon } from "../../layout/NavIcon";
import type { CubeSpaceApi, Snapshot } from "@cubespace/protocol";
import { cubeView } from "../../model/devices";
import { heldPreset, heldWindow } from "../../model/held";
import { cubeLabel } from "./cubeLabel";
import { CubeLeds } from "./CubeLeds";
import { PadLeds } from "./PadLeds";
import { CubeBattery } from "./CubeBattery";
import { NowUi } from "./NowUi";
import { cubeModels, padModel } from "../../model/deviceModels";
import { usePairing } from "../../hooks/usePairing";
import { freeSlot } from "../../model/pairing";
export function DeviceGallery({ s, api, toast }: { s: Snapshot; api: CubeSpaceApi; toast: (text: string) => void }) {
  const ui = useContext(NowUi),
    ready = s.pad.session === "up";
  // 장치 추가: 단추 하나로 등록을 켜고 끈다. 안내는 미등록 큐브 아래에, 결과는 알림으로 보인다(따로 뜨는 창 없음).
  // 홈을 떠나면 usePairing이 등록을 끝낸다
  const { phase, start, stop } = usePairing(s, api, (slot) => toast(`큐브 ${"ABCDEF"[slot]}를 등록했어요`));
  const placing = phase === "place";
  useEffect(() => {
    if (phase === "none") toast("켜진 미등록 큐브를 찾지 못했어요. 등록할 큐브를 켜고 다시 눌러 주세요");
  }, [phase, toast]);
  const add = () => {
    if (!ready) toast("패드를 USB로 PC에 연결해 주세요");
    else if (freeSlot(s) === undefined) toast("큐브 자리 여섯이 모두 차 있어요. 하나를 등록 해제하면 더할 수 있어요");
    else start();
  };
  // 패드가 찾은 미등록 큐브는 장치 사이(등록된 큐브 뒤)에 흐리게 보인다. 큐브는 모두 합쳐 여섯 자리까지
  const found = ready ? (s.discovered ?? []).slice(0, Math.max(0, 6 - s.cubes.length)) : [];
  return (
    <div className="home gallery-main">
      <div className="device-grid" role="group" aria-label="장치">
        <div className="gallery-device gallery-pad">
          <button
            type="button"
            className="device-button"
            data-dev="pad"
            aria-expanded={ui.sel === "pad"}
            aria-label={`패드, USB ${ready ? "연결됨" : "연결 끊김"}`}
          >
            <span className="device-art">
              <span className={`device-model device-pad ${ready ? "" : "dim"}`}>
                <img src={padModel} alt="" draggable={false} />
                <PadLeds snapshot={s} />
              </span>
            </span>
            <span className="device-name">Pad</span>
            <span className="device-meta">
              <span className={`device-state ${ready ? "" : "down"}`}>USB {ready ? "연결됨" : "연결 끊김"}</span>
            </span>
          </button>
        </div>
        {s.cubes.map((cube, i) => {
          const view = cubeView(s, cube),
            connected = ready && cube.link === "up";
          const win = heldWindow(s, cube),
            ai = heldPreset(s, cube);
          const assigned = cube.mode === "ai" ? ai : win;
          return (
            <div key={cube.slot} className={`gallery-device ${i < 3 ? "upper" : ""}`}>
              <button
                type="button"
                className={["device-button", ui.hot.has(cube.name) && "hot", ui.over === cube.name && "dover"]
                  .filter(Boolean)
                  .join(" ")}
                data-cube={cube.name}
                data-dev={cube.name}
                aria-label={cubeLabel(s, view)}
                aria-describedby={`cube-preview-${cube.slot}`}
                aria-expanded={ui.sel === cube.name}
              >
                <span className="device-art">
                  <span
                    className={["device-model device-cube", !connected && "dim", ui.finding === cube.name && "find"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <img src={cubeModels[i % cubeModels.length]} alt="" draggable={false} />
                    <CubeLeds snapshot={s} cube={cube} />
                  </span>
                </span>
                <span className="device-name">{/^CUBE\s/i.test(cube.name) ? cube.name : `CUBE ${cube.name}`}</span>
                <span className="device-meta">
                  <span
                    className={`device-state ${!connected ? "down" : ["lift", "hold"].includes(view.kind) ? "check" : ""}`}
                  >
                    {connected ? "연결됨 · " : ""}
                    {view.text}
                  </span>
                  <CubeBattery v={view} />
                </span>
                <span className="device-task">
                  {assigned ? (
                    <>
                      <b>{cube.mode === "ai" ? "AI" : "창"}</b>
                      {assigned.title}
                    </>
                  ) : (
                    "배정없음"
                  )}
                </span>
              </button>
              <div className="device-preview" id={`cube-preview-${cube.slot}`}>
                {(
                  [
                    ["창", win],
                    ["AI", ai],
                  ] as const
                ).map(([label, item]) => (
                  <span key={label}>
                    <b>{label}</b>
                    {item ? [item.title, item.sub].filter(Boolean).join(" · ") : "배정없음"}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
        {found.map((id, i) => (
          <div
            key={id}
            className={placing ? "gallery-device unreg placing" : "gallery-device unreg"}
            role="group"
            aria-label={`큐브 ${id}, 미등록`}
          >
            <span className="device-art">
              <span className="device-model device-cube">
                <img src={cubeModels[(s.cubes.length + i) % cubeModels.length]} alt="" draggable={false} />
              </span>
            </span>
            <span className="device-name">CUBE {id}</span>
            <span className="device-meta">
              <span className="device-state check">{placing ? "패드 가운데에 올려 주세요" : "미등록"}</span>
            </span>
          </div>
        ))}
      </div>
      {placing && s.pairing ? (
        <div className="pair-live">
          <span role="status">
            등록 중 {Math.min(s.pairing.done.length + 1, s.pairing.total)}/{s.pairing.total}
          </span>
          <button type="button" className="gallery-add stop" onClick={stop}>
            등록 끝내기
          </button>
        </div>
      ) : (
        <button type="button" className="gallery-add" onClick={add}>
          <NavIcon name="plus" />
          장치 추가
        </button>
      )}
    </div>
  );
}
