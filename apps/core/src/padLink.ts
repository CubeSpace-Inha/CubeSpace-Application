import type { Conn } from "@cubespace/protocol/pipe";
import {
  GAME_LEVELS,
  LETTER_ROWS,
  gameBestOf,
  gameLevelOf,
  withGameBest,
  type Xy,
  cubeBrightStep,
  PAD_CHECK,
  PAD_H,
  PAD_W,
  cellOf,
  zoneRect,
  zoneAt,
  dialAi,
  isAiCell,
  tapAi,
  canChooseProgression,
  setAiProgression,
  type Cube,
  type DialLevel,
  type DiagTest,
  type CubeRunState,
  type PadCube,
  type PadToCore,
  type Snapshot,
  type WinInfo,
  type WindowCommand,
  type WindowId,
} from "@cubespace/protocol";
import { battLevel } from "./api";
import { bindWindow, clearPick, release, switchMode } from "./bind";
import { leftOut } from "./notice";
import { aiNextChange, cellRect, cubeLed, padCells, type AlertView } from "./display";
import { GAMES, selectCells, startCells, type Run } from "./games";
import { createPicSync } from "./picSync";
import { DIAL_QUIET_MS, dial, windowItems, type RectOf } from "./picker";

const RETURN_MS = 15_000; // 패드가 다시 붙은 뒤 끊기기 전 큐브가 다시 식별되기를 기다리는 시간(6개 약 4 s + 무선 다시 붙기)
const RETURN_MOVE_MM = 30; // 끊기기 전 자리에서 이보다 멀리 돌아오면 끊긴 동안 옮겨진 것
const DOUBLE_MS = 400; // 패드 옆 버튼을 이 안에 두 번 누르면 더블클릭(게임 모드 켜고 끄기)
const START_MS = 1000; // 시작 화면에서 큐브를 두드린 뒤 "START"를 보이고 판이 시작하기까지
const GAME_TICK_MS = 100; // 게임 한 판 그리기 간격(물리는 이 안에서 두 번 돈다)
const PICK_MOVE_MM = 5; // 묶은(1/9에 둔) 자리에서 이보다 멀리 움직이면 첫 이동(다시 밈)
const PICK_STAY_MM = 3; // 9칸을 고르는 중 마지막 자리에서 이 안이면 머문 것
const PICK_CONFIRM_MS = 2000; // 멈춤(rest)을 패드에 보낸 뒤 이 시간이 지나면 칸을 확정(패드는 rest부터 2000 ms 밝아진다, 펌웨어 FX_GRID_REST_MS)
const PICK_REST_MS = 100; // 자리를 잡은 뒤 이만큼 더 가만히 있으면 패드에 멈춤(rest) 진행을 보인다
const LATE_MS = 60_000; // 무선은 붙었는데 패드에 다시 놓이지 않은 큐브를 기다리는 끝(끊긴 동안 치운 큐브)
import { inLayout, pushLines, relayout, type Store } from "./store";
import type { DiagStore } from "./diag";

// 그 큐브의 칸이 지금 배치에 있는가(창 모드는 맡은 창, AI 모드는 ai:<mac4>)
const shownIn = (s: Snapshot, c: Cube) => {
  const key = cellOf(c);
  return s.layout.some((l) => l.window === key);
};

// 창은 그대로 두고 자리만 비우는 길(무선이 끊긴 채 빛이 사라짐 · 재인식 대기가 끝남)에서도 AI 칸은 배치에서 뺀다.
// AI 칸에는 옮기지 않을 창이 없다. 창 명령은 보내지 않는다
function clearXy(s: Snapshot, c: Cube) {
  if (c.mode === "ai" && shownIn(s, c)) relayout(s);
  c.xy = null;
}

