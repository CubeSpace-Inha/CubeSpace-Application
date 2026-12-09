import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { browserIconReceiver } from "../src/browserIcons";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const profile = "06f51893-ab0f-48bc-a8af-444323cadda6";
const alt = "8c74463c-07c5-4d1e-808e-ca01237f90db";
const rgba = "ff0000ff".repeat(64);
const tab = { titleHash: hash("강의"), site: "YouTube", rgba };
const chrome = { app: "Chrome", title: "강의 - Google Chrome" };
const edge = { app: "Microsoft Edge", title: "강의 - Personal - Microsoft​ Edge" };

describe("활성 탭 아이콘", () => {
  it("브라우저와 프로필별로 현재 창만 유지하고 같은 제목은 보류한다", () => {
    const receiver = browserIconReceiver(() => {});
    const snap = { browser: "Chrome", profile, tabs: [tab] };
    expect(receiver.update(snap)).toBe(true);
    const resolve = (w: typeof chrome, all = [chrome, edge]) => receiver.resolve(w.app, w.title, all);
    expect(resolve(chrome)).toEqual({ site: "YouTube", rgba });
    expect(resolve(edge)).toBeNull();
    expect(resolve(chrome, [chrome, { ...chrome, title: "강의" }])).toBeNull();
    receiver.update({ ...snap, browser: "Edge", tabs: [{ ...tab, site: "Netflix" }] });
    expect(resolve(edge)).toEqual({ site: "Netflix", rgba });
    receiver.update({ ...snap, profile: alt });
    expect(resolve(chrome)).toBeNull();
    receiver.update({ ...snap, profile: alt, tabs: [] });
    expect(resolve(chrome)).toEqual({ site: "YouTube", rgba });
    receiver.update({ ...snap, tabs: [{ ...tab, titleHash: hash("다음 강의") }] });
    expect(resolve(chrome)).toBeNull();
    expect(resolve(edge)).toEqual({ site: "Netflix", rgba });
    receiver.stop();
  });

  it("정상 갱신은 만료를 연장하고 손상된 값이나 URL이 든 보고는 버린다", () => {
    vi.useFakeTimers();
    const changed = vi.fn();
    const receiver = browserIconReceiver(changed);
    try {
      const snap = { browser: "Chrome", profile, tabs: [tab] };
      expect(receiver.update(snap)).toBe(true);
      vi.advanceTimersByTime(60_000);
      expect(receiver.update(snap)).toBe(true);
      expect(receiver.update({ ...snap, tabs: [{ ...tab, rgba: "abc" }] })).toBe(false);
      expect(receiver.update({ ...snap, tabs: [{ ...tab, site: "constructor" }] })).toBe(false);
      expect(receiver.update({ ...snap, tabs: [{ ...tab, url: "https://example.test/private" }] })).toBe(false);
      vi.advanceTimersByTime(60_000);
      expect(receiver.resolve(chrome.app, chrome.title, [chrome])).toEqual({ site: "YouTube", rgba });
      expect(changed).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(31_000);
      expect(receiver.resolve(chrome.app, chrome.title, [chrome])).toBeNull();
      expect(changed).toHaveBeenCalledTimes(2);
    } finally {
      receiver.stop();
      vi.useRealTimers();
    }
  });

  it("브라우저 재시작 전후 보고의 제목이 같으면 이전 세션 만료 뒤 새 프로필을 적용한다", () => {
    vi.useFakeTimers();
    const receiver = browserIconReceiver(() => {});
    try {
      receiver.update({ browser: "Chrome", profile, tabs: [tab] });
      vi.advanceTimersByTime(30_000);
      const next = { browser: "Chrome", profile: alt, tabs: [{ ...tab, site: "Twitch" }] };
      receiver.update(next);
      expect(receiver.resolve(chrome.app, chrome.title, [chrome])).toBeNull();
      vi.advanceTimersByTime(30_000);
      receiver.update(next);
      vi.advanceTimersByTime(31_000);
      expect(receiver.resolve(chrome.app, chrome.title, [chrome])).toEqual({ site: "Twitch", rgba });
    } finally {
      receiver.stop();
      vi.useRealTimers();
    }
  });

  it("등록한 확장 출처에서 보낸 로컬 요청만 창에 반영한다", async () => {
    const receiver = browserIconReceiver(() => {});
    const { server } = receiver;
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/browser-icons`;
      const { key } = JSON.parse(readFileSync(new URL("../../browser-icons/manifest.json", import.meta.url), "utf8"));
      const id = createHash("sha256")
        .update(Buffer.from(key, "base64"))
        .digest("hex")
        .slice(0, 32)
        .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
      const probe = (origin: string) => fetch(url, { headers: { origin } });
      expect((await probe("https://example.test")).status).toBe(403);
      const meta = await probe(`chrome-extension://${id}`);
      expect(meta.status).toBe(204);
      expect(meta.headers.get("content-type")).toBe("application/vnd.cubespace.browser-icons.v1");
      expect(meta.headers.get("cache-control")).toBe("no-store");
      const post = (origin: string, body: string) =>
        fetch(url, { method: "POST", headers: { origin, "content-type": "application/json" }, body });
      const report = JSON.stringify({ browser: "Chrome", profile, tabs: [tab] });
      expect((await post("https://example.test", report)).status).toBe(403);
      expect(receiver.resolve(chrome.app, chrome.title, [chrome])).toBeNull();
      expect((await post(`chrome-extension://${id}`, "x".repeat(100_000))).status).toBe(413);
      expect((await post(`chrome-extension://${id}`, report)).status).toBe(204);
      expect(receiver.resolve(chrome.app, chrome.title, [chrome])).toEqual({ site: "YouTube", rgba });
    } finally {
      receiver.stop();
    }
  });
});
