import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CubeSetting } from "@cubespace/protocol";
import { unbind } from "../src/bind";
import { A, B, C_OFF_PAD, D_DOWN, rig } from "./rig";

let r: Awaited<ReturnType<typeof rig>>;
let store: typeof r.store, api: typeof r.api, pad: typeof r.pad, win: typeof r.win, cube: typeof r.cube;

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  ({ store, api, pad, win, cube } = r);
});
afterEach(() => vi.useRealTimers());

// 큐브 다이얼 단계(셔틀): 0이 아니면 열기 · 넘기기, 0으로 세우면 1 s 뒤 확정
const dial = (id: string, level: -2 | -1 | 0 | 1 | 2) => pad.send("dial", { id, level });

// 큐브 A를 AI 모드로 하고 세팅을 담는다
const aiCube = (settings: CubeSetting[]) =>
  store.change((s) => {
    const c = s.cubes.find((x) => x.mac4 === A)!;
    c.mode = "ai";
    c.settings = settings;
    c.current = 0;
  });
const THREE: CubeSetting[] = [
  { usage: "u1", stage: "all" },
  { usage: "u1", stage: "plan" },
  { usage: "u2", stage: "all" },
];

describe("큐브를 돌려 창 고르기(셔틀 다이얼)", () => {
  it("닫힌 목록은 단계가 0이 아니게 되면 열기만 한다. 후보에 다른 큐브의 창 · 관리자 권한 · 응답 없음 창은 없다", () => {
    dial(A, 1);
    const p = store.get().picker!;
    expect(p.kind).toBe("window");
    expect(p.items.map((i) => i.id)).toEqual(["w1", "w3", "w4", "none"]);
    expect(p.index).toBe(0); // 지금 묶인 창
  });

  it("±1이면 1000 ms마다 한 칸, ±2로 바꾸면 그때부터 500 ms마다. 끝에서 반대쪽으로 넘어간다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(999);
    expect(store.get().picker!.index).toBe(0);
    vi.advanceTimersByTime(1);
    expect(store.get().picker!.index).toBe(1);
    vi.advanceTimersByTime(700);
    dial(A, 2); // 여기서부터 500 ms를 센다
    vi.advanceTimersByTime(499);
    expect(store.get().picker!.index).toBe(1);
    vi.advanceTimersByTime(1);
    expect(store.get().picker!.index).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(store.get().picker!.index).toBe(0); // 4줄이라 끝에서 처음으로
    dial(A, -1);
    vi.advanceTimersByTime(1000);
    expect(store.get().picker!.index).toBe(3);
  });

  it("같은 단계가 다시 와도 넘기는 박자를 다시 세지 않는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(700);
    dial(A, 1);
    vi.advanceTimersByTime(300);
    expect(store.get().picker!.index).toBe(1);
  });

  it("돌려 둔 채로는 확정하지 않는다(멈추면 확정하는 시간 없음). 큐브는 1 s마다 같은 단계를 다시 보낸다", () => {
    dial(A, 1);
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(1000);
      dial(A, 1);
    }
    expect(store.get().picker).not.toBeNull();
    expect(cube(A).window).toBe("w1");
    expect(win.sent("command")).toEqual([]);
  });

  it("0이 되면 강조 줄로 확정한다. 새 창이 앞 창의 칸에 들어가며 앞 창은 최소화한다", () => {
    const rectOf = (hwnd: string) =>
      win
        .sent("applyLayout")
        .at(-1)!
        .items.find((i) => i.hwnd === hwnd)?.rect;
    const before = rectOf("w1");
    expect(before).toBeDefined();
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    expect(cube(A).window).toBe("w1");
    dial(A, 0);
    vi.advanceTimersByTime(1000); // 세운 뒤 1 s
    expect(store.get().picker).toBeNull();
    expect(cube(A).window).toBe("w3");
    expect(store.get().windows.find((w) => w.id === "w1")).toMatchObject({ owner: null, status: "minimized" });
    expect(rectOf("w3")).toEqual(before);
    expect(win.sent("command")).toEqual([expect.objectContaining({ hwnd: "w1", cmd: "minOnly" })]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("앞 창이 옮길 수 없는 창이면 상태를 그대로 두고 최소화하지 않는다", () => {
    store.change((s) => void (s.windows.find((w) => w.id === "w1")!.status = "noResponse"));
    dial(A, 1);
    vi.advanceTimersByTime(1000);
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).not.toBe("w1");
    expect(store.get().windows.find((w) => w.id === "w1")).toMatchObject({ owner: null, status: "noResponse" });
    expect(win.sent("command")).toEqual([]);
  });

  it("앞 창이 없던 큐브가 고르면 최소화 명령을 보내지 않는다", () => {
    store.change(
      (s) =>
        void unbind(
          s,
          s.cubes.find((x) => x.mac4 === A)!,
        ),
    );
    dial(A, 1);
    vi.advanceTimersByTime(1000);
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).not.toBeNull();
    expect(win.sent("command")).toEqual([]);
  });

  it("타이머가 다음 칸 시각보다 조금 일찍 울려도 남은 만큼 기다렸다 한 칸만 넘긴다", () => {
    dial(A, 1);
    vi.setSystemTime(Date.now() - 5); // 벽시계가 타이머보다 5 ms 늦다
    vi.advanceTimersByTime(1000);
    expect(store.get().picker!.index).toBe(0);
    expect(vi.getTimerCount()).toBe(2); // 다시 건 넘기기 타이머 하나 + 다이얼 감시(2.5 s)
    vi.advanceTimersByTime(5);
    expect(store.get().picker!.index).toBe(1);
  });

  it("지금 묶인 창에서 확정하면 아무것도 바뀌지 않는다", () => {
    dial(A, 1);
    const before = win.sent("applyLayout").length;
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(store.get().picker).toBeNull();
    expect(cube(A).window).toBe("w1");
    expect(win.sent("applyLayout")).toHaveLength(before);
  });

  it("묶지 않음에서 확정하면 묶임을 풀고 그 창을 최소화한다", () => {
    dial(A, -1);
    vi.advanceTimersByTime(1000); // none
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).toBeNull();
    expect(win.sent("command")).toEqual([expect.objectContaining({ hwnd: "w1", cmd: "minOnly" })]);
  });

  it("목록이 닫힌 채 단계가 0이 되면 아무 일도 없다", () => {
    dial(A, 0);
    expect(store.get().picker).toBeNull();
    expect(store.get().notice).toBeNull();
  });

  it("고르는 중에 큐브를 패드에서 빼면 바로 닫히고 묶임은 바뀌지 않는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000);
    pad.send("cube", { id: A, xy: null });
    expect(store.get().picker).toBeNull();
    dial(A, 0);
    expect(cube(A).window).toBe("w1");
  });

  it("살짝 뜬(바닥 스위치가 떨어진) 큐브의 다이얼은 목록을 열지도 확정하지도 않는다", () => {
    pad.send("cube", { id: A, xy: [42, 61], lifted: true });
    expect(cube(A).state).toBe("lifted");
    dial(A, 1);
    expect(store.get().picker).toBeNull();
    dial(A, 0);
    vi.advanceTimersByTime(2000);
    expect(cube(A).window).toBe("w1");
  });

  it("고르는 중에 들면(removed 뒤 다이얼 0) 강조된 창으로 확정하지 않고 바로 취소한다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    pad.send("cube", { id: A, xy: [42, 61], lifted: true });
    expect(store.get().picker).toBeNull();
    dial(A, 0);
    vi.advanceTimersByTime(2000);
    expect(cube(A).window).toBe("w1");
    expect(win.sent("command")).toEqual([]);
    pad.send("cube", { id: A, xy: [40, 60] }); // 다시 놓아도 목록은 닫힌 채
    expect(store.get().picker).toBeNull();
  });

  it("0으로 세워 확정을 기다리는 동안 들어도 취소한다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    dial(A, 0);
    vi.advanceTimersByTime(500);
    pad.send("cube", { id: A, xy: [42, 61], lifted: true });
    expect(store.get().picker).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).toBe("w1");
    expect(win.sent("command")).toEqual([]);
  });

  it("빼기 규칙이 닫기여도 고르던 창이 아니라 원래 맡은 창에 빼기 규칙을 적용한다", async () => {
    await api.setRules({ lift: "close" });
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    pad.send("cube", { id: A, xy: [40, 60], lifted: true }); // S1 뗌
    dial(A, 0); // 큐브는 removed 다음에 0을 보낸다
    pad.send("cube", { id: A, xy: null }); // 들어 올려 빛이 사라짐
    vi.advanceTimersByTime(2000);
    expect(win.sent("command").map((c) => `${c.cmd} ${c.hwnd}`)).toEqual(["close w1"]);
  });

  it("넘기는 중 그 큐브의 다이얼 소식이 2.5 s 없으면(0이 빠짐) 확정하지 않고 취소한다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(2000);
    dial(B, 0); // 다른 큐브의 소식은 감시를 늦추지 않는다
    vi.advanceTimersByTime(499);
    expect(store.get().picker?.slot).toBe(cube(A).slot);
    vi.advanceTimersByTime(1);
    expect(store.get().picker).toBeNull();
    expect(cube(A).window).toBe("w1");
    expect(win.sent("command")).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("취소되거나 다른 큐브에 넘어간 뒤 같은 단계가 다시 와도(1 s 되풀이) 목록을 다시 열지 않는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(2500); // 소식이 끊겨 취소
    expect(store.get().picker).toBeNull();
    dial(A, 1);
    expect(store.get().picker).toBeNull();
    dial(B, 1);
    dial(A, 1);
    expect(store.get().picker?.slot).toBe(cube(B).slot);
    dial(A, 0);
    dial(A, -1); // 단계가 바뀌면 다시 연다
    expect(store.get().picker?.slot).toBe(cube(A).slot);
  });

  it("고르는 중에 큐브를 밀어 옮겨도 목록은 그대로다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    pad.send("cube", { id: A, xy: [60, 70] });
    expect(store.get().picker!.index).toBe(1);
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).toBe("w3");
  });

  it("고르는 중에 그 큐브의 무선이 끊기면 목록을 닫고 아무것도 바뀌지 않는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    pad.send("sync", {
      cubes: [
        { id: A, xy: [40, 60], link: "down", battPct: null },
        { id: B, xy: [150, 60], link: "up", battPct: 80 },
      ],
    });
    expect(store.get().picker).toBeNull();
    dial(A, 0);
    expect(cube(A).window).toBe("w1");
  });

  it("강조된 창이 닫히면 그 줄이 빠지고 다음 줄로 옮긴다(넘기는 박자는 그대로). 후보가 없어지면 닫는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    vi.advanceTimersByTime(500);
    win.send("windowClosed", { hwnd: "w3" });
    const p = store.get().picker!;
    expect(p.items.map((i) => i.id)).toEqual(["w1", "w4", "none"]);
    expect(p.items[p.index]!.id).toBe("w4");
    vi.advanceTimersByTime(500);
    expect(store.get().picker!.index).toBe(2);

    // 남은 후보 창이 모두 닫혀 "묶지 않음"만 남으면 닫힌다
    win.send("windowClosed", { hwnd: "w1" });
    win.send("windowClosed", { hwnd: "w4" });
    expect(store.get().picker).toBeNull();
  });

  it("강조 줄보다 앞의 창이 닫혀도 강조는 같은 창에 남는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    win.send("windowClosed", { hwnd: "w1" });
    const p = store.get().picker!;
    expect(p.items[p.index]!.id).toBe("w3");
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).toBe("w3");
  });

  it("고르는 중에 규칙이 바뀌어 후보에서 빠진 창은 확정되지 않는다", async () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3 (앱 "메모장")
    await api.setRules({ skipApps: ["메모장"] });
    expect(store.get().picker!.items.some((i) => i.id === "w3")).toBe(false);
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).window).not.toBe("w3");
  });

  it("패드 밖(빼낸 큐브 포함) · 끊긴 큐브와 모르는 큐브의 다이얼은 무시한다", () => {
    dial("ZZ:99", 1);
    dial(C_OFF_PAD, 1);
    dial(D_DOWN, 1);
    pad.send("cube", { id: B, xy: null });
    dial(B, 1);
    expect(store.get().picker).toBeNull();
    // 끊긴 큐브의 0은 열린 목록을 확정하지도 닫지도 않는다
    dial(A, 1);
    dial(D_DOWN, 0);
    expect(store.get().picker?.slot).toBe(cube(A).slot);
  });

  it("다른 큐브를 돌리면 앞 목록은 닫고 새로 연다. 앞 큐브의 0은 새 목록을 건드리지 않는다", () => {
    dial(A, 1);
    dial(B, 1);
    expect(store.get().picker!.slot).toBe(cube(B).slot);
    dial(A, 0);
    expect(store.get().picker!.slot).toBe(cube(B).slot);
    expect(cube(A).window).toBe("w1");
  });

  it("무선이 끊겼다 붙으면 그 큐브의 단계 기억을 지워 다시 붙은 뒤 첫 +1로 목록을 연다", () => {
    dial(A, 1);
    const cubes = (link: "up" | "down") => [
      { id: A, xy: [40, 60], link, battPct: 80 },
      { id: B, xy: [150, 60], link: "up", battPct: 80 },
    ];
    pad.send("sync", { cubes: cubes("down") });
    expect(store.get().picker).toBeNull();
    pad.send("sync", { cubes: cubes("up") });
    dial(A, 1);
    expect(store.get().picker?.slot).toBe(cube(A).slot);
  });

  it("돌려 둔 채 들어 0을 잃었어도 다시 놓으면(놓은 방향이 0) 첫 +1로 목록을 연다", () => {
    dial(A, 1);
    pad.send("cube", { id: A, xy: [42, 61], lifted: true }); // removed 뒤 오는 0이 빠짐
    pad.send("cube", { id: A, xy: [40, 60] });
    dial(A, 1);
    expect(store.get().picker?.slot).toBe(cube(A).slot);
  });

  it("패드가 끊기면 목록을 닫는다", () => {
    dial(A, 1);
    pad.close();
    expect(store.get().picker).toBeNull();
  });
});

