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
import { aiLook, aiNextChange, cubeLed, padCells, scene0For } from "../src/display";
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

  it("창 고르는 중에는 가리키는 칸의 창 도안, 묶지 않음 칸은 미지정 눈, 닫으면 묶인 창으로 돌아간다", () => {
    const pick = (index: number) =>
      r.store.change((s) => {
        s.picker = {
          slot: 0,
          kind: "window",
          items: [
            { id: "w1", title: "a", sub: "" },
            { id: "w2", title: "b", sub: "" },
            { id: NONE, title: "묶지 않음", sub: "" },
          ],
          index,
          level: 1,
          until: 0,
        };
      });
    pick(1); // w2는 Chrome(도안 없음 → 등록 아이콘)
    expect(cubeLed(r.store.get(), cube(0)).glyph).toEqual(REG_ICONS.heart);
    pick(2);
    expect(cubeLed(r.store.get(), cube(0)).glyph).toBe("none");
    pick(0);
    expect(cubeLed(r.store.get(), cube(0)).glyph).toEqual(ICON_ROWS.vscode);
    pick(1);
    expect(cubeLed(r.store.get(), cube(1)).glyph).toEqual(REG_ICONS.heart); // 다른 큐브는 그대로
    r.store.change((s) => (s.picker = null));
    expect(cubeLed(r.store.get(), cube(0)).glyph).toEqual(ICON_ROWS.vscode);
  });

  it("안 묶인 큐브는 빈 도안(큐브가 미지정 눈을 그린다)", () => {
    expect(cubeLed(r.store.get(), cube(2))).toEqual({ cubeId: "A2:F2", glyph: "none", color: "#FFFFFF", blink: false });
  });
});

