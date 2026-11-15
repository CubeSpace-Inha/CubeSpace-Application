import {
  ACCESS_TEXT,
  FRAMES,
  settingLabel,
  type Cube,
  type Snapshot,
  type Usage,
  type UsageFlag,
} from "@cubespace/protocol";

// 스냅샷 → AI 모드의 "저장한 용도" 줄. 담은 큐브는 큐브의 세팅 전환 목록(settings)에서 거꾸로 찾는다.

export const FLAG_TEXT: Record<UsageFlag, string> = {
  unverified: "미검증",
  web: "웹에 나감",
  needsInstall: "설치 필요",
  update: "업데이트 있음",
  revoked: "보안 철회",
};

export type UsageRow = {
  u: Usage;
  frame: string; // "개발" · "강의자료"
  chips: string[]; // 단계마다 "기획 · 읽기 · claude-code"
  meta: string; // "판 2 · 11/11 14:02"
  flags: string[]; // FLAG_TEXT 글
  holders: { cube: Cube; label: string; now: boolean }[]; // now = 그 큐브의 지금 세팅
};

const two = (n: number) => String(n).padStart(2, "0");
const when = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

// 최근 저장한 것이 먼저
export function usageRows(s: Snapshot): UsageRow[] {
  return [...s.usages]
    .sort((a, b) => b.savedAt - a.savedAt)
    .map((u) => ({
      u,
      frame: FRAMES[u.frame].name,
      chips: u.stages.map((x) => `${x.title} · ${ACCESS_TEXT[x.access]} · ${x.provider}`),
      meta: `판 ${u.version} · ${when(u.savedAt)}`,
      flags: u.flags.map((f) => FLAG_TEXT[f]),
      holders: s.cubes.flatMap((cube) =>
        cube.settings.flatMap((x, i) =>
          x.usage === u.id ? [{ cube, label: settingLabel(u, x.stage), now: i === cube.current }] : [],
        ),
      ),
    }));
}

// 큐브의 지금 세팅 글: "웹 기능 개발 · 사이클 전체". 세팅이 없거나 용도가 사라졌으면 null
export function cubeSettingText(s: Snapshot, c: Cube): string | null {
  const x = c.settings[c.current];
  const u = x && s.usages.find((k) => k.id === x.usage);
  return x && u ? `${u.name} · ${settingLabel(u, x.stage)}` : null;
}
