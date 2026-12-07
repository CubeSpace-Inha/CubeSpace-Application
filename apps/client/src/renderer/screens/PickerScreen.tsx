import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { CubeSpaceApi, PickerItem, Snapshot } from "@cubespace/protocol";
import { LedIcon } from "../cube/LedIcon";
import { ICON_ROWS, toPixels } from "../cube/led";
import { useSnapshot } from "../hooks/useSnapshot";
import { readSaved } from "../hooks/useTheme";
import { appIcon, cubeLine, NEUTRAL } from "../model/cubeColor";
import { noticeText } from "../model/notice";
import { CONFIRM_MS, pickerView } from "../model/picker";
import "./PickerScreen.css";

const NONE = "none"; // core의 묶지 않음 줄
const FRAME_ICON: Partial<Record<string, keyof typeof ICON_ROWS>> = { dev: "code", lecture: "doc", quick: "doc" };

// 아이콘을 모르는 틀(라이브러리에서 새로 온 틀)과 사라진 프리셋은 기본 틀 아이콘
function tileIcon(s: Snapshot, kind: "window" | "usage", i: PickerItem) {
  if (i.id === NONE) return null;
  if (kind === "window") return appIcon(i.app ?? "");
  const frame = s.usages.find((u) => u.id === i.id.split("|")[0])?.frame;
  return toPixels(ICON_ROWS[FRAME_ICON[frame ?? ""] ?? "frame"]);
}

// 큐브를 돌려 고르는 중에 모니터 가운데 뜨는 목록. 보기만 하고 클릭·키 입력은 받지 않는다.
export function PickerScreen({ api }: { api: CubeSpaceApi }) {
  const { snapshot } = useSnapshot(api);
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

  const capRef = useRef<HTMLParagraphElement>(null);
  const view = snapshot ? pickerView(snapshot, now) : null;
  const picker = snapshot?.picker ?? null;
  const index = view?.tiles.findIndex((t) => t.on) ?? -1;

  // 이름은 강조 칸 가운데 아래에 두되 판 밖으로 나가면 안쪽으로 붙인다
  useLayoutEffect(() => {
    const cap = capRef.current;
    const lab = cap?.firstElementChild as HTMLElement | null;
    const on = cap?.parentElement?.querySelector<HTMLElement>(".ptiles li.on");
    if (!cap || !lab || !on) return;
    const mid = on.getBoundingClientRect().left + on.offsetWidth / 2 - cap.getBoundingClientRect().left;
    lab.style.left = `${Math.max(0, Math.min(mid - lab.offsetWidth / 2, cap.clientWidth - lab.offsetWidth))}px`;
  });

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
  const crowded = view.more.before + view.more.after > 0;
  const more = (n: number, text: string) =>
    crowded ? (
      <span className="pmore" style={n ? undefined : { visibility: "hidden" }}>
        {text}
      </span>
    ) : null;
  const { title, sub } = view.tiles[index]!.item;
  const label = (i: PickerItem) => (i.sub ? `${i.title} · ${i.sub}` : i.title);

  return (
    <div className="picklist" style={{ "--c": cubeLine(snapshot, cube) ?? NEUTRAL } as CSSProperties}>
      <div className="ptrack">
        {more(view.more.before, `‹ ${view.more.before}`)}
        <ul className="ptiles" role="listbox" aria-label={view.head}>
          {view.tiles.map(({ item, on }) => {
            const pixels = tileIcon(snapshot, picker.kind, item);
            return (
              <li
                key={item.id}
                role="option"
                aria-selected={on}
                aria-label={label(item)}
                className={[!pixels && "none", on && "on"].filter(Boolean).join(" ") || undefined}
              >
                {pixels && <LedIcon pixels={pixels} size={88} />}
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
            );
          })}
        </ul>
        {more(view.more.after, `${view.more.after} ›`)}
      </div>
      <p className="pcap" ref={capRef} aria-hidden="true">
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