describe("0으로 세운 뒤 1 s 확정(12/01 결정)", () => {
  const p = () => store.get().picker;
  const cmds = () => win.sent("command").map((c) => `${c.cmd} ${c.hwnd}`);

  it("0이 되면 넘기기를 멈추고 999 ms까지는 확정하지 않다가 1000 ms에 강조 줄로 확정한다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    dial(A, 0);
    expect(p()).toMatchObject({ index: 1, level: 0, until: Date.now() + 1000 });
    vi.advanceTimersByTime(999);
    expect(p()).toMatchObject({ index: 1, level: 0 });
    expect(cube(A).window).toBe("w1");
    expect(cmds()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(p()).toBeNull();
    expect(cube(A).window).toBe("w3");
    expect(cmds()).toEqual(["minOnly w1"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("0 뒤 500 ms에 다시 +1이면 확정하지 않고 그때부터 1000 ms 뒤 한 칸 넘긴다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    dial(A, 0);
    vi.advanceTimersByTime(500);
    dial(A, 1);
    expect(p()).toMatchObject({ index: 1, level: 1 });
    vi.advanceTimersByTime(999);
    expect(p()!.index).toBe(1);
    vi.advanceTimersByTime(1);
    expect(p()!.index).toBe(2);
    expect(cube(A).window).toBe("w1");
  });

  it("+1 → 0 → −1을 1 s 안에 하면 거꾸로 넘기고 확정하지 않는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000); // w3
    dial(A, 0);
    vi.advanceTimersByTime(300);
    dial(A, -1);
    vi.advanceTimersByTime(1000);
    expect(p()).toMatchObject({ index: 0, level: -1 });
    expect(cube(A).window).toBe("w1");
    expect(cmds()).toEqual([]);
  });

  it("0이 또 와도(펌웨어가 한 번 더 보냄) 확정 시각을 다시 세지 않는다", () => {
    dial(A, 1);
    vi.advanceTimersByTime(1000);
    dial(A, 0);
    vi.advanceTimersByTime(300);
    dial(A, 0);
    vi.advanceTimersByTime(700);
    expect(p()).toBeNull();
    expect(cube(A).window).toBe("w3");
  });
});

describe("AI 모드 큐브는 세팅을 고른다", () => {
  it("AI 모드 큐브는 담아 둔 세팅을 고른다. 0이 되면 current가 바뀐다", () => {
    aiCube(THREE);
    dial(A, 1);
    expect(store.get().picker!.kind).toBe("usage");
    expect(store.get().picker!.items.map((i) => `${i.title} · ${i.sub}`)).toEqual([
      "웹 앱 개발 · 전체 과정",
      "웹 앱 개발 · 기획만",
      "강의 슬라이드 · 전체 과정",
    ]);
    vi.advanceTimersByTime(2000);
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).current).toBe(2);
    expect(cube(A).window).toBe("w1"); // 창은 그대로
  });

  it("모르는 틀이나 과정이 틀과 다른 프리셋은 고르기 목록에 없다", () => {
    store.change((s) => {
      const u1 = s.usages.find((u) => u.id === "u1")!;
      s.usages.push(
        { ...structuredClone(u1), id: "u8", frame: "gone" },
        { ...structuredClone(u1), id: "u9", stages: u1.stages.filter((x) => x.key !== "design") },
      );
    });
    aiCube([...THREE, { usage: "u8", stage: "all" }, { usage: "u9", stage: "plan" }]);
    dial(A, 1);
    expect(store.get().picker!.items.map((i) => i.id)).toEqual(["u1|all", "u1|plan", "u2|all"]);
  });

  it("AI 모드에서 세팅이 하나 이하면 목록을 열지 않는다", () => {
    aiCube([{ usage: "u1", stage: "all" }]);
    dial(A, 1);
    expect(store.get().picker).toBeNull();
  });

  it("고르는 중에 지금 줄과 그 앞 줄이 같이 빠져도 강조는 새 지금 줄과 같고 확정해도 바뀌지 않는다", async () => {
    aiCube([
      { usage: "u1", stage: "all" },
      { usage: "u2", stage: "all" },
      { usage: "u1", stage: "plan" },
      { usage: "u3", stage: "all" },
      { usage: "u4", stage: "all" },
    ]);
    store.change((s) => void (s.cubes.find((x) => x.mac4 === A)!.current = 2)); // u1/plan
    dial(A, 1); // 열기만, 강조는 지금 줄
    expect(store.get().picker!.items[store.get().picker!.index]!.id).toBe("u1|plan");
    await api.removeCubeSetting(cube(A).slot, "u1");
    const row = cube(A).settings[cube(A).current]!;
    const p = store.get().picker!;
    expect(p.items[p.index]!.id).toBe(`${row.usage}|${row.stage}`);
    dial(A, 0);
    vi.advanceTimersByTime(1000);
    expect(cube(A).settings[cube(A).current]).toEqual(row);
  });

  it("세팅을 고르는 중에 용도를 지워 줄이 하나만 남으면 목록을 닫고 current가 범위 안에 남는다", async () => {
    aiCube(THREE);
    dial(A, 1);
    vi.advanceTimersByTime(2000); // u2
    await api.deleteUsage("u1");
    expect(store.get().picker).toBeNull(); // 줄이 1개 남아 닫힌다
    expect(cube(A).settings).toEqual([{ usage: "u2", stage: "all" }]);
    expect(cube(A).current).toBe(0);
  });
});
