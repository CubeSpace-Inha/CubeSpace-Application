import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appIconPic,
  ICON_ROWS,
  REG_ICONS,
  type AiRun,
  type LedPic,
  type Snapshot,
  type WinInfo,
} from "@cubespace/protocol";
import { cubeLed, padCells, scene0For } from "../src/display";
import { NONE } from "../src/picker";
import { A, rig } from "./rig";
import { fakeConn } from "./fakeConn";

// 큐브 윗면 도안과 패드 창 그림

type R = Awaited<ReturnType<typeof rig>>;
let r: R;
let over: Record<string, Partial<WinInfo>>;

beforeEach(async () => {
  vi.useFakeTimers();
  over = {};
  r = await rig(over);
});
afterEach(() => vi.useRealTimers());

const win = (hwnd: string, rect: WinInfo["rect"], z = 0, minimized = false) => ({ hwnd, rect, z, minimized });
const FULL: WinInfo["rect"] = [0, 0, 1, 1];
const grid = (cells: string) => Array.from({ length: 16 }, (_, y) => cells.slice(y * 24, y * 24 + 24));
const cells = (wins: ReturnType<typeof win>[]) => padCells(r.store.get(), wins);

describe("padCells", () => {
  it("묶인 창 하나가 꽉 차면 바깥 둘레가 모두 슬롯 색이고 안쪽은 꺼진다", () => {
    const c = cells([win("w1", FULL)]);
    expect(c).toHaveLength(384);
    const g = grid(c);
    expect(g[0]).toBe("1".repeat(24));
    expect(g[15]).toBe("1".repeat(24));
    for (const row of g.slice(1, 15)) expect(row).toBe("1" + ".".repeat(22) + "1");
  });

  it("안 묶인 창(왼쪽 반) 옆의 앞 묶인 창(오른쪽 반): 왼쪽 둘레 w, 오른쪽 둘레 1", () => {
    const g = grid(cells([win("w1", [0.5, 0, 1, 1], 0), win("w3", [0, 0, 0.5, 1], 1)]));
    expect(g[5]![0]).toBe("w");
    expect(g[5]![11]).toBe("w");
    expect(g[5]![12]).toBe("1");
    expect(g[5]![23]).toBe("1");
    expect(g[0]!.slice(0, 12)).toBe("w".repeat(12));
  });

  it("묶은 큐브의 슬롯대로 글자가 달라진다", () => {
    const g = grid(cells([win("w2", FULL)]));
    expect(g[0]).toBe("2".repeat(24));
  });

  it("AI 모드 큐브가 기억하는 창은 묶을 수 없으니 안 묶인 창(w)이 아니라 그 큐브의 색으로 그린다", () => {
    r.store.change((s) => void (s.cubes[0]!.mode = "ai"));
    expect(grid(cells([win("w1", FULL)]))[0]).toBe("1".repeat(24));
  });

  it("AI 칸은 창이 그 자리에 없어도 그 큐브의 슬롯 숫자로 테두리를 그린다", async () => {
    await r.api.setMode(1, "ai"); // B의 칸 [0.475, 0, 1, 1] → 11~23열
    const g = grid(cells([]));
    expect(g[0]).toBe(".".repeat(11) + "2".repeat(13));
    expect(g[15]).toBe(".".repeat(11) + "2".repeat(13));
    for (const row of g.slice(1, 15)) expect(row).toBe(".".repeat(11) + "2" + ".".repeat(11) + "2");
  });

  it("AI 칸은 앞에 그려 뒤 창이 그 칸을 쓰지 않는다", async () => {
    await r.api.setMode(1, "ai");
    const g = grid(cells([win("w3", FULL, 0)]));
    expect(g[5]![0]).toBe("w");
    expect(g[5]![11]).toBe("2");
    expect(g[5]![23]).toBe("2");
    expect(g[0]!.slice(0, 11)).toBe("w".repeat(11));
  });

  it("완전히 가려진 안 묶인 창은 그리지 않는다", () => {
    expect(cells([win("w1", FULL, 0), win("w3", FULL, 1)])).not.toContain("w");
  });

  it("앞 창이 덮은 칸은 뒤 창이 쓰지 않는다(z가 작은 쪽이 앞)", () => {
    const g = grid(cells([win("w3", FULL, 5), win("w1", [0, 0, 0.5, 1], 0)]));
    expect(g[5]![11]).toBe("1");
    expect(g[5]![5]).toBe(".");
    expect(g[0]![12]).toBe("w"); // 뒤 창 둘레도 덮이지 않은 칸은 남는다
    expect(g[5]![23]).toBe("w");
    expect(g[5]![12]).toBe(".");
  });

  it("최소화된 창 · 후보가 아닌 창(응답 없음 · 관리자) · 주 모니터 밖 창은 그리지 않는다", () => {
    const off = win("w3", [1.2, 0, 2, 1]);
    expect(cells([win("w1", FULL, 0, true), win("w5", FULL), win("w6", FULL), off])).toBe(".".repeat(384));
  });

  it("고르기 목록 설정이 후보를 거른다(항상 위 · 묶지 않을 앱)", () => {
    r.store.change((s) => {
      s.windows.find((w) => w.id === "w3")!.top = true;
    });
    expect(cells([win("w3", FULL)])).toBe(".".repeat(384));
    r.store.change((s) => {
      s.settings.rules.topSkip = false;
    });
    expect(cells([win("w3", FULL)])).toContain("w");
    r.store.change((s) => {
      s.settings.rules.skipApps = ["메모장"];
    });
    expect(cells([win("w3", FULL)])).toBe(".".repeat(384));
  });

  it("고르는 중 강조된 창은 고르는 큐브의 빠른 깜빡 글자", () => {
    r.store.change((s) => {
      s.picker = {
        slot: 1,
        kind: "window",
        items: [
          { id: "w3", title: "", sub: "" },
          { id: NONE, title: "", sub: "" },
        ],
        index: 0,
        level: 1,
        until: 0,
      };
    });
    const g = grid(cells([win("w3", FULL)]));
    expect(g[0]).toBe("B".repeat(24));
  });

  it("묶지 않음 줄이 강조되면 어떤 창도 강조하지 않는다", () => {
    r.store.change((s) => {
      s.picker = {
        slot: 0,
        kind: "window",
        items: [
          { id: "w3", title: "", sub: "" },
          { id: NONE, title: "", sub: "" },
        ],
        index: 1,
        level: 1,
        until: 0,
      };
    });
    expect(cells([win("w3", FULL)])).not.toMatch(/[A-F]/);
  });

  it("더 못 미는 선은 r", () => {
    r.store.change((s) => {
      s.pushLimit = { line: 0 };
    });
    const sp = r.store.get().split!.lines[0]!; // 세로선 0.475 → 11.4칸
    expect(sp.axis).toBe("x");
    const g = grid(cells([win("w1", [0, 0, 0.475, 1]), win("w2", [0.475, 0, 1, 1])]));
    for (const row of g) expect(row[11]).toBe("r");
    expect(g[5]![0]).toBe("1");
    expect(g[5]![23]).toBe("2");
  });
});

