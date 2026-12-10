import { useCallback, useMemo, type MouseEvent, type PointerEvent } from "react";
import { windowName, type CubeSpaceApi, type Snapshot } from "@cubespace/protocol";
import { errText } from "../model/errText";
import { windowDropOk, windowUnbindOk, type WindowDropTarget } from "../model/windowDrop";
import { useLongDrag } from "./useLongDrag";

const HOLD_MS = 350; // 끌기로 보는 누름 시간(프리셋 끌기와 같다)
const SLOP_PX = 8;

export type WindowDrag = {
  id: string | null; // 누르고 있거나 끄는 창
  on: boolean;
  x: number;
  y: number;
  over: WindowDropTarget | null; // 지금 놓을 수 있는 자리
  overName: string | null; // 놓을 수 있는 큐브 글자(없으면 null)
  rowProps: (id: string) => {
    onPointerDown: (e: PointerEvent) => void;
    onClickCapture: (e: MouseEvent) => void;
    onDragStart: (e: React.DragEvent) => void;
  };
};

// 창 줄 끌기: 프리셋 끌기처럼 꾹 눌러 홈 화면의 큐브 그림에 놓으면 그 큐브에 창을 묶는다.
// AI 모드 큐브면 창 모드로 바꾼 뒤 묶는다(창은 창 모드 큐브만 맡는다). 다른 큐브가 맡은 창이면 그 큐브에서 풀고 묶는다.
// 묶지 않은 창 목록에 놓으면 맡은 큐브에서 푼다
export function useWindowDrag(s: Snapshot, api: CubeSpaceApi, toast: (text: string) => void): WindowDrag {
  const targetOf = useCallback(
    (el: Element | null, id: string): WindowDropTarget | null => {
      const name = el?.closest<HTMLElement>("button[data-cube]")?.dataset.cube;
      if (name !== undefined) {
        const c = s.cubes.find((x) => x.name === name);
        return c && windowDropOk(s, id, c.slot) ? { cube: c.slot } : null;
      }
      const list = el?.closest<HTMLElement>("[data-window-list]")?.dataset.windowList;
      return list === "unbound" && windowUnbindOk(s, id) ? "unbound" : null;
    },
    [s],
  );

  const run = useCallback(
    async (id: string, to: WindowDropTarget) => {
      const w = s.windows.find((x) => x.id === id);
      if (!w) return;
      const title = windowName(w).title;
      const owner = w.owner ? s.cubes.find((c) => c.name === w.owner) : undefined;
      try {
        if (to === "unbound") {
          if (!owner) return;
          await api.setCubeWindow(owner.slot, null);
          toast(`큐브 ${owner.name}의 ${title} 창 배정을 풀었어요`);
          return;
        }
        const c = s.cubes.find((x) => x.slot === to.cube);
        if (!c) return;
        if (c.mode !== "window") await api.setMode(c.slot, "window");
        await api.setCubeWindow(c.slot, id);
        const from = owner && owner.slot !== c.slot ? `큐브 ${owner.name}에서 풀고 ` : "";
        toast(`${from}큐브 ${c.name}에 ${title} 창을 묶었어요${c.mode !== "window" ? " · 창 모드로 바꿨어요" : ""}`);
      } catch (e) {
        toast(errText(e));
      }
    },
    [s, api, toast],
  );

  const drag = useLongDrag({
    holdMs: HOLD_MS,
    slop: SLOP_PX,
    onDrop: (el, key) => {
      const to = targetOf(el, key);
      if (to !== null) void run(key, to);
    },
    onCancel: () => {},
  });
  const now = drag.now;
  const over = useMemo(() => (now?.phase === "drag" ? targetOf(now.at, now.key) : null), [now, targetOf]);

  return {
    id: now?.key ?? null,
    on: now?.phase === "drag",
    x: now?.x ?? 0,
    y: now?.y ?? 0,
    over,
    overName: over && typeof over === "object" ? (s.cubes.find((c) => c.slot === over.cube)?.name ?? null) : null,
    rowProps: (id) => ({
      onPointerDown: (e) => drag.start(e, id),
      onClickCapture: drag.swallow,
      onDragStart: (e) => e.preventDefault(),
    }),
  };
}