// 패드 프로그램 연결. 패드가 알려 준 큐브를 등록된 큐브(mac4)에 반영한다.
// 패드에서 빼면(xy: null) 기다리지 않고 묶인 창을 rules.lift대로 내린다. 살짝 뜨면(lifted) 자리와 배치는 그대로 두고 상태만 바꾼다.
// 안 묶인 창 모드 큐브를 놓으면 밑의 보이는 안 묶인 창에 묶고, 저전압이면 창은 둔 채 묶임만 푼다.
// 윗면 led와 패드 창 그림은 상태가 바뀔 때 바뀐 것만 보낸다(display.ts). 미정: 끊김 보류 같은 나머지 상태 기계는 아직 없다.
export function createPadLink(
  store: Store,
  side: {
    command(hwnd: string, cmd: WindowCommand): void;
    geometry(): Map<WindowId, { rect: WinInfo["rect"]; z: number; minimized: boolean; exe?: string }>; // 창 자리 · 앞뒤(winLink)
    alerts?(now: number): AlertView[]; // 알림 빛을 돌릴 앱(winLink). 없으면 알림 빛 없음
    diag?: DiagStore; // 설정 > 테스트의 측정값
  },
) {
  // 설정 > 테스트: LED 테스트 그림과 센서 값 보내기. 저장하지 않는다
  let test: DiagTest = { led: "off", sensors: false };
  let cycle: ReturnType<typeof setInterval> | undefined;
  // 위치 사건만 먼저 온 큐브는 기존 창 배치를 복원할 수 있다. 장치 목록과 식별은 sync가 연결을 확인한 뒤 허용한다.
  type SeenCube = PadCube & { positionOnly?: true };
  const known = new Map<string, SeenCube>();
  const online = (p: PadCube | undefined) => p?.link === "up" && !p.lowVolt && !p.asleep;
  const confirmed = (p: SeenCube | undefined) => online(p) && !p?.positionOnly;
  const discovered = (registered: Cube[]) =>
    [...known.values()].filter((p) => confirmed(p) && !registered.some((c) => c.mac4 === p.id)).map((p) => p.id);
  // 살짝 뜬 큐브(mac4)의 앞 상태. 다시 닿거나 사라지거나 패드가 끊기면 돌려준다
  const held = new Map<string, CubeRunState>();
  let padConn: Conn | null = null;
  // 패드 게임. 켜 있는 동안 큐브 자리는 게임에만 쓰고 창 배치는 건드리지 않는다(끝낼 때 한 번 맞춘다)
  // 흐름: 더블클릭으로 들어가(큐브가 없어도 된다) 고르기 화면(run = null) → 큐브를 돌려 게임을 넘기고 → 큐브를 한 번 두드려 확정
  // (run이 생김, 시작 화면) → 한 번 더 두드리면 "START"를 1초 보인 뒤 시작. 옆 버튼 한 번은 확정(고르기) · 고르기로 돌아가기(시작 화면 이후),
  // 더블클릭은 어느 화면에서든 게임 모드를 끝낸다.
  // index = GAMES 번호, recorded = 이 판의 점수를 최고 기록에 견줬다, dial = 마지막 돌리기 단계
  let game: {
    index: number;
    run: Run | null;
    cubeId: string | null;
    timer: ReturnType<typeof setInterval>;
    recorded: boolean;
    newBest: boolean;
    dial: number;
    starting: ReturnType<typeof setTimeout> | null; // 시작 화면에서 두드린 뒤 "START"를 보이는 1초
  } | null = null;
  let lastGame = 0; // 마지막으로 고른 게임: 다시 들어오면 그 게임에서 시작한다
  let pressTimer: ReturnType<typeof setTimeout> | undefined; // 첫 번째 버튼 누름 뒤 더블클릭을 기다린다
  // 큐브마다 마지막 다이얼 단계. 큐브는 0이 아닌 동안 1 s마다 같은 단계를 다시 보내므로, 닫힌 목록을 되풀이가 다시 열지 않게 한다
  const levels = new Map<string, DialLevel>();
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let aiTimer: ReturnType<typeof setTimeout> | undefined; // AI 상태 표시가 시간이 지나 바뀌는 때(✓/✗ 번갈아, 끝남 · 멈춤 3초)에 다시 그린다
  let waitBack: ReturnType<typeof setTimeout> | undefined;
  let expired = false; // 다시 붙은 뒤 15 s가 지났다
  let waitLate: ReturnType<typeof setTimeout> | undefined;

  // 패드가 붙은 뒤 15 s 안에 돌아오지 않고 무선도 끊긴 큐브는 패드 밖으로 친다. 사용자가 뺐는지 모르니 창은 내리지도
  // 옮기지도 않고(배치는 다음 계기에 다시 한다, 저전압과 같음), 늦게 돌아와도 놓은 것으로 보지 않게 재인식 대기로 둔다.
  // 무선이 붙어 있는 큐브는 아직 식별 중일 수 있어 계속 기다린다(N2)
  function giveUp() {
    waitBack = undefined;
    expired = true;
    store.change((s) => {
      for (const c of s.cubes) if (c.state === "recog" && c.link === "down") clearXy(s, c);
    });
  }

  // 60 s가 지나도 다시 놓이지 않은 큐브는 끊긴 동안 치운 것으로 보고 자리를 비우고 남은 창을 다시 나눈다(창은 내리지 않는다).
  // 재인식 대기는 남겨 늦게 돌아와도 놓은 것으로 보지 않는다(X1)
  function giveUpLate() {
    waitLate = undefined;
    store.change((s) => {
      let shown = false;
      for (const c of s.cubes)
        if (c.state === "recog" && c.xy) {
          shown ||= inLayout(s, c);
          c.xy = null;
        }
      if (shown) relayout(s);
    });
  }
  // 마지막으로 보낸 윗면 · 패드 그림. 바뀐 것만 보내려고 쥔다(새로 붙으면 비운다)
  const sentLed = new Map<string, string>();
  let sentFrame = "";
  let glowTimer: ReturnType<typeof setTimeout> | undefined;
  const GLOW_FRAME_MS = 50;
  let sentBright: number | null = null; // 마지막으로 보낸 패드 LED 밝기(설정 prefs.padLed)
  let sentCubeBright: number | null = null; // 마지막으로 보낸 큐브 윗면 밝기 단계(설정 prefs.cubeLed)
  const sentError = new Map<string, boolean>(); // 마지막으로 보낸 큰 에러 표시. 없으면 꺼진 것으로 본다
  const pics = createPicSync(store);

  // 윗면과 패드 그림을 계산해 바뀐 것만 보낸다. 창 자리는 이벤트가 없어 winLink가 읽을 때마다도 부른다
  function redraw() {
    settleWait();
    if (!padConn) return;
    pics.reconcile(); // 실패 표시를 지우면 store가 바뀌어 redraw가 한 번 더 돈다(같은 것은 다시 보내지 않는다)
    const s = store.get();
    const at = Date.now();
    clearTimeout(aiTimer);
    const wait = aiNextChange(s, at);
    aiTimer = wait === null ? undefined : setTimeout(redraw, wait);
    gamePaddle(); // 게임 큐브를 지금 패드 위 큐브로 맞춘다(고르기 화면에서도 윗면에 게임 번호를 띄우려고)
    for (const c of s.cubes) {
      const on = c.ai?.phase === "fail";
      if ((sentError.get(c.mac4) ?? false) !== on) {
        sentError.set(c.mac4, on);
        padConn.send("error", { cubeId: c.mac4, on });
      }
      const led =
        game && c.mac4 === game.cubeId
          ? { cubeId: c.mac4, ...(game.run ? game.run.face(bestNow(), game.newBest) : selectFace(game.index)) }
          : test.led === "cubes"
            ? { cubeId: c.mac4, glyph: FULL, color: "#FFFFFF", blink: false }
            : cubeLed(s, c, at);
      const key = JSON.stringify(led);
      if (sentLed.get(c.mac4) === key) continue;
      sentLed.set(c.mac4, key);
      padConn.send("led", led);
    }
    const geo = side.geometry();
    // 알림 빛이 도는 동안은 50 ms마다 다시 그린다(한 판 전송 약 33 ms, 패드는 50 ms마다 그린다)
    const alerts = side.alerts?.(at) ?? [];
    clearTimeout(glowTimer);
    glowTimer = alerts.length && !game ? setTimeout(redraw, GLOW_FRAME_MS) : undefined;
    const cells = game
      ? game.starting
        ? startCells()
        : game.run
          ? game.run.cells(gamePaddle()?.xy ?? null)
          : selectCells(GAMES[game.index]!)
      : (testCells(test.led, Date.now()) ??
        padCells(
          s,
          [...geo].map(([hwnd, g]) => ({ hwnd, ...g })),
          at,
          alerts,
        ));
    if (cells !== sentFrame) {
      sentFrame = cells;
      padConn.send("padFrame", { cells });
      if (test.led === "off") side.diag?.frameSent();
      // 현재 상태 알림이 끝난 뒤 최신 그림만 공개한다. 창 위치만 바뀐 경우에도 화면이 갱신된다.
      if (!game)
        queueMicrotask(() => {
          const latest = store.get();
          if (sentFrame === cells && latest.pad.session === "up" && latest.pad.cells !== cells)
            store.set({ ...latest, pad: { ...latest.pad, cells } });
        });
    }
    const pct = s.settings.prefs.padLed;
    if (pct !== sentBright) {
      sentBright = pct;
      padConn.send("padBright", { pct });
    }
    const step = cubeBrightStep(s.settings.prefs.cubeLed);
    if (step !== sentCubeBright) {
      sentCubeBright = step;
      padConn.send("cubeBright", { step });
    }
    // 그림은 led 뒤에: 장면 0을 지우면 pad-usb가 마지막 led 줄로 돌아간다. sent가 store를 바꾸므로 맨 끝에 둔다
    if (game) return; // 게임 중에는 큐브 윗면 그림을 보내지 않는다
    const msgs = pics.plan(s);
    for (const m of msgs) padConn.send(m.type, m.payload);
    pics.sent(msgs);
  }

  // 고르기 화면의 큐브 윗면: 게임 번호(1부터)
  const selectFace = (index: number) => ({ glyph: String(Math.min(index + 1, 9)), color: "#FFFFFF", blink: false });

  // 게임을 하는 큐브: 패드 위에 놓인(뜨지 않은) 큐브 중 쓰던 것, 없으면 처음 것
  function gamePaddle(): { id: string; xy: Xy } | null {
    if (!game) return null;
    const here = [...known.values()].filter((p) => online(p) && p.xy && !p.lifted);
    const cur = here.find((p) => p.id === game!.cubeId) ?? here[0];
    if (!cur) return null;
    if (game.cubeId !== cur.id) {
      game.cubeId = cur.id;
      padConn?.send("picClear", { cubeId: cur.id, scene: 255 }); // 나중에 놓인 큐브의 앞 그림을 지운다
    }
    return { id: cur.id, xy: cur.xy! };
  }

  const levelNow = () => gameLevelOf(store.get().settings.prefs.gameLevel);
  // 지금 게임 · 난이도의 최고 기록(이 PC에 저장한 값)
  const bestNow = () =>
    game?.run ? gameBestOf(store.get().settings.prefs.gameBest, GAMES[game.index]!.id, game.run.level) : 0;

  // 이 판의 점수를 최고 기록에 견주고 넘으면 저장한다(판마다 한 번). 시작도 안 한 판이나 0점은 남기지 않는다
  function finish() {
    if (!game?.run || game.recorded || game.run.fresh() || game.run.score() <= 0) return;
    const id = GAMES[game.index]!.id;
    const level = game.run.level;
    const score = game.run.score();
    game.recorded = true;
    game.newBest = score > bestNow();
    if (game.newBest)
      store.change((s) => {
        s.settings.prefs.gameBest = withGameBest(s.settings.prefs.gameBest, id, level, score);
      });
  }

  // 시작 화면에서 한 번 두드림: "START"를 1초 보인 뒤 판을 시작(첫 두드림과 같은 효과)한다
  function countdown() {
    if (!game?.run || !game.run.fresh() || game.starting) return;
    game.starting = setTimeout(() => {
      if (!game) return;
      game.starting = null;
      if (game.run?.fresh()) game.run.tap(1);
      redraw();
    }, START_MS);
    redraw();
  }

  const cancelStart = () => {
    if (game?.starting) clearTimeout(game.starting);
    if (game) game.starting = null;
  };

  function startRun(index: number) {
    if (!game) return;
    game.index = index;
    game.run = GAMES[index]!.start(levelNow());
    game.recorded = false;
    game.newBest = false;
  }

  function startGame() {
    if (game || !padConn || store.get().pad.session !== "up") return;
    const first = [...known.values()].find((p) => online(p) && p.xy && !p.lifted);
    game = {
      index: lastGame,
      run: null,
      cubeId: first?.id ?? null, // 큐브 없이도 들어간다. 나중에 놓인 큐브를 gamePaddle이 잡는다
      timer: setInterval(tickGame, GAME_TICK_MS),
      recorded: false,
      newBest: false,
      dial: 0,
      starting: null,
    };
    store.change((s) => {
      s.picker = null;
    });
    if (first) padConn.send("picClear", { cubeId: first.id, scene: 255 });
    pics.reset();
    redraw();
  }

  // 옆 버튼 한 번: 고르기 화면에서는 지금 게임을 확정해 시작 화면으로, 시작 화면 · 하는 중에는 고르기 화면으로 돌아간다
  function pressInGame() {
    if (!game) return;
    cancelStart();
    if (!game.run) startRun(game.index);
    else {
      finish();
      game.run = null;
      game.recorded = false;
      game.newBest = false;
    }
    redraw();
  }

  // 게임을 끝내고 창 모드 화면으로 돌아간다. 게임 중에 옮기거나 뺀 큐브는 이때 한 번 반영한다
  function endGame() {
    if (!game) return;
    finish();
    cancelStart();
    lastGame = game.index;
    clearInterval(game.timer);
    game = null;
    sentFrame = "";
    sentLed.clear();
    pics.reset();
    if (!padConn) return;
    reflect(
      store
        .get()
        .cubes.filter((c) => c.xy && !known.get(c.mac4)?.xy)
        .map((c) => c.mac4),
    );
    redraw();
  }

  function tickGame() {
    if (!game?.run) return; // 고르기 화면에는 움직이는 것이 없다
    // 준비 화면에서는 설정에서 바뀐 난이도를 따라간다
    if (game.run.fresh() && !game.starting && game.run.level !== levelNow()) startRun(game.index);
    game.run.step(gamePaddle()?.xy ?? null);
    if (game.run.over()) finish();
    else if (game.run.fresh()) game.recorded = game.newBest = false; // 끝난 판 뒤 새 판
    redraw();
  }

  const nextMonitor = () =>
    store.change((s) => {
      if (s.monitor.count) s.monitor.no = (s.monitor.no % s.monitor.count) + 1;
    });

  // 넘기는 중(0이 아님)에 그 큐브의 다이얼 소식이 2.5 s 없으면 0이 빠진 것으로 보고 확정 없이 닫는다(되풀이는 1 s마다)
  function watchDial() {
    clearTimeout(quiet);
    quiet = undefined;
    const p = store.get().picker;
    if (!p || p.level === 0) return;
    quiet = setTimeout(() => {
      quiet = undefined;
      store.change((s) => {
        if (s.picker?.slot === p.slot && s.picker.level !== 0) s.picker = null;
      });
    }, DIAL_QUIET_MS);
  }

  // 살짝 뜬 동안 고르기로 창을 묶었으면 run으로(bindWindow 규칙), 풀었으면 unbind가 둔 idle을 그대로 둔다
  function restore(c: Cube) {
    const back = held.get(c.mac4);
    if (back === undefined) return;
    held.delete(c.mac4);
    levels.delete(c.mac4); // 다시 놓은 방향이 다이얼 0이다
    if (c.state === "lifted") c.state = back === "idle" && c.window ? "run" : back;
  }

  // 9칸 고르기. 9칸은 패드 전체에 하나라 주인은 한 큐브다(grid). anchor = 마지막으로 자리를 잡은 곳(여기서 3 mm 안에 머문 지 1000 ms면 확정)
  let grid: {
    mac4: string;
    slot: number; // 패드 줄 칸 번호(큐브 slot + 1)
    window: WindowId;
    zone: number;
    rest: boolean;
    anchor: Xy;
    confirm?: ReturnType<typeof setTimeout>;
    restTimer: ReturnType<typeof setTimeout>;
  } | null = null;
  let sentGrid: string | null = null; // 마지막으로 보낸 grid 줄. 바뀔 때만 보낸다

  function sendGrid(slot: number, zone: number | null, rest: boolean) {
    if (!padConn) return;
    const key = zone === null ? null : `${slot}:${zone}:${rest}`;
    if (key === sentGrid) return;
    sentGrid = key;
    padConn.send("padGrid", zone === null ? { slot, zone } : { slot, zone, rest });
  }

  // 9칸과 그 타이머를 치운다(떠 있었으면 끄는 줄을 보낸다)
  function dropGrid() {
    if (!grid) return;
    clearTimeout(grid.confirm);
    clearTimeout(grid.restTimer);
    const { slot } = grid;
    grid = null;
    sendGrid(slot, null, false);
  }

  // 패드가 다시 붙거나 hello를 보내면 패드는 9칸을 잊었다: 떠 있는 것을 다시 보낸다
  function resendGrid() {
    sentGrid = null;
    if (grid) sendGrid(grid.slot, grid.zone, grid.rest);
  }

  // 지금 자리를 기준으로 삼고 9칸 확정 시계를 처음부터 다시 잡는다
  function anchorGrid(c: Cube, xy: Xy) {
    if (grid) {
      clearTimeout(grid.confirm);
      clearTimeout(grid.restTimer);
    }
    const g = {
      mac4: c.mac4,
      slot: c.slot + 1,
      window: c.window!,
      zone: c.pickZone!,
      rest: false,
      anchor: [...xy] as Xy,
      confirm: undefined as ReturnType<typeof setTimeout> | undefined,
      restTimer: setTimeout(() => {
        if (grid !== g) return;
        g.rest = true;
        sendGrid(g.slot, g.zone, true);
        g.confirm = setTimeout(() => confirmPick(g), PICK_CONFIRM_MS);
      }, PICK_REST_MS),
    };
    grid = g;
    sendGrid(g.slot, g.zone, false);
  }

  // 고르던 큐브를 기다림으로 돌린다(창은 그대로). 9칸이 그 큐브 것이면 끈다
  function toWait(c: Cube) {
    if (grid?.mac4 === c.mac4) dropGrid();
    c.pick = "wait";
    delete c.pickZone;
  }

  function bloom(slot: number, rect: [number, number, number, number] | null) {
    if (padConn && rect) padConn.send("padBloom", { slot, rect });
  }

  // 머문 채 1000 ms: 창을 그 칸의 1/9로 옮긴다(배치에 고정 사각형으로 든다)
  function confirmPick(g: NonNullable<typeof grid>) {
    if (grid !== g) return;
    const c = store.get().cubes.find((x) => x.mac4 === g.mac4);
    if (!c || c.mode !== "window" || c.window !== g.window || c.pick !== "choosing" || !c.xy) {
      dropGrid();
      return;
    }
    dropGrid();
    store.change((s) => {
      const x = s.cubes.find((y) => y.mac4 === g.mac4)!;
      x.pick = "placed";
      x.pickFrom = [...x.xy!];
      relayout(s);
    });
    bloom(g.slot, cellRect(zoneRect(g.zone)));
  }

  // wait가 된 큐브의 창을 맞춘다. 창은 옮기지 않지만 최소화돼 있으면 min 명령으로 제자리에서 되살린다(min은 토글이라
  // 창 어댑터가 최소화로 읽는 창에만 한 번 보낸다). 묶을 때는 배정 효과(bloom)를 보내지 않는다.
  // 창 자리 읽기가 갱신될 때마다(redraw) 다시 본다. 겹쳐 뒤에 있는 창은 올리지 않는다(올리기만 하는 명령이 없다)
  const wake = new Map<string, { window: WindowId; sent: boolean }>();
  function settleWait() {
    if (!wake.size) return;
    const s = store.get();
    for (const [mac4, w] of wake) {
      const c = s.cubes.find((x) => x.mac4 === mac4);
      const g = side.geometry().get(w.window);
      if (!c || c.mode !== "window" || c.pick !== "wait" || c.window !== w.window || !g) {
        wake.delete(mac4);
        continue;
      }
      if (g.minimized) {
        if (!w.sent) {
          w.sent = true;
          side.command(w.window, "min");
        }
        wake.delete(mac4);
        continue;
      }
      wake.delete(mac4);
    }
  }

  // 3 × 3 고르기 상태를 큐브 움직임에 맞춘다(스냅샷 초안 안). 창 모드이고 pick이 있는 큐브만 부른다.
  // wasOff = 방금 패드에 놓임(빼었다 돌아옴), wasLifted = 방금 들었다 내려놓음
  function pickStep(s: Snapshot, c: Cube, wasOff: boolean, wasLifted: boolean) {
    const xy = c.xy;
    if (!xy) {
      // 뺌: 고르던 것은 기다림으로. 다시 놓은 첫 자리가 새 기준이 된다
      if (c.pick === "choosing") toWait(c);
      if (c.pick === "wait") delete c.pickFrom;
      // 1/9에 둔 큐브를 빼면 그 자리를 배치에서 비운다(pick은 남겨, 다시 놓으면 지워진다)
      if (c.pick === "placed") relayout(s);
      return;
    }
    const again = wasOff || wasLifted;
    if (c.pick === "placed") {
      // 다시 밀거나 들었다/뺐다 다시 놓으면 1/9를 벗고 지금의 나누기로 돌아간다
      if (again || Math.hypot(xy[0] - (c.pickFrom ?? xy)[0], xy[1] - (c.pickFrom ?? xy)[1]) > PICK_MOVE_MM) {
        clearPick(c);
        relayout(s);
      }
      return;
    }
    if (c.pick === "wait") {
      if (again || !c.pickFrom) {
        c.pickFrom = [...xy];
        // 빼서 내려간 창을 다시 놓으면 제자리에서 되살린다
        if (wasOff && c.window && !wake.has(c.mac4)) wake.set(c.mac4, { window: c.window, sent: false });
      } else if (Math.hypot(xy[0] - c.pickFrom[0], xy[1] - c.pickFrom[1]) > PICK_MOVE_MM) {
        // 처음 움직임: 9칸 주인은 한 큐브라 앞 주인은 기다림으로 돌린다
        const prev = grid && grid.mac4 !== c.mac4 ? s.cubes.find((x) => x.mac4 === grid!.mac4) : undefined;
        if (prev) {
          toWait(prev);
          prev.pickFrom = prev.xy ? [...prev.xy] : undefined;
        }
        c.pick = "choosing";
        c.pickZone = zoneAt(xy);
        anchorGrid(c, xy);
      }
      return;
    }
    // choosing
    if (again || !grid || grid.mac4 !== c.mac4) {
      toWait(c);
      c.pickFrom = [...xy];
      return;
    }
    const zone = zoneAt(xy);
    if (zone !== c.pickZone || Math.hypot(xy[0] - grid.anchor[0], xy[1] - grid.anchor[1]) > PICK_STAY_MM) {
      c.pickZone = zone;
      anchorGrid(c, xy);
    }
  }

  // 상태가 pick과 어긋나면 정리한다: 창이 사라졌거나 바뀌었거나 AI 모드거나 큐브가 없으면 pick과 9칸을 지운다.
  // (창 닫힘 · 창 어댑터 재연결 · 등록 해제는 cube.window를 직접 비운다)
  function reconcilePick(s: Snapshot) {
    if (grid) {
      const c = s.cubes.find((x) => x.mac4 === grid!.mac4);
      if (!c || c.mode !== "window" || c.window !== grid.window || c.pick !== "choosing") dropGrid();
    }
    if (s.cubes.some((c) => c.pick && (c.mode !== "window" || !c.window)))
      store.change((x) => {
        for (const c of x.cubes)
          if (c.pick && (c.mode !== "window" || !c.window)) {
            if (c.pick === "placed") relayout(x); // 낡은 1/9 항목을 배치에서 뺀다
            clearPick(c);
          }
      });
  }

  // 놓은 자리(배치와 같은 PAD_W · PAD_H 비율로 화면에 옮김) 밑에서 가장 앞의 보이는 안 묶인 창. 고르기 후보 규칙을 따른다
  function windowUnder(s: Snapshot, c: Cube): WindowId | undefined {
    const x = c.xy![0] / PAD_W;
    const y = c.xy![1] / PAD_H;
    const inside = ([x0, y0, x1, y1]: [number, number, number, number]) => x0 <= x && x <= x1 && y0 <= y && y <= y1;
    // AI 칸은 패드가 맨 앞에 그린다(display.ts). 그 안에 놓으면 칸에 가려 보이지 않는 창을 묶지 않는다
    if (s.layout.some((p) => isAiCell(p.window) && inside(p.rect))) return undefined;
    const geo = side.geometry();
    const ok = new Set(windowItems(s, c).map((i) => i.id));
    let best: { id: WindowId; z: number } | undefined;
    for (const w of s.windows) {
      const g = geo.get(w.id);
      // 최소화는 250 ms마다 읽은 값으로 본다(스냅샷 status는 붙을 때 값이라 사용자가 다시 띄워도 그대로다)
      if (!g || g.minimized || !ok.has(w.id) || w.owner !== null) continue;
      if (inside(g.rect) && (!best || g.z < best.z)) best = { id: w.id, z: g.z };
    }
    return best?.id;
  }

  // 등록된 큐브에 패드 상태를 옮긴다. 패드가 모르는 큐브는 끊김. gone = 이번에 자리가 값 → null로 바뀐 큐브,
  // placed = 이번 cube 사건의 큐브(놓인 순간이면 밑의 창에 묶는다)
  function reflect(gone: string[] = [], placed?: string) {
    const lift = store.get().settings.rules.lift;
    const lower: string[] = [];
    store.change((s) => {
      s.discovered = discovered(s.cubes);
      const shifted: { c: Cube; was: boolean }[] = []; // 선을 밀지 않은 채 움직인 큐브(창 상태가 정해진 뒤 배치를 건드리는지 본다)
      for (const c of s.cubes) {
        const p = known.get(c.mac4);
        const linkWas = c.link;
        // 저전압 · 잠듦은 BLE가 아직 붙어 있다고 패드가 적어도 끊김으로 본다
        c.link = online(p) ? "up" : "down";
        // 다시 붙은 큐브의 다이얼은 새로 센다: 끊기기 전 단계를 기억하면 첫 돌리기를 되풀이로 보고 버린다(N4)
        if (c.link !== linkWas) levels.delete(c.mac4);
        // 패드가 모르는 동안(무선 끊김)은 배터리 · 도크 · 충전의 마지막 값을 둔다
        if (p) {
          // 모르는 값(null)은 지우지 않는다: pad-usb를 다시 켜면 큐브의 다음 B 줄(최대 60 s)까지 모두 null이다(#32)
          if (p.battPct !== null) {
            c.battPct = p.battPct;
            c.battLevel = battLevel(p.battPct);
          }
          c.docked = p.docked ?? false;
          c.charging = p.charging ?? false;
        }
        if (c.link === "down") c.downReason = p?.lowVolt ? "lowVolt" : p?.asleep ? "sleep" : c.docked ? "dock" : "link";
        else delete c.downReason;
        if (p?.lowVolt && c.window) release(s, c);
        // 패드가 끊기기 전(또는 앱을 끄기 전) 패드 위였던 큐브: 다시 식별돼도 놓은 것이 아니다(I6)
        let back = false;
        if (c.state === "recog") {
          if (!p?.xy) {
            // 아직 돌아오지 않음: 끊기기 전 자리 · 배치를 그대로 둔다. 기다린 시간이 지났고 무선도 끊겼으면 자리만 비운다
            // (창은 내리지도 옮기지도 않고, 돌아와도 놓은 것으로 보지 않게 재인식 대기는 남긴다, N2)
            if (expired && c.link === "down") clearXy(s, c);
            continue;
          }
          c.state = c.window ? "run" : "idle";
          if (c.xy) {
            const far = Math.hypot(p.xy[0] - c.xy[0], p.xy[1] - c.xy[1]) > RETURN_MOVE_MM;
            // 끊기기 전 자리로 돌아옴: 옮긴 것도 놓은 것도 아니라 배치를 건드리지 않는다.
            // 끊긴 동안 다른 곳으로 옮겨졌으면 옮긴 것으로 보고 다시 나눈다(묶지는 않는다, N3)
            if (far && !p.lifted) shifted.push({ c, was: inLayout(s, c) });
            if (!p.lifted) c.xy = p.xy;
            continue;
          }
          back = true; // 자리를 모르는 채(앱을 다시 켬 · 기다린 시간이 지남) 처음 확정: 맡은 창은 배치에 넣되 밑의 창에 묶지 않는다
        }
        // 살짝 뜸: 자리는 앞 값을 지킨다(패드 밖이던 큐브는 밖에 남는다). 패드 위 큐브만 상태를 바꾼다
        if (p?.lifted && p.xy) {
          // 9칸을 고르다 들면 기다림으로 돌아간다(창은 그대로, 내려놓은 자리가 새 기준)
          if (c.mode === "window" && c.pick === "choosing") toWait(c);
          if (c.xy && !held.has(c.mac4)) {
            held.set(c.mac4, c.state);
            c.state = "lifted";
            levels.delete(c.mac4);
          }
          continue;
        }
        const wasOff = c.xy === null;
        const xy = p?.xy ?? null;
        // 살아 있는 큐브나 배치에 든 큐브가 움직이면 배치 계기. 저전압으로 꺼진 큐브의 빛이 사라지는 것은 아니다.
        // 놓인 큐브가 옮겨 가기만 하면 나누기는 두고 선만 민다. 배치에 들지 않는 큐브는 자리만 바꾼다(막기는 한다)
        const shown = shownIn(s, c);
        // 무선이 끊긴 채 빛이 사라지면 뺐는지 꺼졌는지(lowbatt를 못 받음) 모른다: 자리만 비우고 창은 내리지도 옮기지도 않는다
        const lost = gone.includes(c.mac4) && c.link === "down";
        const moved = !lost && JSON.stringify(xy) !== JSON.stringify(c.xy) && (c.link === "up" || shown);
        const was = inLayout(s, c);
        const pushed = moved && !!xy && pushLines(s, c, xy);
        if (!xy !== !c.xy) levels.delete(c.mac4); // 놓거나 뺐다: 놓은 방향이 다이얼 0이다
        const wasLifted = held.has(c.mac4);
        if (lost) clearXy(s, c);
        else c.xy = xy;
        // 3 × 3 고르기 중인 큐브의 움직임은 고르기가 맡는다(배치는 pickStep이 필요할 때만 다시 계산한다)
        const picking = c.mode === "window" && !!c.pick;
        if (picking) pickStep(s, c, wasOff, wasLifted);
        if (moved && !pushed && !picking) shifted.push({ c, was });
        restore(c);
        // 묶는 순간은 놓을 때뿐이다(미는 동안은 아니다)
        if (c.mac4 === placed && wasOff && !back && c.xy && c.mode === "window" && !c.window) {
          const id = windowUnder(s, c);
          if (id) bindWindow(s, c, id);
        }
        // AI 모드 큐브가 기억하는 창은 놓거나 빼도 건드리지 않는다
        const w = c.mode === "window" ? s.windows.find((x) => x.id === c.window) : undefined;
        if (!w) continue;
        // 패드 밖이던 큐브를 다시 놓으면 묶인 창이 배치에 돌아온다(applyLayout이 올린다)
        if (wasOff && c.xy && (w.status === "minimized" || w.status === "noResponse")) w.status = "linked";
        // 패드에서 사라지면 묶인 창을 바로 내린다. 이미 최소화된 창에는 최소화를 보내지 않는다
        if (!wasOff && gone.includes(c.mac4) && !lost && !(lift === "min" && w.status === "minimized")) {
          if (lift === "min") w.status = "minimized";
          lower.push(w.id);
        }
      }
      if (shifted.some(({ c, was }) => was || inLayout(s, c))) relayout(s);
      // 고르던 큐브를 들었거나(살짝 뜸 포함) 뺐거나 무선이 끊기면 아무것도 바꾸지 않고 목록을 닫는다(12/01)
      const pc = s.picker && s.cubes.find((c) => c.slot === s.picker!.slot);
      if (pc && (pc.link === "down" || !pc.xy || pc.state === "lifted")) s.picker = null;
    });
    for (const hwnd of lower) side.command(hwnd, lift === "min" ? "minOnly" : "close");
  }

  function update(id: string, patch: Partial<PadCube>, placed?: string) {
    const p = known.get(id) ?? { id, xy: null, link: "up", battPct: null, positionOnly: true as const };
    const next = { ...p, ...patch };
    known.set(id, next);
    if (game) {
      redraw(); // 게임 중에는 큐브가 없어도(모두 뺐어도) 게임 모드를 유지한다. 새로 놓은 큐브의 윗면은 바로 채운다
      return;
    }

    reflect(p.xy && !next.xy ? [id] : [], placed);
  }

  // 확인점에서 등록을 해제해도 그대로 있는 동안 다시 등록되지 않게 한다.
  const pairedHere = new Set<string>();
  function tryPair() {
    const s0 = store.get();
    const pr = s0.pairing;
    const [cx, cy] = PAD_CHECK.xy;
    const here = [...known.values()].filter(
      (x) => confirmed(x) && !x.lifted && x.xy && Math.hypot(x.xy[0] - cx, x.xy[1] - cy) <= PAD_CHECK.r,
    );
    for (const id of pairedHere) if (!here.some((x) => x.id === id)) pairedHere.delete(id);
    const registered = new Set(s0.cubes.map((c) => c.mac4));
    for (const x of here) if (registered.has(x.id)) pairedHere.add(x.id);
    if (pr ? pr.done.length >= pr.total : s0.pad.session !== "up") return;
    const candidates = here.filter((x) => !registered.has(x.id));
    const p = candidates[0];
    if (!p || (!pr && (candidates.length !== 1 || pairedHere.has(p.id)))) return;
    const slot = ([0, 1, 2, 3, 4, 5] as const).find((i) => !s0.cubes.some((c) => c.slot === i));
    if (slot === undefined) return;
    pairedHere.add(p.id);
    store.change((s) => {
      s.cubes.push({
        slot,
        name: "ABCDEF"[slot]!,
        mac4: p.id,
        link: "up",
        battPct: p.battPct,
        battLevel: battLevel(p.battPct),
        state: "idle",
        mode: "window",
        xy: p.xy,
        window: null,
        icon: "heart",
        docked: false,
        charging: false,
        settings: [],
        current: 0,
        effort: 1,
      });
      s.cubes.sort((a, b) => a.slot - b.slot);
      s.discovered = discovered(s.cubes);
      s.pairing?.done.push(slot);
    });
    if (!pr) find(p.id);
  }

  // 고르기 목록의 창 줄에 싣는 창 자리(최소화 창은 화면에 없어 뺀다)
  const rectOf: RectOf = (hwnd) => {
    const g = side.geometry().get(hwnd);
    return g && !g.minimized ? g.rect : undefined;
  };

  function find(id: string): boolean {
    if (!padConn || store.get().pad.session !== "up" || !confirmed(known.get(id))) return false;
    // 등록된 큐브는 윗면에 자기 이름 글자를 깜빡여 앱의 A · B · C와 실물을 맞춰 보게 한다
    const name = store.get().cubes.find((c) => c.mac4 === id)?.name;
    const glyph = name && name in LETTER_ROWS ? [...LETTER_ROWS[name as keyof typeof LETTER_ROWS]] : undefined;
    padConn.send("find", glyph ? { cubeId: id, glyph } : { cubeId: id });
    return true;
  }

  function rescan(): boolean {
    if (!padConn || store.get().pad.session !== "up") return false;
    padConn.send("rescan", {});
    return true;
  }

  function attach(conn: Conn) {
    if (padConn) detach(padConn);
    padConn = conn;
    sentLed.clear();
    sentError.clear();
    sentFrame = "";
    sentBright = null;
    sentCubeBright = null;
    pics.reset();
    resendGrid();
    redraw(); // 새로 붙은 패드 프로그램은 앞 그림을 모른다
    if (test.sensors) conn.send("sensors", { on: true });
    conn.onMessage((raw) => {
      if (conn !== padConn) return;
      const e = raw as PadToCore;
      // 게임 중. 고르기 화면: 큐브를 돌리면 게임이 넘어간다(오른쪽 = 다음, 끝에서는 멈춤). 시작 화면에서 돌리면 난이도(오른쪽 = 어렵게).
      // 한 번 두드림 = 시작 · 발사(끝났으면 새 판), 세 번 = 처음부터. 두 번 두드림은 쓰지 않는다
      if (game && (e.type === "tap" || e.type === "tap1" || e.type === "tap3" || e.type === "dial")) {
        if (e.type === "dial") {
          const lv = e.payload.level;
          if (lv !== 0 && lv !== game.dial) {
            if (!game.run) {
              game.index = Math.max(0, Math.min(GAMES.length - 1, game.index + (lv > 0 ? 1 : -1))); // 순서의 끝에서는 멈춘다
              lastGame = game.index;
            } else if (game.run.fresh() && !game.starting) {
              const next = Math.max(0, Math.min(GAME_LEVELS.length - 1, levelNow() + (lv > 0 ? 1 : -1)));
              store.change((s) => {
                s.settings.prefs.gameLevel = next;
              });
              startRun(game.index);
            }
          }
          game.dial = lv;
        } else if (!game.run) {
          // 고르기 화면에서 한 번 두드림 = 지금 게임 확정(시작 화면으로)
          if (e.type === "tap1") startRun(game.index);
        } else if (game.starting) {
          // "START"가 떠 있는 1초 동안은 두드림을 받지 않는다
        } else if (game.run.fresh() && e.type === "tap1") {
          countdown(); // 확정한 게임을 한 번 더 두드림 = "START"를 보이고 1초 뒤 시작
        } else if (e.type === "tap1" || e.type === "tap3") {
          if (e.type === "tap3") finish();
          game.run.tap(e.type === "tap1" ? 1 : 3);
        }
        redraw();
        return;
      }
      switch (e.type) {
        case "hello":
          store.change((s) => {
            s.pad = { ...s.pad, session: "up", fw: e.payload.fw, cells: sentFrame };
            s.notices = s.notices.filter((n) => n.code !== "padLost");
          });
          resendGrid();
          clearTimeout(waitBack);
          clearTimeout(waitLate);
          expired = false;
          waitBack = waitLate = undefined;
          if (store.get().cubes.some((c) => c.state === "recog")) {
            waitBack = setTimeout(giveUp, RETURN_MS);
            waitLate = setTimeout(giveUpLate, LATE_MS);
          }
          break;
        case "sync": {
          const before = [...known.values()].filter((p) => p.xy).map((p) => p.id);
          known.clear();
          for (const p of e.payload.cubes) known.set(p.id, p);
          if (game) {
            redraw();
            break;
          }
          reflect(before.filter((id) => !known.get(id)?.xy));
          tryPair();
          break;
        }
        case "cube":
          side.diag?.moved(); // 반응 시간(react)은 여기서부터 창 배치를 보낼 때까지
          // 빛의 자리만 바꾼다. 연결 · 저전압 · 잠듦은 sync · diag만 바꾼다(끊긴 채 밀리거나 꺼지기 직전인 큐브의 빛도 온다)
          update(e.payload.id, { xy: e.payload.xy, lifted: e.payload.lifted ?? false }, e.payload.id);
          if (!game) tryPair();
          break;
        case "diag": {
          const off = e.payload.lowVolt || e.payload.asleep;
          update(e.payload.id, {
            battPct: e.payload.battPct,
            docked: e.payload.docked ?? false,
            charging: e.payload.charging ?? false,
            lowVolt: e.payload.lowVolt ?? false,
            asleep: e.payload.asleep ?? false,
            ...(off && { link: "down" as const }),
          });
          break;
        }
        case "tap": {
          // 두 번 두드림 = 창 모드 ↔ AI 모드(AI가 묻는 중이면 아니오, 일하는 중이면 무시, ai.ts). 끊김 · 패드 밖 · 고르는 중이면 무시한다
          let hwnd = null as WindowId | null;
          const c0 = store.get().cubes.find((c) => c.mac4 === e.payload.id);
          if (!c0 || c0.link === "down" || !c0.xy || store.get().picker?.slot === c0.slot) break;
          store.change((s) => {
            const c = s.cubes.find((x) => x.slot === c0.slot)!;
            if (tapAi(c, 2) === "toggle") hwnd = switchMode(s, c, c.mode === "window" ? "ai" : "window");
          });
          if (hwnd) side.command(hwnd, "minOnly");
          break;
        }
        case "dial": {
          const { id, level } = e.payload;
          const prev = levels.get(id) ?? 0;
          levels.set(id, level);
          const slot = store.get().cubes.find((c) => c.mac4 === id)?.slot;
          const mine = slot !== undefined && store.get().picker?.slot === slot;
          // 일하는 중 · 생각 세기를 고치는 중인 큐브의 다이얼은 고르기를 열지 않는다
          const c0 = store.get().cubes.find((c) => c.mac4 === id);
          if (c0 && (c0.ai || c0.effortEdit) && !mine && c0.link === "up" && c0.xy && c0.state !== "lifted") {
            let handled = false;
            store.change(
              (s) =>
                (handled = dialAi(
                  s.cubes.find((x) => x.slot === c0.slot)!,
                  prev,
                  level,
                )),
            );
            if (handled) break;
          }
          // 같은 단계의 되풀이는 그 큐브의 목록이 열려 있을 때만 받는다(취소됐거나 다른 큐브에 넘어간 목록을 다시 열지 않는다)
          if (level !== 0 && level === prev && !mine) break;
          store.change((s) => dial(s, id, level, Date.now(), rectOf));
          if (slot !== undefined && store.get().picker?.slot === slot) watchDial();
          break;
        }
        case "tap1":
        case "tap3": {
          // 한 번 = AI의 질문에 예, 세 번 = 생각 세기 고치기. 두 번 두드림과 같은 거름
          const c0 = store.get().cubes.find((c) => c.mac4 === e.payload.id);
          if (!c0 || c0.link === "down" || !c0.xy || store.get().picker?.slot === c0.slot) break;
          store.change((s) => {
            const c = s.cubes.find((x) => x.slot === c0.slot)!;
            if (
              e.type === "tap1" &&
              !c.effortEdit &&
              c.ai?.phase !== "ask" &&
              c.ai?.phase !== "run" &&
              canChooseProgression(s, c)
            ) {
              setAiProgression(s, c, c.reviewPreset !== c.settings[c.current]!.usage);
            } else tapAi(c, e.type === "tap1" ? 1 : 3);
          });
          break;
        }
        case "picResult":
          pics.result(e.payload.cubeId, e.payload.scene, e.payload.code);
          redraw(); // 기다리지 않던 장면 0 실패는 store를 바꾸지 않아 직접 다시 계산한다
          break;
        case "stats":
          if (e.payload.usbRttMs !== undefined) side.diag?.add("usb", e.payload.usbRttMs);
          if (e.payload.placeMs !== undefined) side.diag?.add("place", e.payload.placeMs);
          break;
        case "sensors":
          if (test.sensors) side.diag?.setSensors(e.payload.mv, e.payload.peak);
          break;
        case "padButton":
          // 패드 옆 버튼. 두 번 빠르게 누르면(더블클릭) 게임 모드를 켜고, 게임 중이면 끈다.
          // 한 번이면 DOUBLE_MS 뒤에: 게임 중에는 확정 · 고르기로 돌아가기(pressInGame), 아니면 큐브로 다루는 모니터를 다음 것으로
          // (끝에서 처음으로, 모니터를 모르면 그대로)
          if (pressTimer) {
            clearTimeout(pressTimer);
            pressTimer = undefined;
            if (game) endGame();
            else startGame();
          } else
            pressTimer = setTimeout(() => {
              pressTimer = undefined;
              if (game) pressInGame();
              else nextMonitor();
            }, DOUBLE_MS);
          break;
      }
    });
    conn.onClose(() => detach(conn));
  }

  function detach(conn: Conn) {
    if (conn !== padConn) return;
    padConn = null;
    clearTimeout(aiTimer);
    aiTimer = undefined;
    clearTimeout(glowTimer);
    glowTimer = undefined;
    clearTimeout(pressTimer);
    pressTimer = undefined;
    if (game) {
      finish();
      clearInterval(game.timer);
      game = null;
    }
    sentLed.clear();
    sentError.clear();
    sentFrame = "";
    sentBright = null;
    sentCubeBright = null;
    sentGrid = null;
    pics.reset();
    known.clear();
    pairedHere.clear();
    levels.clear();
    clearTimeout(waitBack);
    clearTimeout(waitLate);
    waitBack = waitLate = undefined;
    expired = false;
    store.change((s) => {
      s.pad.session = "lost";
      s.discovered = [];
      delete s.pad.cells;
      s.pairing = null; // 장치 추가는 멈춘다(등록한 큐브는 남는다)
      s.picker = null; // 고르기는 아무것도 바꾸지 않고 닫는다
      // 살짝 뜬 큐브는 상태만 돌린다. 자리는 끊김 처리대로 그대로 두고, 다시 붙어 식별될 때까지 재인식 대기로 둔다
      for (const c of s.cubes) {
        restore(c);
        if (c.xy) c.state = "recog";
        // 연결이 끊기면 9칸 고르기는 멈춘다(확정하지 않고 기다림으로. 돌아와 다시 놓은 자리가 새 기준)
        if (c.pick === "choosing") {
          toWait(c);
          if (c.xy) c.pickFrom = [...c.xy];
        }
      }
      if (!s.notices.some((n) => n.code === "padLost")) s.notices.push({ code: "padLost" });
    });
  }

  // 4개 안에 못 드는 큐브가 새로 생기면 그 큐브를 깜빡여 알린다(화면 알림 full4는 notice.ts)
  store.subscribe((s, prev) => {
    // 목록이 닫혔거나 0으로 세워졌으면(확정 대기) 다이얼 감시를 멈춘다
    if (quiet && (!s.picker || s.picker.level === 0 || s.picker.slot !== prev.picker?.slot)) {
      clearTimeout(quiet);
      quiet = undefined;
    }
    // 끊기거나(잠듦 · 저전압 포함) 등록 해제된 큐브는 pad-usb도 잊으므로 그림 기다림 · 장면 0 기억을 지운다
    for (const c of prev.cubes) {
      const now = s.cubes.find((x) => x.mac4 === c.mac4);
      if (!now || (c.link === "up" && now.link === "down")) pics.cubeDown(c.mac4);
    }
    // 창 모드 큐브가 새 창에 묶이면(놓아서 · 고르기 목록으로) 최소화된 창을 제자리에서 되살린다
    for (const c of s.cubes) {
      const was = prev.cubes.find((x) => x.mac4 === c.mac4);
      if (c.mode === "window" && c.pick === "wait" && c.window && (!was?.pick || was.window !== c.window))
        wake.set(c.mac4, { window: c.window, sent: false });
    }
    reconcilePick(s);
    redraw();
    const before = leftOut(prev);
    for (const slot of leftOut(s))
      if (!before.includes(slot)) padConn?.send("find", { cubeId: s.cubes.find((c) => c.slot === slot)!.mac4 });
  });

  // 설정 > 테스트. 화면을 떠나면 화면이 { led: "off", sensors: false }를 보낸다
  function setTest(next: DiagTest) {
    if (next.sensors !== test.sensors) {
      padConn?.send("sensors", { on: next.sensors });
      // 끌 때 버리고, 다시 켤 때 앞서 모은 최댓값이 잠깐 보이지 않게 한다
      side.diag?.setSensors(null, null);
    }
    test = { ...next };
    clearInterval(cycle);
    cycle = test.led === "cycle" ? setInterval(redraw, 1000) : undefined;
    redraw();
  }

  return { attach, cubes: () => [...known.values()], discovered, tryPair, find, rescan, redraw, setTest };
}

// 큐브 윗면 LED 테스트: 8 × 8칸을 모두 켠다("on" 도안은 동그라미라 꺼진 칸을 가린다)
const FULL = Array<string>(8).fill("########");

// LED 테스트 그림(24 × 16, 행 우선). 패드 그림을 쓰지 않는 모드는 null
// colors = 열 네 칸씩 여섯 색 띠, cycle = 전체가 1초마다 다음 색, white = 흰색 숨쉬기
export function testCells(led: DiagTest["led"], now: number): string | null {
  const W = 24,
    H = 16;
  if (led === "white") return "w".repeat(W * H);
  if (led === "cycle") return String(1 + (Math.floor(now / 1000) % 6)).repeat(W * H);
  if (led === "colors") {
    const row = Array.from({ length: W }, (_, i) => String(1 + Math.floor(i / 4))).join("");
    return row.repeat(H);
  }
  return null;
}
