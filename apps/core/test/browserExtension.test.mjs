import assert from "node:assert/strict";
import { afterEach, expect, test, vi } from "vitest";
import { activeIcons } from "../../browser-icons/tabs.mjs";

test("활성 공개 웹 탭의 제목 해시와 LED 도안만 보고한다", async () => {
  const tab = {
    active: true,
    title: "Private page",
    url: "https://www.youtube.com/watch?v=private",
    favIconUrl: "https://example.test/icon",
  };
  const tabs = [
    tab,
    { ...tab, url: "chrome://settings" },
    { ...tab, incognito: true },
    { ...tab, active: false },
    { ...tab, url: "https://youtube.com.evil.example/files" },
  ];
  const rgba = "7f00ffff".repeat(64);
  const result = await activeIcons(tabs, async () => rgba);
  assert.equal(result.length, 2);
  assert.match(result[0].titleHash, /^[0-9a-f]{64}$/);
  assert.deepEqual(result[0], { titleHash: result[0].titleHash, site: "YouTube", rgba });
  assert.deepEqual(result[1], { titleHash: result[0].titleHash, rgba });
  assert.equal(JSON.stringify(result).includes("Private page"), false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const endpoint = "http://127.0.0.1:32148/v1/browser-icons";
const protocol = "application/vnd.cubespace.browser-icons.v1";

function browserFixture(query) {
  let activate;
  const session = {};
  const listener = { addListener() {} };
  vi.stubGlobal("navigator", { userAgent: "Chrome/142.0 Edg/142.0" });
  vi.stubGlobal("chrome", {
    storage: {
      session: {
        async get() {
          return { ...session };
        },
        async set(data) {
          Object.assign(session, data);
        },
      },
    },
    tabs: {
      query,
      onActivated: {
        addListener(f) {
          activate = f;
        },
      },
      onUpdated: listener,
      onAttached: listener,
      onDetached: listener,
    },
    windows: { onCreated: listener, onRemoved: listener },
    alarms: {
      async get() {
        return {};
      },
      onAlarm: listener,
    },
  });
  const deliveries = [];
  let contentType = protocol;
  const fetch = vi.fn(async (url, opts) => {
    if (url !== endpoint) throw Error("의도하지 않은 주소");
    if (opts.method === "GET") return new Response(null, { status: 204, headers: { "content-type": contentType } });
    deliveries.push(JSON.parse(opts.body));
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("fetch", fetch);
  return {
    fetch,
    deliveries,
    session,
    activate: () => activate(),
    setContentType: (value) => {
      contentType = value;
    },
  };
}

test("창을 빠르게 전환하면 뒤늦게 끝난 이전 탭 조회를 보내지 않는다", async () => {
  let firstQuery;
  const first = new Promise((done) => {
    firstQuery = done;
  });
  const firstTab = { active: true, title: "First", url: "https://www.youtube.com/" };
  const latestTab = { active: true, title: "Latest", url: "https://www.netflix.com/" };
  const query = vi.fn().mockReturnValueOnce(first).mockResolvedValue([latestTab]);
  const fixture = browserFixture(query);
  await import("../../browser-icons/worker.mjs");
  await vi.waitFor(() => expect(query).toHaveBeenCalled());
  fixture.activate();
  firstQuery([firstTab]);
  await vi.waitFor(() => expect(fixture.deliveries).toHaveLength(1));
  expect(fixture.deliveries[0]).toMatchObject({
    browser: "Edge",
    profile: fixture.session.profile,
    tabs: [{ site: "Netflix" }],
  });
});

test("포트 충돌 중에는 probe만 보내고 다음 갱신 때 복구한 core를 확인한다", async () => {
  const query = vi.fn().mockResolvedValue([{ active: true, title: "Private", url: "https://www.netflix.com/" }]);
  const fixture = browserFixture(query);
  fixture.setContentType("text/html");
  await import("../../browser-icons/worker.mjs");
  await vi.waitFor(() => expect(fixture.fetch).toHaveBeenCalled());
  expect(fixture.fetch.mock.calls[0][1]).toMatchObject({ method: "GET", cache: "no-store", redirect: "error" });
  expect(fixture.deliveries).toEqual([]);
  fixture.setContentType(protocol);
  await fixture.activate();
  expect(fixture.deliveries).toHaveLength(1);
  fixture.setContentType("text/html");
  await fixture.activate();
  expect(fixture.deliveries).toHaveLength(1);
  fixture.setContentType(protocol);
  // 같은 브라우저의 워커만 재시작하면 같은 프로필로 다음 보고를 덮어쓴다.
  const profile = fixture.deliveries[0].profile;
  vi.resetModules();
  await import("../../browser-icons/worker.mjs");
  await vi.waitFor(() => expect(fixture.deliveries).toHaveLength(2));
  expect(fixture.deliveries[1].profile).toBe(profile);
  delete fixture.session.profile;
  vi.resetModules();
  await import("../../browser-icons/worker.mjs");
  await vi.waitFor(() => expect(fixture.deliveries).toHaveLength(3));
  expect(fixture.deliveries[2].profile).not.toBe(profile);
});
