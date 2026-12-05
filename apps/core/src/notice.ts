import type { NoticeKind, Slot, Snapshot } from "@cubespace/protocol";
import { placeable, type Store } from "./store";

// 안 될 때 이유 알림. 스냅샷 초안을 고치는 함수와 사라짐 타이머 · 다섯 번째 큐브 감시(attachNotices)로 나뉜다.

export const NOTICE_MS = 2500;

// 새 알림이 앞 알림을 밀어낸다
export function notify(s: Snapshot, slot: Slot, kind: NoticeKind, now: number): void {
  s.notice = { slot, kind, until: now + NOTICE_MS };
}

// 배치 자격이 있지만 4개 안에 못 든 큐브
export function leftOut(s: Snapshot): Slot[] {
  return placeable(s)
    .slice(4)
    .map((c) => c.slot);
}

// notice.until마다 타이머 하나를 걸고, 울리면 지운다. 4개 안에 못 드는 큐브가 새로 생기면 알린다
export function attachNotices(store: Store) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed: number | null = null;

  function fire() {
    const n = store.get().notice;
    if (!n) return;
    // 아직 시각 전이면(타이머가 Date.now보다 조금 일찍 울릴 수 있다) 남은 만큼 다시 건다
    const left = n.until - Date.now();
    if (left > 0) {
      clearTimeout(timer);
      timer = setTimeout(fire, left);
      return;
    }
    store.change((s) => (s.notice = null));
  }

  function arm(s: Snapshot) {
    const until = s.notice?.until ?? null;
    if (until === armed) return;
    clearTimeout(timer);
    armed = until;
    timer = until === null ? undefined : setTimeout(fire, until - Date.now());
  }

  arm(store.get());
  const off = store.subscribe((s, prev) => {
    arm(s);
    const before = leftOut(prev);
    const added = leftOut(s).find((slot) => !before.includes(slot));
    // 알림만 바뀐 변경은 leftOut이 같아 여기서 되풀이되지 않는다
    if (added !== undefined) store.change((x) => notify(x, added, "full4", Date.now()));
  });
  return {
    stop() {
      off();
      clearTimeout(timer);
    },
  };
}
