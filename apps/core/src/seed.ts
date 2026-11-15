import {
  providerOf,
  stageMd,
  USAGE_SAMPLES,
  type FrameId,
  type Slot,
  type Usage,
  type UsageFlag,
} from "@cubespace/protocol";
import { battLevel, sha256 } from "./api";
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
      ai: null,
      aiChoices: [],
      settings: [],
      current: 0,
    }));
  });
}

const SAMPLE_USAGES: [name: string, frame: FrameId, flags: UsageFlag[]][] = [
  ["웹 앱 개발", "dev", []],
  ["강의 슬라이드", "lecture", ["unverified"]],
  ["API 서버 개발", "dev", ["web"]],
  ["버그 수정", "dev", ["needsInstall", "update"]],
  ["실습 자료", "lecture", ["revoked"]],
];

// 개발 견본: 저장된 용도가 없을 때만 견본 용도 5개를 넣는다(--dev-seed)
export function seedUsages(store: Store) {
  if (store.get().usages.length) return;
  store.change((s) => {
    s.usages = SAMPLE_USAGES.map(([name, frame, flags], i): Usage => {
      const smp = USAGE_SAMPLES[frame];
      return {
        id: `u${i + 1}`,
        name,
        purpose: smp.purpose,
        frame,
        stages: smp.stages.map((x) => {
          const md = stageMd(frame, { ...x, tasks: x.tasks.map((t) => t.text) });
          return {
            key: x.key,
            title: x.title,
            access: x.access,
            provider: providerOf(x.access),
            md,
            sha256: sha256(md),
          };
        }),
        version: 1,
        savedAt: Date.now(),
        flags,
      };
    });
  });
}
