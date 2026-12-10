import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAMES, selectCells, startCells, type PadGame } from "../src/games";
import { trimEdge } from "../src/games/common";
import { breakout as breakoutGame } from "../src/games/breakout";
import { A, B, rig } from "./rig";

// 패드 옆 버튼 더블클릭 = 게임 모드 켜고 끄기. 고르기 화면에서 큐브를 돌려 게임을 넘기고, 옆 버튼 한 번으로 확정,
// 큐브 한 번 두드림으로 시작한다. 게임 중에는 큐브를 옮겨도 창 배치를 보내지 않는다

type R = Awaited<ReturnType<typeof rig>>;
let r: R;
const ORIGINAL = [...GAMES]; // 시험이 게임 목록을 바꾸므로 끝나면 되돌린다
const restoreGames = () => void GAMES.splice(0, GAMES.length, ...ORIGINAL);

beforeEach(async () => {
  vi.useFakeTimers();
  r = await rig();
  await vi.advanceTimersByTimeAsync(0);
});
afterEach(() => vi.useRealTimers());

const frame = () => (r.pad.sent("padFrame").at(-1) as { cells: string }).cells;
const layouts = () => r.win.sent("applyLayout").length;
const best = () => r.store.get().settings.prefs.gameBest;
const led = () => r.pad.sent("led").at(-1) as { glyph: string | string[]; blink: boolean; color: string };
const doubleClick = async () => {
  r.pad.send("padButton", {});
  await vi.advanceTimersByTimeAsync(100);
  r.pad.send("padButton", {});
  await vi.advanceTimersByTimeAsync(0);
};
// 옆 버튼 한 번: 더블클릭을 기다린 뒤 확정(고르기 → 시작 화면) 또는 고르기로 돌아가기
const press = async () => {
  r.pad.send("padButton", {});
  await vi.advanceTimersByTimeAsync(450);
};
// 큐브를 돌려 한 단계: 놓은 방향(0)에서 ±1로 갔다가 돌아온다
const turn = async (level: 1 | -1) => {
  r.pad.send("dial", { id: A, level });
  r.pad.send("dial", { id: A, level: 0 });
  await vi.advanceTimersByTimeAsync(100);
};
// 더블클릭으로 들어가 첫 게임을 확정한 시작 화면까지
const ready = async () => {
  await doubleClick();
  await press();
};

