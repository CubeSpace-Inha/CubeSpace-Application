import { useCallback, useMemo, type MouseEvent, type PointerEvent } from "react";
import { inRotation, orderedPresets, type CubeSpaceApi, type Slot, type Snapshot } from "@cubespace/protocol";
import { addedText, dropCalls, removedText, type DropTarget } from "../model/dragDrop";
import { errText } from "../model/errText";
import { useLongDrag } from "./useLongDrag";

const HOLD_MS = 350; // 끌기로 보는 누름 시간
const SLOP_PX = 8; // 끌기로 보지 않는 움직임

type ListPlacement = {
  before: string | null;
  anchor: string | null;
  edge: "before" | "after";
};

function placementAt(el: Element | null, key: string, list: string, y: number): ListPlacement {
  const panel = el?.closest(".pside, .lib");
  const rows = Array.from(panel?.querySelectorAll<HTMLElement>("[data-preset-row]") ?? []).filter(
    (row) =>
      row.dataset.presetRow !== key && row.closest<HTMLElement>("[data-preset-list]")?.dataset.presetList === list,
  );
  const hit = el?.closest<HTMLElement>("[data-preset-row]");
  const index = hit ? rows.indexOf(hit) : -1;
  if (hit && index >= 0) {
    const rect = hit.getBoundingClientRect();
    if (rect.height > 0) {
      const before = y < rect.top + rect.height / 2;
      return {
        before: (before ? hit : rows[index + 1])?.dataset.presetRow ?? null,
        anchor: hit.dataset.presetRow!,
        edge: before ? "before" : "after",
      };
    }
  }
  const next = rows.find((row) => {
    const rect = row.getBoundingClientRect();
    return y < rect.top + rect.height / 2;
  });
  return {
    before: next?.dataset.presetRow ?? null,
    anchor: (next ?? rows.at(-1))?.dataset.presetRow ?? null,
    edge: next ? "before" : "after",
  };
}

export type PresetDrag = {
  id: string | null; // 누르고 있거나 끄는 프리셋
  on: boolean; // 끄는 중(놓을 자리가 떠 있다)
  x: number;
  y: number;
  over: DropTarget | null; // 지금 놓을 수 있는 자리
  placement: ListPlacement | null;
  overName: string | null; // 그 자리의 큐브 글자(없으면 null)
  rowProps: (id: string) => {
    onPointerDown: (e: PointerEvent) => void;
    onClickCapture: (e: MouseEvent) => void;
    onDragStart: (e: React.DragEvent) => void;
  };
};

// 프리셋 줄 끌기(시안 DRAG): 놓은 자리가 홈 화면의 큐브 그림면 그 큐브에 담고,
// 목록에 놓으면 공유 전환 목록과 보관함 사이에서 이동한다.
export function usePresetDrag(s: Snapshot, api: CubeSpaceApi, toast: (text: string) => void): PresetDrag {
  const slotOf = useCallback(
    (name: string | undefined): Slot | null => s.cubes.find((c) => c.name === name)?.slot ?? null,
    [s],
  );
  const targetOf = useCallback(
    (el: Element | null, y: number, key: string): DropTarget | null => {
      if (!el || el.closest<HTMLElement>("[data-preset-row]")?.dataset.presetRow === key) return null;
      const cube = el.closest<HTMLElement>(".cube[data-cube], .node.cn[data-cube]");
      if (cube) {
        const slot = slotOf(cube.dataset.cube);
        return slot === null ? null : { cube: slot };
      }
      const list = el.closest<HTMLElement>("[data-preset-list]")?.dataset.presetList;
      if (list === "unused" || list === "rotation") return list;
      const divider = el.closest(".pside, .lib")?.querySelector("[data-preset-divider]");
      return divider ? (y < divider.getBoundingClientRect().top ? "rotation" : "unused") : null;
    },
    [slotOf],
  );

  const run = useCallback(
    async (usage: string, to: DropTarget, before: string | null) => {
      const u = s.usages.find((x) => x.id === usage);
      if (!u) return;
      const sameList = typeof to === "string" && inRotation(s, u) === (to === "rotation");
      if (sameList) {
        const rows = orderedPresets(s.usages.filter((item) => inRotation(s, item) === (to === "rotation")));
        if ((rows[rows.indexOf(u) + 1]?.id ?? null) === before) return;
      }
      const { add, remove } = dropCalls(s, usage, to);
      try {
        if (add) {
          await api.addCubeSetting(...add);
          toast(addedText(s.frames, s.cubes.find((c) => c.slot === add[0])!.name, u));
        }
        if (sameList) {
          await api.setPresetInRotation(usage, to === "rotation", before);
          toast(`‘${u.name}’ 프리셋 순서를 변경했어요`);
        } else if (to === "rotation") {
          await api.setPresetInRotation(usage, true, before);
          toast(`‘${u.name}’ 프리셋을 큐브 전환 목록에 추가했어요`);
        } else if (to === "unused") {
          await api.setPresetInRotation(usage, false, before);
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
    onDrop: (el, key, y) => {
      const to = targetOf(el, y, key);
      if (to !== null) void run(key, to, typeof to === "string" ? placementAt(el, key, to, y).before : null);
    },
    onCancel: () => {},
  });
  const now = drag.now;
  const over = useMemo(() => (now?.phase === "drag" ? targetOf(now.at, now.y, now.key) : null), [now, targetOf]);
  const overName = over && typeof over === "object" ? (s.cubes.find((c) => c.slot === over.cube)?.name ?? null) : null;

  return {
    id: now?.key ?? null,
    on: now?.phase === "drag",
    x: now?.x ?? 0,
    y: now?.y ?? 0,
    over,
    placement: now && typeof over === "string" ? placementAt(now.at, now.key, over, now.y) : null,
    overName,
    rowProps: (id) => ({
      onPointerDown: (e) => drag.start(e, id),
      onClickCapture: drag.swallow,
      onDragStart: (e) => e.preventDefault(),
    }),
  };
}
