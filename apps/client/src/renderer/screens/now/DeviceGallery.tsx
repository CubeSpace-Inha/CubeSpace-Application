import { useContext } from "react";
import { NavIcon } from "../../layout/NavIcon";
import type { Snapshot } from "@cubespace/protocol";
import { cubeView } from "../../model/devices";
import { heldPreset, heldWindow } from "../../model/held";
import { cubeLabel } from "./cubeLabel";
import { CubeLeds } from "./CubeLeds";
import { PadLeds } from "./PadLeds";
import { CubeBattery } from "./CubeBattery";
import { NowUi } from "./NowUi";
import pad from "../../assets/devices/pad.webp";
import one from "../../assets/devices/cube-01.webp";
import two from "../../assets/devices/cube-02.webp";
import three from "../../assets/devices/cube-03.webp";
import four from "../../assets/devices/cube-04.webp";
const images = [one, two, three, four];
export function DeviceGallery({ s, onAdd }: { s: Snapshot; onAdd: () => void }) {
  const ui = useContext(NowUi),
    ready = s.pad.session === "up";
  return (
    <div className="home gallery-main">
      <div className="device-grid" role="group" aria-label="등록된 장치">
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
                <img src={pad} alt="" draggable={false} />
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
                    <img src={images[i % images.length]} alt="" draggable={false} />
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
      </div>
      <button type="button" className="gallery-add" onClick={onAdd}>
        <NavIcon name="plus" />
        장치 추가
      </button>
    </div>
  );
}