describe("AI 상태 표시", () => {
  const CHECK_ROWS = [".......#", "......##", "#....##.", "##..##..", ".####...", "..##....", "........", "........"];
  const CROSS_ROWS = ["........", ".#....#.", "..#..#..", "...##...", "...##...", "..#..#..", ".#....#.", "........"];
  const base = (phase: AiRun["phase"], endedAt?: number): AiRun => ({
    phase,
    task: "일",
    step: 1,
    usage: "u3",
    stage: "implement",
    name: "버그 고치기",
    frame: "dev",
    frameVersion: 1,
    stages: [],
    at: 1,
    flow: [],
    workDir: "/w",
    read: [],
    ...(endedAt !== undefined && { endedAt }),
  });
  // 큐브 A(슬롯 0)를 AI 모드로 만들고 AI 칸(전체)을 배치에 둔다
  const ai = (phase: AiRun["phase"], endedAt?: number, fn: (s: Snapshot) => void = () => {}) => {
    const s = structuredClone(r.store.get());
    s.cubes[0]!.mode = "ai";
    s.cubes[0]!.ai = base(phase, endedAt);
    s.layout = [{ window: `ai:${s.cubes[0]!.mac4}`, rect: FULL }];
    fn(s);
    return s;
  };
  const top = (s: Snapshot, now: number) => grid(padCells(s, [], now))[0]![5];
  const led = (s: Snapshot, now: number) => cubeLed(s, s.cubes[0]!, now);

  it("aiLook: 끝남 · 멈춤은 끝난 뒤 3초만, 일하는 중 · 묻는 중 · 실패는 그대로", () => {
    expect(aiLook(ai("run").cubes[0]!, 0)).toBe("run");
    expect(aiLook(ai("ask").cubes[0]!, 0)).toBe("ask");
    expect(aiLook(ai("fail").cubes[0]!, 0)).toBe("fail");
    const done = ai("done", 1000).cubes[0]!;
    expect(aiLook(done, 1000)).toBe("done");
    expect(aiLook(done, 3999)).toBe("done");
    expect(aiLook(done, 4000)).toBe("idle");
    expect(aiLook(ai("halt", 1000).cubes[0]!, 3999)).toBe("halt");
    expect(aiLook(ai("halt", 1000).cubes[0]!, 4000)).toBe("idle");
    expect(aiLook(ai("done").cubes[0]!, 0)).toBe("idle"); // 끝난 시각이 없으면(옛 데이터) 평소
    const none = structuredClone(r.store.get());
    expect(aiLook(none.cubes[0]!, 0)).toBe("idle");
  });

  it("패드 AI 칸 테두리: 묻는 중 A · 실패 r이고 나머지는 슬롯 숫자로 고정", () => {
    const idle = ai("done", 0);
    idle.cubes[0]!.ai = undefined;
    expect(top(idle, 0)).toBe("1");
    expect(top(ai("run"), 0)).toBe("1");
    expect(top(ai("ask"), 0)).toBe("A");
    expect(top(ai("fail"), 0)).toBe("r");
    expect(top(ai("done", 1000), 1500)).toBe("A"); // 끝남은 묻는 중과 같게(3초 동안)
    expect(top(ai("done", 1000), 4000)).toBe("1");
  });

  it("패드 AI 칸 안쪽: 깜빡이는 상태만 은은한 채움(일하는 중 g, 묻는 중 · 끝남 G, 실패 R), 슬롯 3은 i, 나머지는 비움", () => {
    const mid = (s: Snapshot) => grid(padCells(s, [], 0))[8]![12];
    expect(mid(ai("run"))).toBe("g");
    expect(mid(ai("ask"))).toBe("G");
    expect(mid(ai("fail"))).toBe("R");
    expect(mid(ai("halt", 0))).toBe("W");
    expect(mid(ai("done", 0))).toBe("G"); // 끝남 3초는 묻는 중과 같은 은은한 채움
    expect(grid(padCells(ai("done", 0), [], 4000))[8]![12]).toBe(".");
    const s3 = ai("run", undefined, (x) => {
      x.cubes[0]!.slot = 2;
      x.layout = [{ window: `ai:${x.cubes[0]!.mac4}`, rect: FULL }];
    });
    expect(mid(s3)).toBe("i");
    expect(top(s3, 0)).toBe("3"); // 테두리는 고정
  });

  it("패드 AI 칸: 멈춤은 테두리 숫자 고정에 안쪽 은은한 흰색(W), 3초 뒤 모두 평소", () => {
    const s = ai("halt", 1000);
    const mid = (n: number) => grid(padCells(s, [], n))[8]![12];
    expect(top(s, 1000)).toBe("1");
    expect(mid(1000)).toBe("W");
    expect(mid(3999)).toBe("W");
    expect(mid(4000)).toBe(".");
    expect(top(s, 4000)).toBe("1");
  });

  it("패드 AI 칸 테두리: 슬롯이 달라도 숫자가 맞는다(슬롯 3 → 3)", () => {
    const s = ai("run", undefined, (x) => {
      x.cubes[0]!.slot = 2;
      x.layout = [{ window: `ai:${x.cubes[0]!.mac4}`, rect: FULL }];
    });
    expect(top(s, 0)).toBe("3");
    s.cubes[0]!.ai!.phase = "ask";
    expect(top(s, 0)).toBe("C");
  });

  it("창 모드 큐브는 AI 칸 표시가 바뀌지 않는다", () => {
    const s = ai("run", undefined, (x) => (x.cubes[0]!.mode = "window"));
    expect(top(s, 0)).toBe("1");
  });

  it("큐브 윗면: 일하는 중 과정 번호 · 묻는 중 ✓와 ✗ 번갈아 · 끝남 초록 ✓ · 멈춤 회색 ✗ · 실패 빨강 ✗ 깜빡임", () => {
    expect(led(ai("run"), 0)).toEqual({ cubeId: A, glyph: "2", color: "#3DA5FF", blink: false }); // 과정 번호는 하늘색
    expect(led(ai("ask"), 0)).toMatchObject({ glyph: CHECK_ROWS, color: "#FFDC00", blink: false });
    expect(led(ai("ask"), 900)).toMatchObject({ glyph: CROSS_ROWS, color: "#FFDC00" }); // 0.9초마다 ✓ ↔ ✗
    expect(led(ai("ask"), 1800).glyph).toEqual(CHECK_ROWS);
    expect(led(ai("done", 0), 100)).toMatchObject({ glyph: CHECK_ROWS, color: "#28D26E", blink: false });
    expect(led(ai("halt", 0), 100)).toMatchObject({ glyph: CROSS_ROWS, color: "#BEC3CD", blink: false });
    // 실패는 패드처럼 1초에 한 번 숨쉰다: 250ms마다 밝기 35 · 65 · 100 · 65%
    expect(led(ai("fail"), 100)).toMatchObject({ glyph: CROSS_ROWS, color: "#591415", blink: false });
    expect(led(ai("fail"), 600)).toMatchObject({ glyph: CROSS_ROWS, color: "#FF383C", blink: false });
    expect(led(ai("fail"), 1100).color).toBe("#591415");
  });

  it("끝남 · 멈춤은 3초 뒤 평소 번호(현재 + 1)로 돌아온다", () => {
    expect(led(ai("done", 0), 3000)).toMatchObject({ glyph: "1", color: "#FFDC00", blink: false });
    expect(led(ai("halt", 0), 3000)).toMatchObject({ glyph: "1", color: "#FFDC00", blink: false });
  });

  it('묻는 중이어도 "과정 확인" 질문이면 같은 ✓와 ✗', () => {
    const s = ai("ask", undefined, (x) => (x.cubes[0]!.ai!.ask = { q: "확인", d: "d", kind: "stage" }));
    expect(led(s, 0).glyph).toEqual(CHECK_ROWS);
  });

  it("고치는 중(effortEdit)이 상태보다 앞서고, 패드 밖 큐브는 큐브 표시가 없다", () => {
    const edit = ai("ask", undefined, (x) => (x.cubes[0]!.effortEdit = true));
    expect(Array.isArray(led(edit, 0).glyph)).toBe(true);
    expect(led(edit, 0).glyph).not.toEqual(CHECK_ROWS);
    const off = ai("run", undefined, (x) => (x.cubes[0]!.xy = null));
    expect(led(off, 0).glyph).toBe("1"); // 평소 번호
    expect(top(off, 0)).toBe("1"); // 패드 테두리는 큐브가 없어도 남는다
  });

  it("aiNextChange: 묻는 중은 다음 900 ms 경계, 실패는 250 ms 칸, 끝남 · 멈춤은 3초 뒤", () => {
    expect(aiNextChange(ai("run"), 0)).toBeNull();
    expect(aiNextChange(ai("ask"), 250)).toBe(650);
    expect(
      aiNextChange(
        ai("ask", undefined, (x) => (x.cubes[0]!.xy = null)),
        250,
      ),
    ).toBeNull();
    expect(aiNextChange(ai("done", 1000), 1500)).toBe(2500);
    expect(aiNextChange(ai("halt", 1000), 1200)).toBe(2800);
    expect(aiNextChange(ai("done", 1000), 4000)).toBeNull();
    expect(aiNextChange(ai("fail"), 100)).toBe(150);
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

  it("창 고르는 중에는 가리키는 칸의 창 그림을 쓴다(묶지 않음 칸은 없음)", () => {
    const s = snap((x) => {
      x.led.apps["VS Code"] = P; // A ↔ w1(VS Code)
      x.picker = {
        slot: 0,
        kind: "window",
        items: [
          { id: "w2", title: "b", sub: "" },
          { id: NONE, title: "묶지 않음", sub: "" },
        ],
        index: 0,
        level: 1,
        until: 0,
      };
    });
    expect(scene0For(s, s.cubes[0]!)).toEqual(appIconPic("Chrome")); // 가리키는 w2
    s.picker!.index = 1;
    expect(scene0For(s, s.cubes[0]!)).toBeNull();
    s.picker = null;
    expect(scene0For(s, s.cubes[0]!)).toEqual(P);
  });

  it("창 모드: 사용자 그림을 우선하고 기본 컬러 도안은 묶인 창에만 보낸다", () => {
    const s = snap((x) => (x.led.apps["VS Code"] = P)); // A ↔ w1(VS Code)
    expect(scene0For(s, s.cubes[0]!)).toEqual(P);
    expect(scene0For(s, s.cubes[1]!)).toEqual(appIconPic("Chrome"));
    expect(scene0For(s, s.cubes[2]!)).toBeNull(); // C 안 묶임
    const t = snap((x) => (x.windows.find((w) => w.id === "w1")!.app = "toString"));
    expect(scene0For(t, t.cubes[0]!)).toBeNull(); // 객체 속성 이름과 같은 앱이라도 그림으로 읽지 않는다
  });

  it("AI 모드: 작업이 없거나 끝난 지 3초가 지난 done · halt이면 c.settings[c.current]?.usage를 s.usages에서 찾은 프리셋의 led", () => {
    const s = aiA();
    expect(scene0For(s, s.cubes[0]!)).toEqual(P);
    for (const phase of ["done", "halt"] as const) {
      const t = aiA((x) => (x.cubes[0]!.ai = { ...run(phase), endedAt: 1000 }));
      expect(scene0For(t, t.cubes[0]!, 4000)).toEqual(P);
      expect(scene0For(t, t.cubes[0]!, 3999)).toBeNull(); // 3초 동안은 ✓ · ✗가 그림에 가려지지 않게 그림을 쓰지 않는다
    }
  });

  it("AI 모드 일하는 중: 과정 번호(하늘색)와 과정 수만큼 점 그림 — 끝남 진함 · 지금 숨쉼 · 남음 옅음", () => {
    const t = aiA((x) => {
      x.cubes[0]!.xy = [0.5, 0.5];
      x.cubes[0]!.ai = {
        ...run("run"),
        at: 1,
        stages: [{ key: "a" }, { key: "b" }, { key: "c" }, { key: "d" }] as never,
      };
    });
    const pic = scene0For(t, t.cubes[0]!)!;
    expect(pic.loop).toBe(true);
    expect(pic.palette[0]).toBe("#3DA5FF");
    expect(pic.frames).toHaveLength(4);
    const f = pic.frames.map((x) => x.px);
    // 숫자 2(과정 2)는 1~5행 · 2~4열, 점 4개는 7행 2~5열
    expect(f[0]!.slice(8, 16)).toEqual([0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => (i >= 2 && i <= 4 ? 1 : 0)));
    const dots = (k: number) => f[k]!.slice(56, 64);
    expect(dots(0)).toEqual([0, 0, 1, 1, 3, 3, 0, 0]); // 끝남 · 지금(진함) · 남음 · 남음
    expect(dots(1)).toEqual([0, 0, 1, 2, 3, 3, 0, 0]); // 지금 점이 중간 색으로
    expect(new Set(pic.frames.map((x) => x.ms))).toEqual(new Set([300]));
    // 패드 밖이면 그림 없음
    const off = aiA((x) => {
      x.cubes[0]!.xy = null;
      x.cubes[0]!.ai = run("run");
    });
    expect(scene0For(off, off.cubes[0]!)).toBeNull();
  });

  it("AI 모드 묻는 중: 그림 없이 led로 ✓ ↔ ✗를 번갈아 보인다", () => {
    const t = aiA((x) => (x.cubes[0]!.ai = run("ask")));
    expect(scene0For(t, t.cubes[0]!)).toBeNull();
  });

  it("AI 모드: fail이거나 effortEdit이거나, 배정이 없거나 프리셋이 지워졌으면 null", () => {
    const t = aiA((x) => (x.cubes[0]!.ai = run("fail")));
    expect(scene0For(t, t.cubes[0]!)).toBeNull();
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
    expect(steps()).toEqual([{ step: 3 }]); // 기본 38% = 3단계
    r.store.change((s) => {
      s.settings.prefs.cubeLed = 37; // 같은 단계 3
    });
    expect(steps()).toHaveLength(1);
    r.store.change((s) => {
      s.settings.prefs.cubeLed = 100;
    });
    expect(steps().at(-1)).toEqual({ step: 8 });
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

describe("padCells 알림 빛(#87)", () => {
  const X = "app.x";
  const T0 = 1_000_000;
  const at = (hwnd: string, rect: WinInfo["rect"] = FULL, z = 0, minimized = false) => ({
    ...win(hwnd, rect, z, minimized),
    exe: X,
  });
  const ring = (g: string[]) => [
    ...g[0]!,
    ...g.slice(1).map((l) => l[23]!),
    ...[...g[15]!].reverse().slice(1),
    ...g
      .slice(1, 15)
      .reverse()
      .map((l) => l[0]!),
  ];
  const lit = (wins: ReturnType<typeof at>[], alerts: { exe: string; until: number | null }[], now: number) =>
    grid(padCells(r.store.get(), wins, now, alerts));

  it("알림이 없으면 그림이 그대로다", () => {
    const wins = [at("w1")];
    expect(padCells(r.store.get(), wins, T0, [])).toBe(padCells(r.store.get(), wins, T0));
    // 그 앱의 창이 패드에 없으면 창 테두리가 아니라 패드 둘레를 돈다(창 테두리 1번 칸은 슬롯 색 그대로)
    const other = ring(grid(padCells(r.store.get(), wins, T0, [{ exe: "다른.앱", until: T0 + 6000 }])));
    expect(other.filter((c) => c === "m")).toHaveLength(2);
  });

  it("창 하나가 꽉 찬 상태의 알림: 둘레 76칸에 머리 m 하나와 꼬리 n o p q, 안쪽은 그대로", () => {
    const g = lit([at("w1")], [{ exe: X, until: T0 + 6000 }], T0); // 막 시작: 머리가 0번 칸
    const path = ring(g);
    expect(path).toHaveLength(76);
    expect(path.filter((c) => c === "m")).toHaveLength(1);
    expect(path[0]).toBe("m");
    expect(path.slice(-8).join("")).toMatch(/[nopq]+$/); // 머리가 앞으로 가므로 꼬리는 0번의 앞쪽 = 둘레 끝에 이어진다
    expect(path.filter((c) => "nopq".includes(c)).length).toBeGreaterThan(0);
    expect(g[1]!.slice(1, 23)).toBe(".".repeat(22)); // 안쪽 그대로
  });

  it("머리는 시간이 지나면 정수 바퀴 속도(둘레 76칸은 초당 25.33칸)로 나아간다", () => {
    const path = ring(lit([at("w1")], [{ exe: X, until: T0 + 6000 }], T0 + 1000));
    expect(path[25]).toBe("m");
  });

  it("끝난 알림은 그리지 않는다", () => {
    const wins = [at("w1")];
    expect(padCells(r.store.get(), wins, T0 + 6000, [{ exe: X, until: T0 + 6000 }])).toBe(
      padCells(r.store.get(), wins, T0),
    );
  });

  it("알림 앱의 창이 최소화이면 패드 둘레를 머리 둘이 돈다", () => {
    const g = lit([at("w1", FULL, 0, true)], [{ exe: X, until: T0 + 6000 }], T0);
    const path = ring(g);
    expect(path.filter((c) => c === "m")).toHaveLength(2);
    expect(path[0]).toBe("m");
    expect(path[38]).toBe("m");
  });

  it("안 묶인 흰 테두리 창은 머리 · 꼬리 말고 가장 어두운 단계 q로 눌러 둔다", () => {
    const path = ring(lit([at("w3")], [{ exe: X, until: T0 + 6000 }], T0));
    expect(path.filter((c) => c === "m")).toHaveLength(1);
    expect(path.filter((c) => c === "w")).toHaveLength(0);
    expect(path.filter((c) => c === "q").length).toBeGreaterThan(40);
  });

  it("배지(until 없음)는 창 모드 큐브가 맡은 창에만 돌고, 안 묶인 창에는 돌지 않는다", () => {
    const mine = ring(lit([at("w1")], [{ exe: X, until: null }], T0));
    expect(mine.filter((c) => c === "m")).toHaveLength(1);
    const free = padCells(r.store.get(), [at("w3")], T0, [{ exe: X, until: null }]);
    expect(free).toBe(padCells(r.store.get(), [at("w3")], T0));
  });

  it("고르기 화면이 열려 있으면 알림 빛을 그리지 않는다", () => {
    const s = r.store.get();
    const withPicker = { ...s, picker: { kind: "window", slot: 0, index: 0, items: [] } } as unknown as Snapshot;
    expect(padCells(withPicker, [at("w1")], T0, [{ exe: X, until: T0 + 6000 }])).toBe(
      padCells(withPicker, [at("w1")], T0),
    );
  });
});
