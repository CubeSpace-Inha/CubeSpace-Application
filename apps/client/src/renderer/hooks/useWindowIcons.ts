import { useEffect, useRef, useState } from "react";
import type { CubeSpaceApi, Snapshot, WindowId } from "@cubespace/protocol";

const NONE = "none"; // core의 묶지 않음 줄

// 창 고르기 목록의 칸마다 OS 앱 아이콘을 묻고 기억한다. 창이 사라지면 지운다.
// 목록 창은 한 번 만들어 보이고 숨기기만 하므로 기억이 열 때마다 이어진다.
export function useWindowIcons(api: CubeSpaceApi, snapshot: Snapshot | null): ReadonlyMap<WindowId, string | null> {
  const [icons, setIcons] = useState<ReadonlyMap<WindowId, string | null>>(() => new Map());
  const values = useRef(new Map<WindowId, string | null>()); // 받은 답
  const latest = useRef(new Map<WindowId, number>()); // 창마다 마지막 요청 번호(묻는 중 포함)
  const live = useRef(new Set<WindowId>());
  const counter = useRef(0);
  const wasOpen = useRef(false);

  useEffect(() => {
    live.current = new Set(snapshot?.windows.map((w) => w.id));
    let changed = false;
    // 닫힌 창: 기억과 요청을 지워 늦게 온 답도 버리게 한다
    for (const id of [...latest.current.keys()])
      if (!live.current.has(id)) {
        latest.current.delete(id);
        if (values.current.delete(id)) changed = true;
      }
    const picker = snapshot?.picker?.kind === "window" ? snapshot.picker : null;
    // 목록이 새로 뜰 때 null인 창은 한 번 다시 묻는다(core가 다시 붙었을 수 있다)
    if (picker && !wasOpen.current)
      for (const [id, value] of [...values.current])
        if (value === null) {
          values.current.delete(id);
          latest.current.delete(id);
          changed = true;
        }
    wasOpen.current = !!picker;
    if (changed) setIcons(new Map(values.current));
    if (!picker) return;

    for (const { id } of picker.items) {
      if (id === NONE || latest.current.has(id) || !live.current.has(id)) continue;
      const n = ++counter.current;
      latest.current.set(id, n);
      const accept = (url: string | null) => {
        if (latest.current.get(id) !== n || !live.current.has(id)) return;
        values.current.set(id, url);
        setIcons(new Map(values.current));
      };
      api.getAppIcon(id).then(accept, () => accept(null));
    }
  }, [api, snapshot]);

  return icons;
}
