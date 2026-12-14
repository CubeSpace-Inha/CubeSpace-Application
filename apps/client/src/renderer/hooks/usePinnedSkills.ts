import { useState } from "react";

const KEY = "cs-pinned-skills";

function readPinned() {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set<string>(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

// 스킬 아카이브 맨 위에 모아 둘 스킬. 이 기기에만 기억한다.
export function usePinnedSkills() {
  const [pinned, setPinned] = useState(readPinned);
  function toggle(id: string) {
    const next = new Set(pinned);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {
      // 저장소를 쓸 수 없으면 이번 창에서만 고정한다.
    }
    setPinned(next);
  }
  return { pinned, toggle };
}