describe("cubeLed", () => {
  const cube = (slot: number) => r.store.get().cubes[slot]!;

  it("AI 모드는 세팅 번호(현재 + 1, 최대 9) 노랑", () => {
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
      s.cubes[0]!.current = 1;
      s.cubes[1]!.mode = "ai";
      s.cubes[1]!.current = 12;
    });
    expect(cubeLed(r.store.get(), cube(0))).toEqual({ cubeId: A, glyph: "2", color: "#FFDC00", blink: false });
    expect(cubeLed(r.store.get(), cube(1)).glyph).toBe("9");
  });

  it("창 모드 묶임은 그 앱 도안, 도안이 없으면 등록 아이콘, 흰색", () => {
    expect(cubeLed(r.store.get(), cube(0))).toEqual({
      cubeId: A,
      glyph: ICON_ROWS.vscode,
      color: "#FFFFFF",
      blink: false,
    });
    expect(cubeLed(r.store.get(), cube(1)).glyph).toEqual(REG_ICONS.heart); // Chrome 도안 없음
  });

  it("앱 이름은 명시한 표로 도안을 찾고(메모장 · Windows Terminal), 이름이 우연히 같아도 쓰지 않는다", () => {
    const set = (app: string) => {
      r.store.change((s) => {
        s.windows.find((w) => w.id === "w1")!.app = app;
      });
      return cubeLed(r.store.get(), cube(0)).glyph;
    };
    expect(set("메모장")).toEqual(ICON_ROWS.notepad);
    expect(set("Windows Terminal")).toEqual(ICON_ROWS.prompt);
    expect(set("search")).toEqual(REG_ICONS.heart);
    expect(set("q")).toEqual(REG_ICONS.heart);
  });

  it("안 묶인 큐브는 빈 도안(큐브가 미지정 눈을 그린다)", () => {
    expect(cubeLed(r.store.get(), cube(2))).toEqual({ cubeId: "A2:F2", glyph: "none", color: "#FFFFFF", blink: false });
  });
});

