import { ALL_SCENES, isStoredScene, LIVE_SCENE, PIC_CODE, type LedPic } from "@cubespace/protocol";

// 큐브마다 지금 그림(live)과 저장한 장면. 실물 큐브 펌웨어처럼 받는다.
// at은 live를 받은 시각(장 넘기기의 시작점)

export type Live = { pic: LedPic; at: number };
export type PicResult = { cubeId: string; scene: number; code: number };
type Slot = { live: Live | null; scenes: Map<number, LedPic> };

export function createPics(now: () => number = Date.now) {
  const slots = new Map<string, Slot>();
  const slot = (id: string) => {
    let s = slots.get(id);
    if (!s) slots.set(id, (s = { live: null, scenes: new Map() }));
    return s;
  };
  // 모르는 장면(캐릭터 등)은 저장하지 않고 code 0만 돌려준다
  function put(id: string, scene: number, pic: LedPic): number {
    const s = slot(id);
    if (scene === LIVE_SCENE) s.live = { pic, at: now() };
    else if (isStoredScene(scene)) s.scenes.set(scene, pic);
    return PIC_CODE.ok;
  }
  function clear(id: string, scene: number): number {
    const s = slot(id);
    if (scene === ALL_SCENES) {
      s.scenes.clear();
      s.live = null;
    } else if (scene === LIVE_SCENE) s.live = null;
    else s.scenes.delete(scene);
    return PIC_CODE.ok;
  }
  return {
    live: (id: string): Live | null => slots.get(id)?.live ?? null,
    scenes: (id: string): ReadonlyMap<number, LedPic> => slots.get(id)?.scenes ?? new Map(),
    put,
    clear,
    // core 메시지 하나를 받는다. 그림 요청이면 적용하고 돌려줄 결과를, 아니면 null.
    // led는 장면 0을 지우지 않는다: pad-usb가 그림이 떠 있는 동안 led를 큐브에 보내지 않는다
    receive(type: string, payload: unknown): PicResult | null {
      if (type !== "pic" && type !== "picClear") return null;
      const p = payload as { cubeId: string; scene: number; pic?: LedPic };
      const code = p.pic ? put(p.cubeId, p.scene, p.pic) : clear(p.cubeId, p.scene);
      return { cubeId: p.cubeId, scene: p.scene, code };
    },
  };
}
