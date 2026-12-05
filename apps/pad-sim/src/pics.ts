import { ALL_SCENES, isStoredScene, LIVE_SCENE, PIC_CODE, type LedPic } from "@cubespace/protocol";

// 큐브마다 지금 그림(live)과 저장한 장면. 실물 큐브 펌웨어처럼 받는다.
// at은 live를 받은 시각(장 넘기기의 시작점)

export type Live = { pic: LedPic; at: number };
type Slot = { live: Live | null; scenes: Map<number, LedPic> };

export function createPics(now: () => number = Date.now) {
  const slots = new Map<string, Slot>();
  const slot = (id: string) => {
    let s = slots.get(id);
    if (!s) slots.set(id, (s = { live: null, scenes: new Map() }));
    return s;
  };
  return {
    live: (id: string): Live | null => slots.get(id)?.live ?? null,
    scenes: (id: string): ReadonlyMap<number, LedPic> => slots.get(id)?.scenes ?? new Map(),
    // 실물은 LED 명령마다 장면 0을 지운다. 지울 게 있었으면 true
    clearLive(id: string): boolean {
      const s = slots.get(id);
      if (!s?.live) return false;
      s.live = null;
      return true;
    },
    // 모르는 장면(캐릭터 등)은 저장하지 않고 code 0만 돌려준다
    put(id: string, scene: number, pic: LedPic): number {
      const s = slot(id);
      if (scene === LIVE_SCENE) s.live = { pic, at: now() };
      else if (isStoredScene(scene)) s.scenes.set(scene, pic);
      return PIC_CODE.ok;
    },
    clear(id: string, scene: number): number {
      const s = slot(id);
      if (scene === ALL_SCENES) {
        s.scenes.clear();
        s.live = null;
      } else if (scene === LIVE_SCENE) s.live = null;
      else s.scenes.delete(scene);
      return PIC_CODE.ok;
    },
  };
}
