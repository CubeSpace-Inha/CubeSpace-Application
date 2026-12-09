import { appIconPic, decodePic, PIC_CODE, picKey, type CoreToPad, type LedPic } from "@cubespace/protocol";
import { expect, it } from "vitest";
import type { Out } from "../../pad-usb/src/identity";
import { createRunner } from "../../pad-usb/src/runner";
import { seedDev } from "../src/seed";
import { fakeConn } from "./fakeConn";
import { setup } from "./rig";

// core padLink ↔ pad-usb runner 계약: 장면 0 기억과 결과를 두 프로그램이 같이 맞추는지 본다.
// pipe 대신 메시지를 줄 세워 건넨다(받는 쪽은 보내는 쪽이 끝난 뒤 처리한다). 패드 펌웨어 자리는 시험이 G 줄로 답한다

const A = "A2:F0"; // seedDev 큐브 A, 패드 슬롯 1
const P: LedPic = { loop: false, palette: ["#FF0000"], frames: [{ ms: 100, px: Array<number>(64).fill(1) }] };
const frameLine = (ms: number) => `F,${ms},${Array<number>(77).fill(0).join(",")}`;
// 그림 올리기 · 지우기 머리 줄의 장면 번호
const heads = (ls: string[]) => ls.filter((l) => /^(pic|picx),/.test(l)).map((l) => Number(l.split(",")[2]));

// A가 지정한 앱 창을 맡고 패드에 붙는다(처음 본 큐브라 core가 전부 지우기부터 보낸다)
function seam(app = "그림 없는 앱") {
  const { store, api, pad } = setup();
  seedDev(store);
  store.change((s) => {
    s.windows = [{ id: "w1", app, title: "할 일", owner: "A", status: "linked" }];
    s.cubes[0]!.window = "w1";
  });
  const lines: string[] = []; // pad-usb → 패드
  const up: { type: string; payload: unknown }[] = []; // pad-usb → core
  const runner = createRunner((o: Out) => {
    if (o.to === "pad") lines.push(o.line);
    else if (o.type === "sync") up.push({ type: "sync", payload: { cubes: runner.cubes() } });
    else up.push({ type: o.type, payload: o.payload });
  });
  let core = fakeConn();
  // pad-usb main.ts가 core 메시지를 runner에 건네는 것과 같다
  const toRunner = (m: CoreToPad) => {
    if (m.type === "led") runner.led(m.payload);
    else if (m.type === "find") runner.find(m.payload.cubeId);
    else if (m.type === "pic") runner.pic(m.payload);
    else if (m.type === "picClear") runner.picClear(m.payload);
  };
  const flush = () => {
    while (core.sent.length || up.length) {
      for (const m of core.sent.splice(0)) toRunner(m as CoreToPad);
      for (const m of up.splice(0)) core.emit(m.type, m.payload);
    }
  };
  let ms = 100;
  const feed = (line: string) => {
    runner.line(ms, line);
    flush();
  };
  let seen = 0;
  // 지난번 뒤로 pad-usb가 쓴 줄
  const fresh = () => lines.slice(seen, (seen = lines.length));
  // 올리기 · 지우기 머리 줄마다 G로 답하고(답이 부른 다음 올리기도) 답한 장면 차례를 돌려준다
  const answer = (code = 0) => {
    const done: number[] = [];
    for (let h = heads(fresh()); h.length; h = heads(fresh()))
      for (const scene of h) {
        done.push(scene);
        feed(`G,1,${scene},${code}`);
      }
    return done;
  };

  pad.attach(core.conn);
  core.emit("hello", { role: "pad", padId: "p1", fw: "1.0" });
  feed("H,1.0,AABBCCDDA2F0,0,0,0,0,0,0,0");
  feed(frameLine(ms));
  feed("C,1,up,aa:bb:cc:dd:a2:f0");
  return {
    store,
    api,
    pad,
    runner,
    flush,
    feed,
    fresh,
    answer,
    frame: (at: number) => feed(frameLine((ms = at))),
    // core가 다시 켜진다: 앞 연결이 닫히고 새 연결에 pad-usb main.ts처럼 hello · sync를 보낸다
    restartCore: () => {
      core.conn.close();
      runner.coreLost(); // pad-usb main.ts: core 연결이 모두 닫히면
      core = fakeConn();
      pad.attach(core.conn);
      core.emit("hello", { role: "pad", padId: "p1", fw: "1.0" });
      core.emit("sync", { cubes: runner.cubes() });
      flush();
    },
    row: (scene: number) => store.get().ledSync.find((e) => e.cubeId === A && e.scene === scene),
  };
}

