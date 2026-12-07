import {
  DEFAULT_FRAMES,
  PRESET_SAMPLES,
  stagesOf,
  type CubeSetting,
  type Slot,
  type Usage,
  type UsageDraft,
} from "@cubespace/protocol";
import { battLevel } from "./api";
import type { Store } from "./store";

// 개발 견본: 큐브 6개(A–F)가 이미 페어링됐다고 보고 시작한다(--dev-seed).
// mac4는 가상 패드의 큐브 id(A2:F0 …)와 같아서, 패드가 붙으면 자리 · 연결 · 배터리가 옮겨진다.
export function seedDev(store: Store) {
  store.change((s) => {
    s.cubes = ([0, 1, 2, 3, 4, 5] as const satisfies readonly Slot[]).map((slot) => ({
      slot,
      name: "ABCDEF"[slot]!,
      mac4: `A2:F${slot}`,
      link: "down",
      downReason: "link",
      battPct: null,
      battLevel: battLevel(null),
      state: "idle",
      mode: "window",
      xy: null,
      window: null,
      icon: "heart",
      docked: false,
      charging: false,
      settings: [],
      current: 0,
      effort: 1,
    }));
  });
}

// 시안 presets의 다섯: [이름, PRESET_SAMPLES 자리, 용도 글(없으면 견본 글)]
const SAMPLE_PRESETS: [name: string, sample: number, purpose?: string][] = [
  ["웹 앱 개발", 0],
  ["강의 슬라이드", 1],
  ["버그 고치기", 0, "이미 있는 코드의 버그를 찾아 고치기"],
  ["발표 자료", 1, "팀 발표에 쓸 슬라이드 만들기"],
  ["API 서버", 0, "Node로 만드는 API 서버 개발"],
];

// 견본 큐브의 전환 목록. 처음 켰을 때 사용할 프리셋 · 쓰지 않는 프리셋이 다 보이게 발표 자료(u4)는 담지 않는다
const SAMPLE_LISTS: Record<string, CubeSetting[]> = {
  A: [{ usage: "u3", stage: "implement" }],
  B: [{ usage: "u1", stage: "plan" }],
  D: [{ usage: "u2", stage: "all" }],
  E: [{ usage: "u5", stage: "all" }],
  F: [{ usage: "u1", stage: "all" }],
};

// 개발 견본: 저장된 프리셋이 없을 때만 견본 프리셋 5개와 전환 목록을 넣는다(--dev-seed)
export function seedUsages(store: Store) {
  if (store.get().usages.length) return;
  store.change((s) => {
    s.usages = SAMPLE_PRESETS.map(([name, k, purpose], i): Usage => {
      const smp = PRESET_SAMPLES[k]!;
      const d: UsageDraft = {
        name,
        purpose: purpose ?? smp.purpose,
        frame: smp.frame,
        priorities: [...smp.priorities],
        flags: [],
        stages: DEFAULT_FRAMES.find((f) => f.id === smp.frame)!.stages.map(({ key, title, access }, j) => ({
          key,
          title,
          access,
          tasks: [...smp.stages[j]!.tasks],
          skills: [...smp.stages[j]!.skills],
        })),
      };
      return { ...d, id: `u${i + 1}`, stages: stagesOf(DEFAULT_FRAMES, d), version: 1, savedAt: Date.now() };
    });
    for (const c of s.cubes) c.settings = structuredClone(SAMPLE_LISTS[c.name] ?? []);
    for (const u of s.usages)
      u.inRotation = Object.values(SAMPLE_LISTS).some((list) => list.some((x) => x.usage === u.id));
  });
}