describe("scene0For", () => {
  const P: LedPic = { loop: false, palette: ["#FF0000"], frames: [{ ms: 100, px: Array<number>(64).fill(1) }] };
  // 스냅샷 사본을 고쳐 본다(순수 함수)
  const snap = (fn: (s: Snapshot) => void = () => {}) => {
    const s = structuredClone(r.store.get());
    fn(s);
    return s;
  };
  const run = (phase: AiRun["phase"]): AiRun => ({
    phase,
    task: "일",
    step: 1,
    usage: "u3",
    stage: "implement",
    name: "버그 고치기",
    frame: "dev",
    frameVersion: 1,
    stages: [],
    at: 0,
    flow: [],
    workDir: "/w",
    read: [],
  });
  // A의 세팅은 u3 하나다(견본)
  const aiA = (fn: (s: Snapshot) => void = () => {}) =>
    snap((s) => {
      s.cubes[0]!.mode = "ai";
      s.usages.find((u) => u.id === "u3")!.led = P;
      fn(s);
    });

  it("창 모드: 사용자 그림을 우선하고 기본 컬러 도안은 묶인 창에만 보낸다", () => {
    const s = snap((x) => (x.led.apps["VS Code"] = P)); // A ↔ w1(VS Code)
    expect(scene0For(s, s.cubes[0]!)).toEqual(P);
    expect(scene0For(s, s.cubes[1]!)).toEqual(appIconPic("Chrome"));
    expect(scene0For(s, s.cubes[2]!)).toBeNull(); // C 안 묶임
    const t = snap((x) => (x.windows.find((w) => w.id === "w1")!.app = "toString"));
    expect(scene0For(t, t.cubes[0]!)).toBeNull(); // 객체 속성 이름과 같은 앱이라도 그림으로 읽지 않는다
  });

  it("AI 모드: 작업이 없거나 phase가 done · halt · fail이면 c.settings[c.current]?.usage를 s.usages에서 찾은 프리셋의 led", () => {
    const s = aiA();
    expect(scene0For(s, s.cubes[0]!)).toEqual(P);
    for (const phase of ["done", "halt", "fail"] as const) {
      const t = aiA((x) => (x.cubes[0]!.ai = run(phase)));
      expect(scene0For(t, t.cubes[0]!)).toEqual(P);
    }
  });

  it("AI 모드: run · ask이거나 effortEdit이거나, 배정이 없거나 프리셋이 지워졌으면 null", () => {
    for (const phase of ["run", "ask"] as const) {
      const t = aiA((x) => (x.cubes[0]!.ai = run(phase)));
      expect(scene0For(t, t.cubes[0]!)).toBeNull();
    }
    const edit = aiA((x) => (x.cubes[0]!.effortEdit = true));
    expect(scene0For(edit, edit.cubes[0]!)).toBeNull();
    const none = aiA((x) => (x.cubes[0]!.settings = []));
    expect(scene0For(none, none.cubes[0]!)).toBeNull();
    const gone = aiA((x) => (x.usages = x.usages.filter((u) => u.id !== "u3")));
    expect(scene0For(gone, gone.cubes[0]!)).toBeNull();
    const plain = snap((x) => (x.cubes[0]!.mode = "ai")); // 프리셋에 그림이 없다
    expect(scene0For(plain, plain.cubes[0]!)).toBeNull();
  });
});

