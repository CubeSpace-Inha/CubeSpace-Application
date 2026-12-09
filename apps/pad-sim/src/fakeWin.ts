import type { CoreToWin, ItemResult, LayoutItem, MonitorInfo, WinInfo } from "@cubespace/protocol";
import { connect } from "@cubespace/protocol/pipe";
import { pipeServer } from "./sim";

// 가짜 창(Mac 개발용). win pipe에서 win-driver 노릇을 한다: 견본 창 목록을 주고, 받은 배치를 남긴다.
// 응답 없음은 창 목록의 속성이 아니라서 창마다 스위치로 켜고, 켜진 창은 배치 결과에 오류로 돌려준다.

// mon = 그 창이 있는 모니터(처음엔 1, 배치를 받으면 그 모니터)
export type FakeWindow = Omit<WinInfo, "rect" | "z"> & { noResponse: boolean; mon: number };

const fake = (hwnd: number, exe: string, title: string, more: Partial<FakeWindow> = {}): FakeWindow => ({
  hwnd: String(hwnd),
  exe,
  title,
  minimized: false,
  elevated: false,
  top: false,
  noResponse: false,
  mon: 1,
  ...more,
});

// exe는 모두 core apps.ts 표에 있는 이름. 제목은 견본 글이다
export const FAKE_WINDOWS: FakeWindow[] = [
  fake(1001, "code.exe", "cube-space — Visual Studio Code"),
  fake(1002, "msedge.exe", "API 문서 - Microsoft Edge"),
  fake(1003, "notepad.exe", "오늘 할 일 - 메모장"),
  fake(1004, "windowsterminal.exe", "Windows PowerShell"),
  fake(1005, "slack.exe", "캡스톤 - Slack"),
  fake(1006, "chrome.exe", "UI 레퍼런스 - Chrome"),
  fake(1007, "explorer.exe", "문서"),
  fake(1008, "taskmgr.exe", "작업 관리자", { elevated: true }),
  fake(1009, "excel.exe", "예산.xlsx - Excel", { minimized: true }),
  fake(1010, "notion.exe", "회의록 - Notion"),
];

// 둘이어야 패드 옆 버튼(모니터 바꾸기)을 시연할 수 있다
const MONITORS: MonitorInfo[] = [
  { no: 1, primary: true, work: [0, 0, 1920, 1080] },
  { no: 2, primary: false, work: [1920, 0, 1920, 1080] },
];

// 그 자리에 붙어 본다. 붙으면 바로 끊고 true
const probe = (path: string) =>
  connect(path).then(
    (c) => (c.close(), true),
    () => false,
  );

// 꺼진 채로 만든다. 켜기는 enable(true)(main이 정한 때만 켠다).
// listening: 그 자리에 이미 누가 듣고 있는지(시험에서 바꾼다), note: 시뮬레이터 알림 줄
export async function startFakeWin(
  winPath: string,
  onChange: () => void,
  opts: { listening?: (path: string) => Promise<boolean>; note?: (m: string) => void } = {},
) {
  const listening = opts.listening ?? probe;
  const wins = FAKE_WINDOWS.map((w) => ({ ...w }));
  let last: LayoutItem[] = [];
  let next = Math.max(...wins.map((w) => Number(w.hwnd))) + 1;

  // rect는 물은 모니터 기준: 그 모니터의 창은 화면 가득, 옆 모니터 창은 0~1 밖(모니터가 나란히 놓였다)
  const info = (w: FakeWindow, monitor = 1): WinInfo => ({
    hwnd: w.hwnd,
    exe: w.exe,
    title: w.title,
    minimized: w.minimized,
    elevated: w.elevated,
    top: w.top,
    rect: [w.mon - monitor, 0, w.mon - monitor + 1, 1],
    z: wins.indexOf(w),
  });
  const find = (hwnd: string) => wins.find((w) => w.hwnd === hwnd);
  const toCore = (type: string, payload: unknown) => server.conns.forEach((c) => c.send(type, payload));

  // core 요청의 응답 값. 모르는 요청이면 undefined
  function answer(e: CoreToWin): unknown {
    switch (e.type) {
      case "listMonitors":
        return MONITORS;
      case "listWindows":
        return wins.map((w) => info(w, e.payload.monitor ?? 1));
      case "cancelPlacement":
        return null; // 가짜 창은 지연 보정이 없다
      case "applyLayout":
        last = e.payload.items;
        onChange();
        return last.map((i): ItemResult => {
          const w = find(i.hwnd);
          if (!w) return { hwnd: i.hwnd, ok: false, error: "없는 창" };
          if (w.noResponse) return { hwnd: i.hwnd, ok: false, error: "응답 없음" };
          w.mon = e.payload.monitor;
          return { hwnd: i.hwnd, ok: true };
        });
      case "command": {
        const { hwnd, cmd } = e.payload;
        const w = find(hwnd);
        // left · right · top은 받기만 한다
        if (w && cmd === "min") w.minimized = !w.minimized;
        if (w && cmd === "minOnly") w.minimized = true;
        if (cmd === "close") api.close(hwnd);
        else onChange();
        return null;
      }
      case "launch":
        api.add(e.payload.exe);
        return null;
    }
  }

  const server = pipeServer(winPath, (c) => {
    c.onMessage((e) => {
      const value = answer(e as CoreToWin);
      c.reply(e.id, value === undefined ? { ok: false, error: `모르는 요청: ${e.type}` } : { ok: true, value });
    });
    c.send("hello", { role: "win" });
  });

  const api = {
    // 끄면 win 서버를 닫는다(Windows에서는 끈다)
    async enable(on: boolean) {
      // listen은 있는 소켓 파일을 지우고 열어, 진짜 창 프로그램의 자리를 빼앗는다
      if (on && !server.isOn() && (await listening(winPath))) {
        opts.note?.("진짜 창 프로그램이 돌고 있어 가짜 창을 켜지 않았어요");
        return onChange();
      }
      if (on) await server.on();
      else server.off();
      onChange();
    },
    enabled: () => server.isOn(),
    windows: () => wins,
    layout: () => last,
    add(exe: string) {
      const w = fake(next++, exe, `새 창 - ${exe}`);
      wins.push(w);
      toCore("windowOpened", info(w));
      onChange();
    },
    close(hwnd: string) {
      const at = wins.findIndex((w) => w.hwnd === hwnd);
      if (at < 0) return;
      wins.splice(at, 1);
      toCore("windowClosed", { hwnd });
      onChange();
    },
    setNoResponse(hwnd: string, on: boolean) {
      const w = find(hwnd);
      if (w) w.noResponse = on;
      onChange();
    },
    stop: () => server.off(),
  };
  return api;
}
