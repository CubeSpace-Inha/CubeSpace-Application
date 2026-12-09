import { checkPic, type WinInfo } from "@cubespace/protocol";
import { describe, expect, it, vi } from "vitest";
import { createWinLink } from "../src/winLink";
import { scene0For } from "../src/display";
import { createStore } from "../src/store";
import { seedDev } from "../src/seed";
import { fakeConn } from "./fakeConn";

const pixel = (color: string) => color + "00000000".repeat(63);
const native = (hwnd: string, exe: string, title: string, iconRgba?: string): WinInfo => ({
  hwnd,
  exe,
  title,
  iconRgba,
  minimized: false,
  elevated: false,
  top: false,
  rect: [0, 0, 1, 1],
  z: 0,
});

describe("창마다 다른 8×8 도안", () => {
  it("미등록 앱의 OS 그림을 사용하고 투명하거나 잘못된 값은 등록 아이콘에 맡긴다", async () => {
    const store = createStore();
    const win = createWinLink(store);
    const original = Array.from({ length: 64 }, (_, i) => (0x805000 + i * 753).toString(16) + "ff").join("");
    const conn = fakeConn((t) =>
      t === "listWindows"
        ? [
            native("1", "custom.exe", "첫 창", original),
            native("2", "custom.exe", "빈 창", "00000000".repeat(64)),
            native("3", "custom.exe", "잘못된 값", "not pixels"),
          ]
        : [],
    );
    await win.attach(conn.conn);
    const [a, b, c] = store.get().windows;
    expect(checkPic(a!.icon)).toBe(true);
    expect(a!.icon!.palette.length).toBeLessThanOrEqual(15);
    expect(b!.icon).toBeUndefined();
    expect(c!.icon).toBeUndefined();
    conn.conn.close();
  });

  it("같은 브라우저의 각 창에 최신 탭 그림을 적용하고, 사용자 지정·확장 종료·재연결을 처리한다", async () => {
    vi.useFakeTimers();
    try {
      const store = createStore();
      seedDev(store);
      let site: string | undefined = "YouTube";
      let rgba: string | undefined;
      const win = createWinLink(store, undefined, {
        resolveTab: (_app, title) => (title === "탭 A" ? { site, rgba } : null),
      });
      let list = [native("1", "chrome.exe", "탭 A"), native("2", "chrome.exe", "탭 B")];
      const conn = fakeConn((t) => (t === "listWindows" ? list : []));
      await win.attach(conn.conn);
      store.change((s) => {
        s.cubes[0]!.window = "1";
        s.cubes[1]!.window = "2";
      });
      const pic = (i: number) => scene0For(store.get(), store.get().cubes[i]!);
      expect(pic(0)).not.toEqual(pic(1));
      expect(checkPic(pic(0))).toBe(true);
      const catalog = pic(0);
      site = undefined;
      rgba = pixel("ff0000ff");
      win.refreshIcons();
      expect(pic(0)?.palette).toEqual(["#FF0000"]);
      expect(pic(0)?.frames[0]?.px.slice(0, 2)).toEqual([1, 0]);
      const before = store.get();
      win.refreshIcons();
      expect(store.get()).toBe(before);
      site = "YouTube";
      rgba = undefined;
      win.refreshIcons();
      expect(pic(0)).toEqual(catalog);
      const custom = { palette: ["#123456"], loop: true, frames: [{ px: Array(64).fill(1), ms: 100 }] };
      store.change((s) => {
        s.led.apps.YouTube = custom;
      });
      expect(pic(0)).toEqual(custom);
      store.change((s) => {
        s.led.apps.Chrome = { ...custom, palette: ["#654321"] };
      });
      expect(pic(0)?.palette).toEqual(["#654321"]);
      store.change((s) => {
        delete s.led.apps.Chrome;
      });
      list = [native("1", "chrome.exe", "새 탭"), list[1]!];
      await vi.advanceTimersByTimeAsync(250);
      expect(pic(0)).toEqual(pic(1));
      list[0] = native("1", "chrome.exe", "탭 A");
      await vi.advanceTimersByTimeAsync(1000);
      expect(pic(0)).toEqual(custom);
      conn.conn.close();
      expect(pic(0)).toEqual(pic(1));
    } finally {
      vi.useRealTimers();
    }
  });
});

it("처음 목록 응답보다 창 열림 이벤트가 먼저 와도 이미 실행 중인 앱 아이콘이 남는다", async () => {
  const store = createStore();
  const win = createWinLink(store);
  const app = native("42", "com.example.drawing", "그림", pixel("2196ffff"));
  const conn = fakeConn((type) => {
    if (type !== "listWindows") return [];
    conn.emit("windowOpened", app);
    return [app];
  });
  await win.attach(conn.conn);
  expect(store.get().windows[0]!.icon?.palette).toEqual(["#2196FF"]);
  conn.conn.close();
});
