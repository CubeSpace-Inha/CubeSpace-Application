import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CubeSetting, ItemResult } from "@cubespace/protocol";
import { bindWindow } from "../src/bind";
import { leftOut, NOTICE_MS } from "../src/notice";
import { seedDev } from "../src/seed";
import { A, B, C_OFF_PAD, D_DOWN, rig, setup } from "./rig";
import { fakeConn } from "./fakeConn";

let r: Awaited<ReturnType<typeof rig>>;
let store: typeof r.store, pad: typeof r.pad;

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  ({ store, pad } = r);
});
afterEach(() => vi.useRealTimers());

// 큐브 A가 고를 창이 없게 한다: 남는 창을 닫고 A의 창도 비운다
const noCandidates = () =>
  store.change((s) => {
    s.windows = s.windows.filter((w) => w.id === "w2");
    s.cubes.find((c) => c.mac4 === A)!.window = null;
  });
const aiCube = (settings: CubeSetting[]) =>
  store.change((s) => {
    const c = s.cubes.find((x) => x.mac4 === A)!;
    c.mode = "ai";
    for (const u of s.usages) u.inRotation = settings.some((x) => x.usage === u.id);
    c.settings = settings.slice(0, 1);
    c.current = 0;
  });

describe("안 될 때 이유 알림", () => {
  it("후보가 없는 큐브를 돌리면 noWindows가 뜨고 목록은 열리지 않는다", () => {
    noCandidates();
    pad.send("dial", { id: A, level: 1 });
    expect(store.get().picker).toBeNull();
    expect(store.get().notice).toMatchObject({ slot: 0, kind: "noWindows" });
  });

  it("2500 ms 뒤에 사라진다(2499 ms에는 아직 있다)", () => {
    noCandidates();
    pad.send("dial", { id: A, level: 1 });
    vi.advanceTimersByTime(NOTICE_MS - 1);
    expect(store.get().notice).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(store.get().notice).toBeNull();
  });

  it("목록이 열리는 돌리기는 앞 알림을 지운다", () => {
    aiCube([]);
    pad.send("dial", { id: A, level: 1 });
    expect(store.get().notice?.kind).toBe("noSettings");
    aiCube([
      { usage: "u1", stage: "all" },
      { usage: "u2", stage: "all" },
    ]);
    pad.send("dial", { id: A, level: 0 }); // 되돌렸다가 다시 돌린다(같은 단계의 되풀이는 닫힌 목록을 열지 않는다)
    pad.send("dial", { id: A, level: 1 });
    expect(store.get().picker).not.toBeNull();
    expect(store.get().notice).toBeNull();
  });

  it("AI 큐브: 세팅 0개는 noSettings, 1개는 oneSetting", () => {
    aiCube([]);
    pad.send("dial", { id: A, level: 1 });
    expect(store.get().notice).toMatchObject({ slot: 0, kind: "noSettings" });
    aiCube([{ usage: "u1", stage: "all" }]);
    pad.send("dial", { id: A, level: 0 });
    pad.send("dial", { id: A, level: 1 });
    expect(store.get().notice).toMatchObject({ slot: 0, kind: "oneSetting" });
    expect(store.get().picker).toBeNull();
  });

  it("패드 밖 · 끊긴 큐브를 돌려도 알림은 없다", () => {
    aiCube([]);
    pad.send("cube", { id: B, xy: null }); // 패드에서 뺐다
    for (const id of [C_OFF_PAD, D_DOWN, B]) pad.send("dial", { id, level: 1 });
    expect(store.get().notice).toBeNull();
  });

  it("창을 맡은 큐브가 다섯이 되면 다섯 번째 큐브로 full4가 한 번만 뜬다", () => {
    const give = (slot: number, hwnd: string) =>
      store.change((s) => {
        const c = s.cubes.find((x) => x.slot === slot)!;
        c.link = "up";
        c.xy = [20 * slot, 100];
        s.windows.find((w) => w.id === hwnd)!.status = "linked";
        bindWindow(s, c, hwnd);
      });
    give(2, "w3");
    give(3, "w4");
    expect(store.get().notice).toBeNull();
    expect(leftOut(store.get())).toEqual([]);
    give(4, "w5");
    expect(store.get().notice).toMatchObject({ slot: 4, kind: "full4" });
    expect(leftOut(store.get())).toEqual([4]);
    vi.advanceTimersByTime(NOTICE_MS);
    expect(store.get().notice).toBeNull();
    store.change((s) => (s.cubes[0]!.battPct = 70)); // 다른 변경은 되풀이하지 않는다
    expect(store.get().notice).toBeNull();
  });

  it("맡은 창이 옮길 수 없는 창으로 바뀌면 cantMove", async () => {
    const { store: st, win } = setup();
    seedDev(st);
    const w = fakeConn((t, p) =>
      t === "listMonitors"
        ? [{ no: 1, primary: true, work: [0, 0, 1920, 1040] }]
        : t === "listWindows"
          ? [
              {
                hwnd: "1",
                exe: "code.exe",
                title: "a",
                minimized: false,
                elevated: false,
                top: false,
                rect: [0, 0, 1, 1],
                z: 0,
              },
            ]
          : (p as { items: { hwnd: string }[] }).items.map((i): ItemResult => ({
              hwnd: i.hwnd,
              ok: false,
              error: "관리자 권한 창",
            })),
    );
    await win.attach(w.conn);
    st.change((s) => {
      const c = s.cubes[0]!;
      c.link = "up";
      c.xy = [40, 60];
      bindWindow(s, c, "1");
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(st.get().windows.find((x) => x.id === "1")!.status).toBe("excluded");
    expect(st.get().notice).toMatchObject({ slot: 0, kind: "cantMove" });
  });
});
