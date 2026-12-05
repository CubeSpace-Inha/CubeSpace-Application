import type { AppWindow, Cube, Snapshot } from "@cubespace/protocol";

// PC 창의 열린 창 목록: 지금 맡은 창 · 기억 중인 창 · 쓰지 않는 창 · 옮길 수 없는 창 순서

export type WindowRow = { w: AppWindow; owner: Cube | null; state: "now" | "memory" | "free" | "locked" };

const ORDER = ["now", "memory", "free", "locked"] as const;
const SHOWN = new Set(["linked", "minimized", "excluded", "noResponse"]);

export function windowRows(s: Snapshot): WindowRow[] {
  const rows = s.windows
    .filter((w) => SHOWN.has(w.status))
    .map((w): WindowRow => {
      const owner = s.cubes.find((c) => c.name === w.owner) ?? null;
      if (w.status === "excluded") return { w, owner, state: "locked" };
      if (!owner) return { w, owner, state: "free" };
      return { w, owner, state: owner.xy && owner.mode === "window" && w.status === "linked" ? "now" : "memory" };
    });
  // 같은 묶음 안에서는 창 목록 순서를 지킨다(sort는 안정)
  return rows.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
}
