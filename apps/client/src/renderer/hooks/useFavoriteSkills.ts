import { useEffect, useState } from "react";

import type { CubeSpaceApi, Skill, SkillLikeCounts } from "@cubespace/protocol";

const KEY = "cs-favorite-skills";
let unsaved: Set<string> | undefined;

function readFavorites() {
  if (unsaved) return unsaved;
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set<string>(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

export function useFavoriteSkills(api: CubeSpaceApi, skills: Skill[], blocked: string[]) {
  const [favorites, setFavorites] = useState(readFavorites);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) setFavorites(readFavorites());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const [counts, setCounts] = useState<SkillLikeCounts | null>(null);
  const selection = JSON.stringify(
    skills
      .filter((k) => k.source === "list" && favorites.has(k.id) && !blocked.includes(k.id))
      .map((k) => k.id)
      .sort(),
  );
  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const next = await api.syncSkillLikes(JSON.parse(selection));
        if (active) setCounts(next);
      } catch {
        if (active) setCounts(null);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [api, selection]);
  function toggle(id: string, desired?: boolean) {
    const next = new Set(readFavorites());
    if (desired ?? !next.has(id)) next.add(id);
    else next.delete(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]));
      unsaved = undefined;
    } catch {
      // 저장소를 쓸 수 없는 동안에는 현재 창에 기억한다.
      unsaved = next;
    }
    setFavorites(next);
  }
  return { favorites, toggle, counts };
}
