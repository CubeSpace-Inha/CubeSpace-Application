import { cellOf, type Cube, type CubeMode, type Snapshot, type WindowId } from "@cubespace/protocol";
import { relayout, renameCell } from "./store";

// 창을 큐브에 묶거나 푸는 규칙. 스냅샷 초안(store.change 안)을 고친다.

// 3 × 3 고르기(묶은 창을 9칸 중 한 칸에 두기). 끄면 묶은 창은 고르기를 기다리지 않고 곧바로 나누기에 든다
export const PICK_3X3 = false;

// 다른 큐브의 창이면 맞바꾼다. 아니면 지금 창은 담당 없는 창이 된다(최소화는 부르는 쪽 일이다)
export function bindWindow(s: Snapshot, c: Cube, id: WindowId): void {
  const w = s.windows.find((x) => x.id === id);
  if (!w || c.window === id) return;
  const other = w.owner ? s.cubes.find((x) => x.name === w.owner) : undefined;
  const cur = s.windows.find((x) => x.id === c.window);
  if (other) other.window = cur?.id ?? null;
  if (other) clearPick(other); // 창을 넘겨받은 쪽은 3 × 3 고르기와 무관하다
  if (cur) cur.owner = other?.name ?? null;
  w.owner = c.name;
  w.status = "linked";
  c.window = w.id;
  // 창 모드 큐브가 새 창에 묶이면 3 × 3 고르기를 기다린다(그 창은 나누기에서 빠진다). 패드 밖이면 기준 자리는 첫 놓임 때 정한다
  if (PICK_3X3 && c.mode === "window") {
    clearPick(c);
    c.pick = "wait";
    if (c.xy) c.pickFrom = [...c.xy];
  }
  if (c.state === "idle" && c.link === "up") c.state = "run";
  relayout(s);
}

// 3 × 3 고르기 상태를 모두 지운다
export function clearPick(c: Cube): void {
  delete c.pick;
  delete c.pickZone;
  delete c.pickFrom;
}

// 묶음을 푼다: 창은 담당 없는 최소화 창, 큐브는 빈다. 최소화를 시킬 창 id를 돌려준다(없으면 null)
export function unbind(s: Snapshot, c: Cube): WindowId | null {
  const w = s.windows.find((x) => x.id === c.window);
  if (w) Object.assign(w, { owner: null, status: "minimized" });
  c.window = null;
  c.state = "idle";
  clearPick(c);
  relayout(s);
  return w?.id ?? null;
}

// 배터리가 다 된 큐브의 묶임만 푼다. 창은 상태 · 자리 그대로, 배치는 다음 계기에 다시 한다
export function release(s: Snapshot, c: Cube): void {
  const w = s.windows.find((x) => x.id === c.window);
  if (w) w.owner = null;
  if (c.pick === "placed") relayout(s); // 1/9 고정 항목이 낡은 채 남아 창을 다시 옮기지 않게 한다
  c.window = null;
  c.state = "idle";
  clearPick(c);
}

// 맡은 창은 묶임째 기억한다. AI로 가면 내리고, 창으로 오면 패드 위일 때 큐브를 다시 놓을 때처럼 올린다.
// 칸을 지키는 큐브(배치에 드는 큐브가 그대로)는 칸 열쇠만 바꾸고, 아니면 다시 나눈다. 내릴 창 id를 돌려준다(없으면 null)
export function switchMode(s: Snapshot, c: Cube, mode: CubeMode): WindowId | null {
  if (c.mode === mode) return null;
  const from = cellOf(c);
  c.mode = mode;
  clearPick(c);
  if (s.picker?.slot === c.slot) s.picker = null; // 고르던 것은 바꾸지 않고 닫는다
  const w = s.windows.find((x) => x.id === c.window);
  let hide: WindowId | null = null;
  if (mode === "ai" && w?.status === "linked") {
    w.status = "minimized";
    hide = w.id;
  }
  if (mode === "window" && c.xy && (w?.status === "minimized" || w?.status === "noResponse")) w.status = "linked";
  if (!renameCell(s, c, from)) relayout(s);
  return hide;
}