it("pad-usb가 스스로 다시 올린 장면 0이 끝내 실패해 led로 돌아가면 core가 다시 보내 큐브와 기록이 맞는다", async () => {
  const t = seam();
  await t.api.setAppPic("그림 없는 앱", P);
  t.flush();
  expect(t.answer()).toEqual([255, 0]);
  expect(t.row(0)).toEqual({ cubeId: A, scene: 0, state: "ok" });
  // 찾기 깜빡임(led 명령)이 장면 0을 지워, 끝나면 pad-usb가 스스로 다시 올린다. 방향이 바뀔 때와 같은 길(reshow)이다
  t.pad.find(A);
  t.flush();
  t.frame(2200);
  expect(heads(t.fresh())).toEqual([0]);
  t.feed(`G,1,0,${PIC_CODE.storeFail}`); // 한 번 다시
  t.feed(`G,1,0,${PIC_CODE.storeFail}`); // 또 실패: led로 돌아가 core에 알린다
  const after = t.fresh();
  expect(after.filter((l) => l.startsWith("led,1,")).length).toBe(1);
  // pic 머리 줄은 두 번: 한 번 다시 올린 것, 그리고 core가 다시 보낸 것(led 줄 뒤)
  const lastLed = after.findLastIndex((l) => l.startsWith("led,1,"));
  expect(heads(after.slice(lastLed))).toEqual([0]);
  expect(t.row(0)).toEqual({ cubeId: A, scene: 0, state: "sending" });
  t.feed("G,1,0,0");
  expect(t.row(0)).toEqual({ cubeId: A, scene: 0, state: "ok" });
  expect(t.answer()).toEqual([]);
});

it("그림을 받지 못하는 패드: 전부 지우기 · 장면 0이 101 실패로 남아 화면이 알릴 수 있고, led 줄은 계속 나간다", async () => {
  const t = seam();
  await t.api.setAppPic("그림 없는 앱", P);
  await t.api.setScenePic(9, P);
  t.flush();
  t.runner.tick(0);
  t.runner.tick(30_000);
  t.flush();
  t.runner.tick(60_000); // G가 한 번도 없어 미지원으로 본다
  t.flush();
  expect(t.row(255)).toEqual({ cubeId: A, scene: 255, state: "failed", code: PIC_CODE.unsupported });
  expect(t.row(0)).toEqual({ cubeId: A, scene: 0, state: "failed", code: PIC_CODE.unsupported });
  // 전부 지우기가 실패해 캐릭터 장면은 보내지도 않았다: 장면마다의 줄이 없다
  expect(t.row(9)).toBeUndefined();
  t.fresh();
  // 장면 0을 기억하지 않아 led 줄이 막히지 않는다
  t.store.change((s) => {
    s.cubes[0]!.window = null;
    s.windows[0]!.owner = null;
  });
  t.flush();
  expect(t.fresh().filter((l) => l.startsWith("led,1,")).length).toBeGreaterThan(0);
});

it("모든 큐브에 다시 올리기: 전부 지우기 뒤에 장면 0과 캐릭터 장면을 한 번씩 올리고 core가 장면 0 결과도 적는다", async () => {
  const t = seam();
  await t.api.setAppPic("그림 없는 앱", P);
  await t.api.setScenePic(9, P);
  t.flush();
  expect(t.answer()).toEqual([255, 0, 9]);
  expect(t.store.get().cubes[0]!.sentScenes).toEqual({ 9: picKey(P) });
  await t.api.resendScenes();
  t.flush();
  expect(t.row(0)).toEqual({ cubeId: A, scene: 0, state: "sending" });
  expect(t.answer()).toEqual([255, 0, 9]);
  expect([t.row(255), t.row(0), t.row(9)].map((e) => e?.state)).toEqual(["ok", "ok", "ok"]);
  expect(t.store.get().cubes[0]!.sentScenes).toEqual({ 9: picKey(P) });
});

it("core가 다시 켜져도 앞 core가 보낸 올리기의 G가 새 그림의 성공으로 적히지 않는다", async () => {
  const t = seam();
  expect(t.answer()).toEqual([255]);
  const red: LedPic = { ...P, palette: ["#FF0000"] };
  const green: LedPic = { ...P, palette: ["#00FF00"] };
  await t.api.setScenePic(9, red);
  t.flush();
  expect(heads(t.fresh())).toEqual([9]); // 빨강을 올리는 중
  await t.api.setScenePic(9, green); // 결과를 기다리는 중이라 아직 보내지 않는다
  t.flush();
  t.restartCore(); // 새 core는 초록을 보낸다
  t.feed("G,1,9,0"); // 빨강의 G
  t.feed("G,1,9,3"); // 초록: 한 번 다시
  t.feed("G,1,9,3"); // 또 실패
  expect(t.row(9)).toEqual({ cubeId: A, scene: 9, state: "failed", code: 3 });
  expect(t.store.get().cubes[0]!.sentScenes?.[9]).toBeUndefined();
});

it("Chrome에서 빠르게 탭을 바꾸면 전송 중인 그림 다음에는 최신 그림만 USB로 보낸다", () => {
  const t = seam("Chrome");
  expect(t.answer()).toEqual([255, 0]);
  const switchTab = (site: string) => {
    t.store.change((s) => {
      s.windows[0]!.site = site;
    });
    t.flush();
  };
  switchTab("YouTube");
  expect(heads(t.fresh())).toEqual([0]);
  switchTab("Netflix");
  switchTab("Twitch");
  expect(heads(t.fresh())).toEqual([]);
  t.feed("G,1,0,0");
  const latest = t.fresh();
  expect(heads(latest)).toEqual([0]);
  const hex = latest
    .filter((line) => line.startsWith("Y1"))
    .map((line) => line.trim().slice(6))
    .join("");
  expect(decodePic(Buffer.from(hex, "hex"))).toEqual(appIconPic("Twitch"));
  expect(t.row(0)?.state).toBe("sending");
  t.feed("G,1,0,0");
  expect(t.row(0)?.state).toBe("ok");
  switchTab("Twitch");
  expect(t.answer()).toEqual([]);
});
