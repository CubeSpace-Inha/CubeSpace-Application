import {
  ALL_SCENES,
  LIVE_SCENE,
  PIC_CODE,
  SCENES,
  envelope,
  isStoredScene,
  picKey,
  type CoreToPad,
  type Cube,
  type LedSync,
  type Snapshot,
} from "@cubespace/protocol";
import { scene0For } from "./display";
import type { Store } from "./store";

// 큐브마다 올릴 LED 그림을 정하고(plan) 보낸 것 · 결과를 적는다. 보내기는 padLink, 줄 나누기 · 돌리기는 pad-usb.
// 대상 = 그림의 picKey 또는 "clear". pad-usb는 (큐브, 장면)마다 결과를 하나 주므로 그 짝으로 기다림을 맞춘다

type Target = number | "clear";
const at = (cubeId: string, scene: number) => `${cubeId}|${scene}`;
const mine = (cubeId: string, key: string) => key.startsWith(`${cubeId}|`);

export function createPicSync(store: Store) {
  const pending = new Map<string, Target>(); // 보내고 결과를 기다림. 대상은 보낼 때 고정한다(도중에 바뀐 그림으로 적지 않게)
  const failed = new Map<string, Target>(); // 실패한 대상은 바뀌거나 다시 붙거나 전부 지울 때까지 다시 보내지 않는다(실패를 되풀이하지 않게)
  const live = new Map<string, Target>(); // 큐브마다 마지막으로 보낸 장면 0. 끊기면 지워 다시 붙을 때 한 번 보낸다

  const track = (s: Snapshot, e: LedSync) => {
    const i = s.ledSync.findIndex((x) => x.cubeId === e.cubeId && x.scene === e.scene);
    if (i >= 0) s.ledSync[i] = e;
    else s.ledSync.push(e);
  };

  const want = (s: Snapshot, c: Cube, scene: number): Target => {
    if (scene === ALL_SCENES) return "clear";
    const pic = scene === LIVE_SCENE ? scene0For(s, c) : s.led.scenes[scene];
    return pic ? picKey(pic) : "clear";
  };

  // plan 전에 부른다. 실패 보류는 대상이 바뀌면 푼다: plan이 보낼 것 없이 넘기는 대상(기본 · 이미 올린 그림)으로 바뀌어도.
  // 그렇게 이미 맞는 캐릭터 장면의 실패 표시도 지운다(store는 지울 것이 있을 때만 바꾼다)
  function reconcile() {
    const s = store.get();
    for (const [k, t] of failed) {
      const [cubeId, scene] = k.split("|");
      const c = s.cubes.find((x) => x.mac4 === cubeId);
      if (!c || want(s, c, Number(scene)) !== t) failed.delete(k);
    }
    const settled = (e: LedSync) => {
      const c = s.cubes.find((x) => x.mac4 === e.cubeId);
      if (e.state !== "failed" || !c?.sentScenes || !isStoredScene(e.scene)) return false;
      const t = want(s, c, e.scene);
      return t === "clear" ? c.sentScenes[e.scene] === undefined : c.sentScenes[e.scene] === t;
    };
    if (s.ledSync.some(settled)) store.change((x) => (x.ledSync = x.ledSync.filter((e) => !settled(e))));
  }

  // 보낼 목록만 만든다. sent · result가 store를 바꿔 다시 불려도 같은 것을 내지 않게 기다림 · 실패 보류를 먼저 본다
  function plan(s: Snapshot): CoreToPad[] {
    const out: CoreToPad[] = [];
    const scenes = SCENES.map(({ scene }) => {
      const pic = s.led.scenes[scene];
      return { scene, pic, t: pic ? picKey(pic) : ("clear" as Target) };
    });
    // 실패 보류는 그 실패 표시가 ledSync에 남은 동안만: resendScenes가 표시를 지우면 다시 보낸다
    const blocked = (cubeId: string, scene: number, t: Target) =>
      failed.get(at(cubeId, scene)) === t &&
      s.ledSync.some((e) => e.cubeId === cubeId && e.scene === scene && e.state === "failed");
    const held = (cubeId: string, scene: number, t: Target) =>
      pending.has(at(cubeId, scene)) || blocked(cubeId, scene, t);
    for (const c of s.cubes) {
      if (c.link !== "up") continue;
      // 모르는 큐브는 전부 지우기부터: 장면 0까지 지우므로 장면 0보다도 앞에 둔다
      if (!c.sentScenes && !held(c.mac4, ALL_SCENES, "clear"))
        out.push(envelope("picClear", { cubeId: c.mac4, scene: ALL_SCENES }));
      const pic0 = scene0For(s, c);
      const t0: Target = pic0 ? picKey(pic0) : "clear";
      const p0 = pending.get(at(c.mac4, LIVE_SCENE));
      // 올리는 중인 장면 0은 지우기로 앞지를 수 있다: pad-usb가 그 올리기를 버리고 결과도 내지 않는다
      if (
        live.get(c.mac4) !== t0 &&
        !blocked(c.mac4, LIVE_SCENE, t0) &&
        (p0 === undefined || (t0 === "clear" && p0 !== "clear"))
      )
        out.push(
          pic0
            ? envelope("pic", { cubeId: c.mac4, scene: LIVE_SCENE, pic: pic0 })
            : envelope("picClear", { cubeId: c.mac4, scene: LIVE_SCENE }),
        );
      const have = c.sentScenes;
      if (!have) continue;
      for (const { scene, pic, t } of scenes) {
        if ((pic ? have[scene] === t : have[scene] === undefined) || held(c.mac4, scene, t)) continue;
        out.push(
          pic ? envelope("pic", { cubeId: c.mac4, scene, pic }) : envelope("picClear", { cubeId: c.mac4, scene }),
        );
      }
    }
    return out;
  }

  function sent(msgs: CoreToPad[]) {
    const list = msgs.flatMap((m) =>
      m.type === "pic"
        ? [{ cubeId: m.payload.cubeId, scene: m.payload.scene, t: picKey(m.payload.pic) as Target }]
        : m.type === "picClear"
          ? [{ cubeId: m.payload.cubeId, scene: m.payload.scene, t: "clear" as Target }]
          : [],
    );
    if (!list.length) return;
    for (const { cubeId, scene, t } of list) {
      // 전부 지우기는 장면 0도 지운다: 떠 있던 그림은 기억을 지워 다음 plan에서 그 뒤에 다시 보낸다(resendScenes 뒤).
      // 올리는 중인 장면 0은 그대로 둔다. pad-usb가 전부 지우기 뒤에 두거나 다시 올린다
      if (scene === ALL_SCENES && live.get(cubeId) !== "clear" && !pending.has(at(cubeId, LIVE_SCENE)))
        live.delete(cubeId);
      pending.set(at(cubeId, scene), t);
      failed.delete(at(cubeId, scene));
      if (scene === LIVE_SCENE) live.set(cubeId, t);
    }
    store.change((s) => {
      for (const { cubeId, scene } of list) track(s, { cubeId, scene, state: "sending" });
    });
  }

  function result(cubeId: string, scene: number, code: number) {
    const k = at(cubeId, scene);
    const t = pending.get(k);
    // pad-usb가 스스로 다시 올린 장면 0 · 끊기기 전에 보낸 것의 결과는 버린다. 다만 스스로 다시 올린 장면 0이 끝내 실패하면
    // 큐브는 led로 돌아가 있으니 기억을 지워 한 번 더 보낸다(또 실패하면 보통 실패처럼 보류한다)
    if (t === undefined) {
      if (scene === LIVE_SCENE && code !== PIC_CODE.ok) live.delete(cubeId);
      return;
    }
    pending.delete(k);
    const ok = code === PIC_CODE.ok;
    if (!ok) {
      failed.set(k, t);
      // 장면 0을 끝내 못 올리면 pad-usb가 led로 돌아간다: 기억을 지워 보류가 풀릴 때 다시 보내게 한다
      if (scene === LIVE_SCENE) live.delete(cubeId);
    }
    // 전부 지웠으면 캐릭터 장면을 처음부터 다시 올린다: 앞의 실패 보류도 푼다
    else if (scene === ALL_SCENES) for (const x of SCENES) failed.delete(at(cubeId, x.scene));
    store.change((s) => {
      const c = s.cubes.find((x) => x.mac4 === cubeId);
      // 올리는 중에 모름이 됐으면(resendScenes) 기록을 남기지 않는다: 전부 지우기부터 다시 한다
      if (ok && c && scene === ALL_SCENES) c.sentScenes = {};
      else if (ok && c?.sentScenes && scene !== LIVE_SCENE) {
        if (t === "clear") delete c.sentScenes[scene];
        else c.sentScenes[scene] = t;
      }
      track(s, ok ? { cubeId, scene, state: "ok" } : { cubeId, scene, state: "failed", code });
    });
  }

  // pad-usb는 끊긴 큐브의 줄과 장면 0을 잊는다. 등록 해제된 큐브는 진행 표시도 모두 지운다
  function cubeDown(cubeId: string) {
    for (const m of [pending, failed]) for (const k of [...m.keys()]) if (mine(cubeId, k)) m.delete(k);
    live.delete(cubeId);
    const s0 = store.get();
    const gone = !s0.cubes.some((c) => c.mac4 === cubeId);
    const drop = (e: LedSync) => e.cubeId === cubeId && (gone || e.state === "sending");
    if (s0.ledSync.some(drop)) store.change((s) => (s.ledSync = s.ledSync.filter((e) => !drop(e))));
  }

  // 패드 연결이 붙거나 끊기면 pad-usb의 기다림도 새로 시작한다
  function reset() {
    pending.clear();
    failed.clear();
    live.clear();
    if (store.get().ledSync.some((e) => e.state === "sending"))
      store.change((s) => (s.ledSync = s.ledSync.filter((e) => e.state !== "sending")));
  }

  return { reconcile, plan, sent, result, cubeDown, reset };
}