describe("보내기", () => {
  const leds = () => r.pad.sent("led");
  const frames = () => r.pad.sent("padFrame");

  it("붙을 때 큐브 여섯 개의 led와 padFrame이 나가고, 묶인 뒤에는 바뀐 것만 더 나간다", () => {
    expect(frames()).toHaveLength(3); // 붙을 때(창 없음) · 창 목록이 들어온 뒤 · A · B를 묶은 뒤
    // rig가 붙은 뒤에 A · B를 묶는다: 윗면은 그 둘만, 패드 그림은 한 번 더
    expect(leds().map((l) => (l as { cubeId: string }).cubeId)).toEqual([
      ...["A2:F0", "A2:F1", "A2:F2", "A2:F3", "A2:F4", "A2:F5"],
      "A2:F0",
      "A2:F1",
    ]);
  });

  it("상태가 안 바뀌면 다시 보내지 않고, 바뀐 큐브 것만 보낸다", () => {
    const [l0, f0] = [leds().length, frames().length];
    r.store.change((s) => {
      s.cubes[0]!.battPct = 50; // 윗면 · 패드 그림과 무관
    });
    expect([leds().length, frames().length]).toEqual([l0, f0]);
    r.store.change((s) => {
      s.cubes[0]!.mode = "ai";
    });
    expect(leds()).toHaveLength(l0 + 1);
    expect(leds().at(-1)).toMatchObject({ cubeId: A, glyph: "1", color: "#FFDC00" });
  });

  it("창 자리가 바뀌면 250 ms 안에 그림을 다시 보낸다", async () => {
    const n = frames().length;
    over.w1 = { rect: [0, 0, 0.5, 1] };
    await vi.advanceTimersByTimeAsync(300);
    expect(frames()).toHaveLength(n + 1);
    expect(frames().at(-1)).toEqual({ cells: r.store.get().pad.cells });
    await vi.advanceTimersByTimeAsync(1000);
    expect(frames()).toHaveLength(n + 1); // 같은 자리면 더 안 보낸다
  });

  it("패드 프로그램이 다시 붙으면 모두 바로 다시 보낸다", () => {
    r.pad.close();
    const p2 = fakeConn();
    r.link.attach(p2.conn);
    expect(p2.sent.filter((x) => x.type === "led")).toHaveLength(6);
    expect(p2.sent.filter((x) => x.type === "padFrame")).toHaveLength(1);
    expect(p2.sent.filter((x) => x.type === "padBright")).toHaveLength(1);
    expect(p2.sent.filter((x) => x.type === "cubeBright")).toHaveLength(1);
  });

  it("큐브 윗면 밝기는 단계(1 ~ 8)로 붙을 때 한 번, 단계가 바뀔 때만 다시 보낸다", () => {
    const steps = () => r.pad.sent("cubeBright");
    expect(steps()).toEqual([{ step: 8 }]); // 기본 100% = 원래 밝기
    r.store.change((s) => {
      s.settings.prefs.cubeLed = 99; // 같은 단계 8
    });
    expect(steps()).toHaveLength(1);
    r.store.change((s) => {
      s.settings.prefs.cubeLed = 38;
    });
    expect(steps().at(-1)).toEqual({ step: 3 });
    expect(steps()).toHaveLength(2);
  });

  it("패드 LED 밝기는 붙을 때 한 번, 설정이 바뀔 때만 다시 보낸다", () => {
    const brights = () => r.pad.sent("padBright");
    expect(brights()).toEqual([{ pct: r.store.get().settings.prefs.padLed }]);
    r.store.change((s) => {
      s.cubes[0]!.battPct = 40; // 밝기와 무관
    });
    expect(brights()).toHaveLength(1);
    r.store.change((s) => {
      s.settings.prefs.padLed = 30;
    });
    expect(brights().at(-1)).toEqual({ pct: 30 });
    expect(brights()).toHaveLength(2);
  });
});

describe("놓기", () => {
  const move = (id: string, xy: [number, number]) => r.pad.send("cube", { id, xy });

  it("겹친 창은 맨 앞에 보이는 창에 묶는다", () => {
    r.store.change((s) => {
      s.cubes[1]!.window = null;
      s.windows.find((w) => w.id === "w2")!.owner = null;
    });
    over.w1 = { rect: [0, 0, 0.1, 0.1], z: 5 };
    over.w2 = { z: 0 };
    over.w3 = { z: 1 };
    return vi.advanceTimersByTimeAsync(300).then(() => {
      move("A2:F2", [150, 120]);
      expect(r.store.get().cubes[2]!.window).toBe("w2");
    });
  });

  it("주 모니터 밖 창에는 묶지 않는다", async () => {
    over.w3 = { rect: [1.2, 0, 2, 1] };
    await vi.advanceTimersByTimeAsync(300);
    move("A2:F2", [150, 120]);
    expect(r.store.get().cubes[2]!.window).toBeNull();
  });
});
