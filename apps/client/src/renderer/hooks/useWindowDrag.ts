import { useCallback, useMemo, type MouseEvent, type PointerEvent } from "react";
import type { CubeSpaceApi, Slot, Snapshot } from "@cubespace/protocol";
import { errText } from "../model/errText";
import { windowDropOk } from "../model/windowDrop";
import { useLongDrag } from "./useLongDrag";

const HOLD_MS = 350; // 끌기로 보는 누름 시간(프리셋 끌기와 같다)
const SLOP_PX = 8;

export type WindowDrag = {
  id: string | null; // 누르고 있거나 끄는 창
  on: boolean;
  x: number;
  y: number;
  overName: string | null; // 놓을 수 있는 큐브 글자(없으면 null)
  rowProps: (id: string) => {
    onPointerDown: (e: PointerEvent) => void;
    onClickCapture: (e: MouseEvent) => void;
    onDragStart: (e: React.DragEvent) => void;
  };
};

// 창 줄 끌기: 프리셋 끌기처럼 꾹 눌러 홈 화면의 큐브 그림에 놓으면 그 큐브에 창을 묶는다.
// AI 모드 큐브면 창 모드로 바꾼 뒤 묶는다(창은 창 모드 큐브만 맡는다)
export function useWindowDrag(s: Snapshot, api: CubeSpaceApi, toast: (text: string) => void): WindowDrag {
  const targetOf = useCallback(
    (el: Element | null, id: string): Slot | null => {
      const name = el?.closest<HTMLElement>("button[data-cube]")?.dataset.cube;
      const c = s.cubes.find((x) => x.name === name);
      return c && windowDropOk(s, id, c.slot) ? c.slot : null;
    },
    [s],
  );

  const run = useCallback(
    async (id: string, slot: Slot) => {
      const c = s.cubes.find((x) => x.slot === slot);
      const w = s.windows.find((x) => x.id === id);
      if (!c || !w) return;
      try {
        if (c.mode !== "window") await api.setMode(slot, "window");
        await api.setCubeWindow(slot, id);
        toast(
          `큐브 ${c.name}에 ${w.title || w.app} 창을 묶었어요${c.mode !== "window" ? " · 창 모드로 바꿨어요" : ""}`,
        );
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
      const slot = targetOf(el, key);
      if (slot !== null) void run(key, slot);
    },
    onCancel: () => {},
  });
  const now = drag.now;
  const overSlot = useMemo(() => (now?.phase === "drag" ? targetOf(now.at, now.key) : null), [now, targetOf]);

  return {
    id: now?.key ?? null,
    on: now?.phase === "drag",
    x: now?.x ?? 0,
    y: now?.y ?? 0,
    overName: overSlot === null ? null : (s.cubes.find((c) => c.slot === overSlot)?.name ?? null),
    rowProps: (id) => ({
      onPointerDown: (e) => drag.start(e, id),
      onClickCapture: drag.swallow,
      onDragStart: (e) => e.preventDefault(),
    }),
  };
}
