import { useCallback, useMemo, type MouseEvent, type PointerEvent } from "react";
import type { CubeSpaceApi, Slot, Snapshot } from "@cubespace/protocol";
import { addedText, dropCalls, removedText, type DropTarget } from "../model/dragDrop";
import { errText } from "../model/errText";
import { useLongDrag } from "./useLongDrag";

const HOLD_MS = 350; // 끌기로 보는 누름 시간
const SLOP_PX = 8; // 끌기로 보지 않는 움직임

export type PresetDrag = {
  id: string | null; // 누르고 있거나 끄는 프리셋
  on: boolean; // 끄는 중(놓을 자리가 떠 있다)
  x: number;
  y: number;
  over: DropTarget | null; // 지금 놓을 수 있는 자리
  overName: string | null; // 그 자리의 큐브 글자(없으면 null)
  rowProps: (id: string) => {
    onPointerDown: (e: PointerEvent) => void;
    onClickCapture: (e: MouseEvent) => void;
    onDragStart: (e: React.DragEvent) => void;
  };
};

// 프리셋 줄 끌기(시안 DRAG): 놓은 자리가 큐브 글자(data-dropc, 지금 화면에서는 그림의 큐브도)면 그 큐브에 담고,
// 쓰지 않는 쪽(data-dropn)이면 담긴 큐브마다 빼낸다. 화면 API는 그대로이고 큐브마다 차례로 부른다.
export function usePresetDrag(s: Snapshot, api: CubeSpaceApi, toast: (text: string) => void): PresetDrag {
  const slotOf = useCallback(
    (name: string | undefined): Slot | null => s.cubes.find((c) => c.name === name)?.slot ?? null,
    [s],
  );
  const targetOf = useCallback(
    (el: Element | null): DropTarget | null => {
      if (!el) return null;
      const cube = el.closest<HTMLElement>("[data-dropc], .cube[data-cube], .node.cn[data-cube]");
      if (cube) {
        const slot = slotOf(cube.dataset.dropc ?? cube.dataset.cube);
        return slot === null ? null : { cube: slot };
      }
      return el.closest("[data-dropn]") ? "unused" : null;
    },
    [slotOf],
  );

  const run = useCallback(
    async (usage: string, to: DropTarget) => {
      const u = s.usages.find((x) => x.id === usage);
      if (!u) return;
      const { add, remove } = dropCalls(s, usage, to);
      try {
        if (add) {
          await api.addCubeSetting(...add);
          toast(addedText(s.frames, s.cubes.find((c) => c.slot === add[0])!.name, u));
        }
        if (remove.length) {
          for (const slot of remove) await api.removeCubeSetting(slot, usage);
          toast(
            removedText(
              remove.map((sl) => s.cubes.find((c) => c.slot === sl)!.name),
              u,
            ),
          );
        }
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
      const to = targetOf(el);
      if (to !== null) void run(key, to);
    },
    onCancel: () => {},
  });
  const now = drag.now;
  const over = useMemo(() => (now?.phase === "drag" ? targetOf(now.at) : null), [now, targetOf]);
  const overName = over && over !== "unused" ? (s.cubes.find((c) => c.slot === over.cube)?.name ?? null) : null;

  return {
    id: now?.key ?? null,
    on: now?.phase === "drag",
    x: now?.x ?? 0,
    y: now?.y ?? 0,
    over,
    overName,
    rowProps: (id) => ({
      onPointerDown: (e) => drag.start(e, id),
      onClickCapture: drag.swallow,
      onDragStart: (e) => e.preventDefault(),
    }),
  };
}
