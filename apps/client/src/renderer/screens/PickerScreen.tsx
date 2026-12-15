import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { windowAppPic, type CubeSpaceApi, type PickerItem, type Snapshot } from "@cubespace/protocol";
import { LedIcon } from "../cube/LedIcon";
import { ICON_ROWS, picPixels, toPixels } from "../cube/led";
import { useSnapshot } from "../hooks/useSnapshot";
import { useWindowIcons } from "../hooks/useWindowIcons";
import { readSaved } from "../hooks/useTheme";
import { cubeLine, NEUTRAL } from "../model/cubeColor";
import { noticeText } from "../model/notice";
import { CONFIRM_MS, pickerView } from "../model/picker";
import "./PickerScreen.css";

const NONE = "none"; // core의 묶지 않음 줄
const FRAME_ICON: Partial<Record<string, keyof typeof ICON_ROWS>> = { dev: "code", lecture: "doc", quick: "doc" };

// 아이콘을 모르는 틀(라이브러리에서 새로 온 틀)과 사라진 프리셋은 기본 틀 아이콘
function tileIcon(s: Snapshot, kind: "window" | "usage", i: PickerItem) {
  if (i.id === NONE) return null;
  if (kind === "window") {
    const w = s.windows.find((x) => x.id === i.id) ?? { app: i.app ?? "" };
    const pic = windowAppPic(s.led.apps, w, s.appIconCatalog);
    return pic ? picPixels(pic) : toPixels(ICON_ROWS.frame);
  }
  const frame = s.usages.find((u) => u.id === i.id.split("|")[0])?.frame;
  return toPixels(ICON_ROWS[FRAME_ICON[frame ?? ""] ?? "frame"]);
}

// 큐브를 돌려 고르는 중에 모니터 가운데 뜨는 목록. 보기만 하고 클릭·키 입력은 받지 않는다.
export function PickerScreen({ api }: { api: CubeSpaceApi }) {
  const { snapshot } = useSnapshot(api);
  const appIcons = useWindowIcons(api, snapshot);
  const [now, setNow] = useState(() => Date.now());
  const waiting = snapshot?.picker?.level === 0;
  const note = snapshot ? noticeText(snapshot) : null;
  const shown = !!snapshot?.picker || !!note;
  // 0으로 세워 확정을 기다리는 동안만 남은 시간을 다시 계산한다
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [waiting]);
  // 앱에서 고른 테마를 따른다. 목록이나 알림이 뜰 때마다 다시 읽는다
  useEffect(() => {
    const saved = readSaved();
    if (saved) document.documentElement.dataset.theme = saved;
    else delete document.documentElement.dataset.theme;
  }, [shown]);

  const belt = useRef<HTMLUListElement>(null);
  const view = snapshot ? pickerView(snapshot, now) : null;
  const picker = snapshot?.picker ?? null;
  const index = view?.tiles.findIndex((t) => t.on) ?? -1;

  const caption = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const cap = caption.current;
    const label = cap?.firstElementChild as HTMLElement | null;
    if (!cap || !label || !view) return;
    const center = (cap.clientWidth * (index + 0.5)) / view.tiles.length;
    label.style.left = `${Math.max(0, Math.min(center - label.offsetWidth / 2, cap.clientWidth - label.offsetWidth))}px`;
  });
  const previous = useRef<typeof picker>(null);
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = picker;
    if (!old || !picker || !belt.current || old.index === picker.index || !picker.level) return;
    const n = picker.items.length;
    const direction = Math.sign(picker.level);
    if (
      old.slot !== picker.slot ||
      old.kind !== picker.kind ||
      old.items.length !== n ||
      (old.index + direction + n) % n !== picker.index ||
      old.items.some((item, i) => item.id !== picker.items[i]?.id) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    belt.current.animate([{ transform: `translateX(${(direction * 100) / n}%)` }, { transform: "translateX(0)" }], {
      duration: 180,
      easing: "ease-out",
    });
  }, [picker]);

  if (snapshot && note && !picker)
    return (
      <div className="picklist">
        <p className="pnote" role="status">
          {note}
        </p>
      </div>
    );
  if (!snapshot || !picker || !view) return null;
  const cube = snapshot.cubes.find((c) => c.slot === picker.slot)!;
  const count = view.tiles.length;
  const style = {
    "--c": cubeLine(snapshot, cube) ?? NEUTRAL,
    "--count": count,
    "--anchor": index,
    "--preferred-step": `${118 * Math.min(1, Math.sqrt(5 / count))}px`,
  } as CSSProperties;
  const icon = (item: PickerItem) => {
    const url = picker.kind === "window" ? appIcons.get(item.id) : null;
    if (url) return <img className="papp" src={url} alt="" draggable={false} />;
    const pixels = tileIcon(snapshot, picker.kind, item);
    return pixels ? <LedIcon pixels={pixels} size={88} /> : <span className="pempty" aria-hidden="true" />;
  };
  const { title, sub } = view.tiles[index]!.item;
  const label = (i: PickerItem) => (i.sub ? `${i.title} · ${i.sub}` : i.title);

  return (
    <div className="picklist" style={style}>
      <div className="ptrack">
        <div className="pclip">
          <ul ref={belt} className="ptiles" role="listbox" aria-orientation="horizontal" aria-label={view.head}>
            <li className="pghost before" aria-hidden="true">
              {icon(view.tiles[count - 1]!.item)}
            </li>
            {view.tiles.map(({ item, on }) => (
              <li
                key={item.id}
                role="option"
                aria-selected={on}
                aria-label={label(item)}
                className={on ? "on" : undefined}
              >
                {icon(item)}
                {on && view.left !== null && (
                  <svg
                    className="pring"
                    viewBox="0 0 112 112"
                    role="progressbar"
                    aria-label="확정까지 남은 시간"
                    aria-valuemin={0}
                    aria-valuemax={CONFIRM_MS / 1000}
                    aria-valuenow={Math.round(view.left * (CONFIRM_MS / 100)) / 10}
                  >
                    <path
                      d="M56 1.5H86A24.5 24.5 0 0 1 110.5 26V86A24.5 24.5 0 0 1 86 110.5H26A24.5 24.5 0 0 1 1.5 86V26A24.5 24.5 0 0 1 26 1.5Z"
                      pathLength={1}
                      style={{ strokeDashoffset: view.left }}
                    />
                  </svg>
                )}
              </li>
            ))}
            <li className="pghost after" aria-hidden="true">
              {icon(view.tiles[0]!.item)}
            </li>
          </ul>
        </div>
      </div>
      <p ref={caption} className="pcap" aria-hidden="true">
        <span>
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </span>
      </p>
      {note && (
        <p className="pnote" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