describe("패드 게임", () => {
  it("더블클릭으로 들어가면 고르기 화면이 뜬다: 패드에 게임 그림, 큐브 윗면에 게임 번호", async () => {
    await doubleClick();
    expect(frame()).toBe(trimEdge(selectCells(breakoutGame)));
    expect(led().glyph).toBe("1");
    expect(r.pad.sent("picClear").at(-1)).toEqual({ cubeId: A, scene: 255 });
  });

  it("옆 버튼 한 번으로 확정하면 시작 화면이 뜨고, 윗면에는 최고 기록이 뜬다", async () => {
    await doubleClick();
    await press();
    expect(frame().slice(48, 72)).toBe(`.${"4".repeat(22)}.`); // 벽돌 둘째 줄(양끝 한 칸은 꺼짐)
    expect(frame().slice(24, 34)).toBe(".222232222"); // 난이도 칸 묶음
    expect(led().glyph).toHaveLength(8);
  });

  it("버튼을 한 번만 누르면 게임이 시작되지 않는다", async () => {
    await press();
    expect(frame()).not.toContain("33");
  });

  it("게임 중 큐브를 옮기면 패들만 따라오고 창 배치는 보내지 않는다", async () => {
    await ready();
    const n = layouts();
    const before = frame();
    r.pad.send("cube", { id: A, xy: [150, 90] });
    await vi.advanceTimersByTimeAsync(300);
    expect(frame()).not.toBe(before);
    expect(layouts()).toBe(n);
  });

  it("고르기 화면에서 큐브를 한 번 두드리면 게임이 확정돼 시작 화면이 뜬다", async () => {
    await doubleClick();
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(100);
    expect(frame()).not.toBe(trimEdge(selectCells(breakoutGame)));
    expect(frame()).toContain("222232222"); // 난이도 칸
  });

  it("시작 화면에서 한 번 두드리면 START를 1초 보인 뒤에 시작하고, 그동안의 두드림은 무시한다", async () => {
    await ready();
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(100);
    expect(frame()).toBe(trimEdge(startCells()));
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(500);
    expect(frame()).toBe(trimEdge(startCells()));
    await vi.advanceTimersByTimeAsync(500);
    expect(frame()).not.toBe(trimEdge(startCells()));
    expect(led().color).toBe("#FFFFFF"); // 하는 중: 지금 점수
  });

  it("START가 떠 있는 동안 옆 버튼을 한 번 누르면 고르기로 돌아가고 시작하지 않는다", async () => {
    await ready();
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(100);
    await press();
    expect(frame()).toBe(trimEdge(selectCells(breakoutGame)));
    await vi.advanceTimersByTimeAsync(1500);
    expect(frame()).toBe(trimEdge(selectCells(breakoutGame)));
  });

  it("한 번 두드리면 공이 나가고, 세 번 두드리면 처음부터 다시 시작한다", async () => {
    await ready();
    const held = frame();
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(1100);
    expect(frame()).not.toBe(held);
    r.pad.send("tap3", { id: A });
    await vi.advanceTimersByTimeAsync(100);
    expect(frame().slice(48, 72)).toBe(`.${"4".repeat(22)}.`); // 벽돌 둘째 줄(양끝 한 칸은 꺼짐)
    expect(frame().slice(24, 34)).toBe(".222232222");
  });

  it("옆 버튼 한 번을 다시 누르면 고르기 화면으로 돌아간다", async () => {
    await ready();
    await press();
    expect(frame()).toBe(trimEdge(selectCells(breakoutGame)));
    expect(led().glyph).toBe("1");
  });

  it("더블클릭으로 나오면 게임 중에 옮긴 큐브가 창 배치에 한 번 반영된다", async () => {
    await ready();
    r.pad.send("cube", { id: A, xy: [150, 90] });
    await vi.advanceTimersByTimeAsync(100);
    const n = layouts();
    await doubleClick();
    expect(frame()).not.toContain("33");
    expect(r.cube(A).xy).toEqual([150, 90]);
    expect(layouts()).toBeGreaterThan(n);
  });

  it("고르기 화면에서도 더블클릭으로 나온다", async () => {
    await doubleClick();
    await doubleClick();
    expect(frame()).not.toContain("33");
  });

  it("패드 위 큐브를 모두 빼도 게임 모드는 그대로다", async () => {
    await ready();
    r.pad.send("cube", { id: A, xy: null });
    r.pad.send("cube", { id: B, xy: null });
    await vi.advanceTimersByTimeAsync(100);
    expect(frame()).toContain("33");
  });

  it("큐브가 없어도 더블클릭으로 게임 모드에 들어가고, 나중에 놓은 큐브가 게임 큐브가 된다", async () => {
    r.pad.send("cube", { id: A, xy: null });
    r.pad.send("cube", { id: B, xy: null });
    await vi.advanceTimersByTimeAsync(100);
    await doubleClick();
    expect(frame()).toBe(trimEdge(selectCells(breakoutGame)));
    r.pad.send("cube", { id: A, xy: [100, 60] });
    await vi.advanceTimersByTimeAsync(100);
    expect(led().glyph).toBe("1");
  });

  it("패드가 끊기면 게임을 멈춘다", async () => {
    await ready();
    r.pad.close();
    const n = r.pad.sent("padFrame").length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.pad.sent("padFrame")).toHaveLength(n);
  });

  it("시작 화면에서 큐브를 돌리면 난이도가 바뀌고 설정에 저장된다(오른쪽 = 어렵게). 쏜 뒤에는 바뀌지 않는다", async () => {
    await ready();
    expect(frame().slice(24, 34)).toBe(".222232222");
    await turn(1);
    expect(r.store.get().settings.prefs.gameLevel).toBe(2);
    expect(frame().slice(24, 39)).toBe(".22223222232222");
    await turn(-1);
    await turn(-1);
    expect(r.store.get().settings.prefs.gameLevel).toBe(0);
    r.pad.send("tap1", { id: A });
    await vi.advanceTimersByTimeAsync(700);
    await turn(1);
    expect(r.store.get().settings.prefs.gameLevel).toBe(0);
  });

  it("같은 단계의 되풀이(큐브가 1초마다 다시 보냄)는 한 번으로 센다", async () => {
    await ready();
    r.pad.send("dial", { id: A, level: 1 });
    r.pad.send("dial", { id: A, level: 1 });
    r.pad.send("dial", { id: A, level: 1 });
    await vi.advanceTimersByTimeAsync(100);
    expect(r.store.get().settings.prefs.gameLevel).toBe(2);
  });

  it("설정에서 난이도를 바꿔도 시작 화면이 따라간다", async () => {
    await ready();
    await r.api.setPrefs({ gameLevel: 2 });
    await vi.advanceTimersByTimeAsync(200);
    expect(frame().slice(24, 39)).toBe(".22223222232222");
  });

  it("시작 화면의 큐브 윗면에 이 난이도의 최고 기록이 뜬다", async () => {
    await r.api.setPrefs({ gameBest: { breakout: [0, 12, 0] } });
    await ready();
    const rows = led().glyph as string[];
    expect(rows).toHaveLength(8);
    expect(rows.join("")).toContain("#");
    expect(led().blink).toBe(false);
  });

  describe("최고 기록", () => {
    // 점수를 정해 둔 가짜 게임(시작은 했고 아직 안 끝남)
    let score = 0;
    const scored: PadGame = {
      id: "scored",
      title: ["S"],
      preview: ".".repeat(24 * 16),
      start: (level) => ({
        level,
        tap() {},
        step() {},
        cells: () => ".".repeat(24 * 16),
        face: (_best, newBest) => ({ glyph: "1", color: "#FFFFFF", blink: newBest }),
        score: () => score,
        over: () => false,
        fresh: () => false,
      }),
    };
    beforeEach(() => GAMES.splice(0, GAMES.length, scored));
    afterEach(restoreGames);

    it("나갈 때 점수가 이 난이도의 최고 기록보다 높으면 저장하고, 낮으면 그대로 둔다. 다른 난이도 칸은 건드리지 않는다", async () => {
      await r.api.setPrefs({ gameBest: { scored: [3, 5, 8] } });
      score = 9;
      await ready();
      await doubleClick();
      expect(best().scored).toEqual([3, 9, 8]);
      score = 4;
      await ready();
      await doubleClick();
      expect(best().scored).toEqual([3, 9, 8]); // 낮은 점수는 기록을 줄이지 않는다
    });

    it("고르기로 돌아갈 때도 그 판의 점수를 저장한다", async () => {
      score = 7;
      await ready();
      await press();
      expect(best().scored).toEqual([0, 7, 0]);
    });

    it("점수가 0이면 아무것도 저장하지 않고, 기록을 처음 세우면 그 게임 칸이 만들어진다", async () => {
      score = 0;
      await ready();
      await doubleClick();
      expect(best()).toEqual({});
      score = 2;
      await ready();
      await doubleClick();
      expect(best().scored).toEqual([0, 2, 0]);
    });

    it("패드 연결이 끊겨도 그때까지의 점수를 저장한다", async () => {
      score = 6;
      await ready();
      r.pad.close();
      expect(best().scored).toEqual([0, 6, 0]);
    });
  });

  describe("게임이 둘 이상이면 고르기 화면에서 큐브를 돌려 넘긴다", () => {
    const second: PadGame = {
      id: "second",
      title: ["TWO"],
      preview: "5".repeat(24 * 16),
      start: (level) => ({
        level,
        tap() {},
        step() {},
        cells: () => "6".repeat(24 * 16),
        face: () => ({ glyph: "9", color: "#FFFFFF", blink: false }),
        score: () => 0,
        over: () => false,
        fresh: () => true,
      }),
    };
    beforeEach(() => GAMES.splice(0, GAMES.length, breakoutGame, second));
    afterEach(restoreGames);

    it("돌리면 게임 그림과 번호가 넘어가고, 순서의 끝에서는 멈추며, 확정하면 그 게임의 시작 화면이 뜬다", async () => {
      await doubleClick();
      expect([frame(), led().glyph]).toEqual([trimEdge(selectCells(breakoutGame)), "1"]);
      await turn(-1); // 첫 게임에서 거꾸로: 멈춘다
      expect([frame(), led().glyph]).toEqual([trimEdge(selectCells(breakoutGame)), "1"]);
      await turn(1);
      expect([frame(), led().glyph]).toEqual([trimEdge(selectCells(second)), "2"]);
      await turn(1); // 마지막 게임에서 앞으로: 처음으로 돌아가지 않고 멈춘다
      expect([frame(), led().glyph]).toEqual([trimEdge(selectCells(second)), "2"]);
      await turn(-1);
      expect(led().glyph).toBe("1");
      await turn(1);
      await press();
      expect(frame()).toBe(trimEdge("6".repeat(24 * 16)));
      expect(led().glyph).toBe("9");
    });

    it("넘어갈 수 있는 쪽 화살표만 하늘색으로 진하고, 못 가는 쪽은 어두운 보라색이다", () => {
      const row = (cells: string, r: number) => cells.slice(r * 24, (r + 1) * 24);
      const arrows = (cells: string) => [6, 7, 8].map((r) => [row(cells, r).slice(1, 3), row(cells, r).slice(-3, -1)]);
      expect(arrows(selectCells(breakoutGame))).toEqual([
        [".1", "2."],
        ["11", "22"],
        [".1", "2."],
      ]); // 첫 게임: ◀ 못 감(보라), ▶ 감(하늘)
      expect(arrows(selectCells(second))).toEqual([
        ["52", "15"],
        ["22", "11"],
        ["52", "15"],
      ]); // 마지막 게임: ◀ 감(하늘), ▶ 못 감(보라). 5는 이 가짜 게임의 배경색
    });

    it("더블클릭은 게임을 넘기지 않고 나가기만 한다. 다시 들어오면 마지막에 고른 게임에서 시작한다", async () => {
      await doubleClick();
      await turn(1);
      await doubleClick();
      expect(frame()).not.toContain("5555");
      await doubleClick();
      expect(led().glyph).toBe("2");
    });
  });

  describe("2번째 게임은 피하기", () => {
    // 난수를 고정한다: 매 틱 1열에 불빛이 나와서 큐브(4열 근처)에는 닿지 않는다
    beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.05));
    afterEach(() => vi.restoreAllMocks());

    it("큐브를 한 번 돌리면 피하기 타이틀과 번호 2, 확정하면 피하기 시작 화면, 두드리면 시작한다", async () => {
      await doubleClick();
      await turn(1);
      const [dodgeGame] = GAMES.filter((g) => g.id === "dodge");
      expect([frame(), led().glyph]).toEqual([trimEdge(selectCells(dodgeGame!)), "2"]);
      expect(frame()).toContain("w"); // 타이틀 글자
      await press();
      expect(frame().slice(24, 34)).toBe(".2222.2222");
      r.pad.send("tap1", { id: A });
      await vi.advanceTimersByTimeAsync(1500);
      expect(frame()).toContain("4"); // 떨어지는 불빛
    });

    it("나갈 때 버틴 초가 이 난이도의 피하기 칸에 저장되고, 벽돌깨기 기록은 건드리지 않는다", async () => {
      await doubleClick();
      await turn(1);
      await press();
      r.pad.send("tap1", { id: A });
      await vi.advanceTimersByTimeAsync(6000);
      await doubleClick();
      expect(best().dodge).toEqual([0, 5, 0]);
      expect(best().breakout).toBeUndefined();
    });
  });
});
