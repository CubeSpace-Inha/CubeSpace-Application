import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isGuideShelf, reviewItems, type CubeSpaceApi } from "@cubespace/protocol";
import type {
  ReviseReq,
  ReviseRes,
  ReviewReq,
  ReviewRes,
  DraftReq,
  DraftRes,
  FeedbackReq,
  InstallRes,
  SampleWhy,
  SkillLikeCounts,
} from "@cubespace/protocol";
import type { LibraryLink } from "./library";
import type { Store } from "./store";

// 서버(apps/server)와 HTTPS로 말하는 core의 유일한 모듈. 설치 키는 install.json에만 두고
// snapshot · 로그에는 키 · 서버 주소 · 본문을 싣지 않는다.

export const LIBRARY_EVERY_MS = 3_600_000;
export const DRAFT_MS = 90_000; // client의 draftUsage 한도(120초) 안에서 견본으로 돌아갈 여유
export const CALL_MS = 15_000; // 라이브러리 · 키 · 평가
export const INSTALL_FILE = "install.json"; // { url: string; key: string | null; share: boolean }
export const OUTBOX_FILE = "outbox.json"; // { url: string; items: FeedbackReq[] }, 200개를 넘으면 오래된 것부터 버린다
export const OUTBOX_MAX = 200;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

// https만. http는 호스트가 127.0.0.1 · localhost · [::1]일 때만. 계정 정보 · 물음 · # 이 있으면 null. 끝의 /를 뗀다
export function cloudUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const scheme = u.protocol === "https:" || (u.protocol === "http:" && LOOPBACK.has(u.hostname));
  // 빈 물음(?) · #은 URL이 지워 버리므로 원문에서 본다
  if (!scheme || u.username || u.password || /[?#]/.test(raw)) return null;
  return u.href.replace(/\/+$/, "");
}

export class CloudFail extends Error {
  constructor(readonly why: SampleWhy) {
    super(why);
  }
}

export type Cloud = {
  on: boolean;
  start(): void; // 주소가 바뀌어 비운 install · outbox를 쓰고, 라이브러리 받기 + outbox 보내기를 바로 한 번, 그 뒤 LIBRARY_EVERY_MS마다
  stop(): void;
  syncLibrary(until?: number): Promise<void>; // GET /library(키 없음) → library.offer. until(Date.now 기준 ms)이 있으면 그때까지만 기다린다. 실패해도 던지지 않는다
  guideLibrary: CubeSpaceApi["guideLibrary"];
  syncSkillLikes(ids: string[]): Promise<SkillLikeCounts | null>;
  draft(req: DraftReq, until: number): Promise<DraftRes>; // 키 받기 · 401 뒤 새 키 · 다시 보내기를 모두 until 안에서 한다(단계마다 남은 시간만 준다). 실패는 CloudFail
  revise(req: ReviseReq, until: number): Promise<ReviseRes>;
  review(req: ReviewReq, until: number): Promise<ReviewRes>;
  feedback(req: FeedbackReq): void; // outbox에 넣고 flush
  flush(): Promise<void>; // 실패해도 던지지 않는다
  share(): boolean;
  setShare(on: boolean): void; // install.json에 쓰고 snapshot.cloud.share를 맞춘다
};

type Route = "installs" | "library" | "drafts" | "revisions" | "reviews" | "feedback" | "skill-likes" | "guides";
type Install = { url: string; key: string | null; share: boolean; limitedUntil?: number };

const whyOf = (status: number): SampleWhy =>
  status === 429 ? "limit" : status === 400 || status === 404 ? "bad" : "down";

function readIn(dir: string, name: string): unknown {
  try {
    return JSON.parse(readFileSync(join(dir, name), "utf8"));
  } catch {
    return null;
  }
}

function writeIn(dir: string, name: string, v: unknown, log: (m: string) => void): boolean {
  try {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    writeFileSync(file + ".tmp", JSON.stringify(v), { mode: 0o600 });
    renameSync(file + ".tmp", file);
    return true;
  } catch (e) {
    log(`[core] 클라우드 저장 실패 ${(e as NodeJS.ErrnoException).code ?? ""}`);
    return false;
  }
}

// 초안 내용은 부르는 쪽(draftFrom)이 라이브러리와 대조해 따로 검사한다. 여기서는 겉모양만 본다
function isDraftRes(x: unknown): x is DraftRes {
  const r = x as Partial<Record<keyof DraftRes, unknown>> | null;
  return (
    typeof r?.planId === "string" &&
    typeof r.promptVersion === "string" &&
    typeof r.libraryVersion === "string" &&
    typeof r.draft === "object" &&
    r.draft !== null
  );
}

// 함께 쓰는 키 요청을 기다릴 때도 자기 마감은 지킨다
function within<T>(p: Promise<T>, until: number): Promise<T> {
  return new Promise((ok, no) => {
    const t = setTimeout(() => no(new CloudFail("down")), Math.max(0, until - Date.now()));
    void p.then(ok, no).finally(() => clearTimeout(t));
  });
}

export function createCloud(o: {
  url: string | null;
  dataDir?: string;
  store: Store;
  library: Pick<LibraryLink, "offer" | "current">;
  fetch: typeof fetch;
  log: (m: string) => void;
  ms?: { draft: number; call: number };
}): Cloud {
  const { url, dataDir: dir } = o;
  if (url === null || !dir) {
    o.store.change((s) => {
      s.cloud = { on: false, share: false };
    });
    return {
      on: false,
      start() {},
      stop() {},
      syncLibrary: async () => {},
      syncSkillLikes: async () => null,
      guideLibrary: async () => {
        throw new Error("지침 보관함을 열려면 서버에 연결해 주세요.");
      },
      draft: () => Promise.reject(new CloudFail("off")),
      revise: async () => {
        throw new Error("첨삭과 검토는 서버에 연결해야 해요");
      },
      review: async () => {
        throw new Error("첨삭과 검토는 서버에 연결해야 해요");
      },
      feedback() {},
      flush: async () => {},
      share: () => false,
      // 꺼진 동안 끈 동의도 남긴다: 같은 주소로 돌아왔을 때 되살아나지 않게. 켜기 · 새 파일은 쓰지 않는다
      setShare(on) {
        if (on || !dir) return;
        const saved = readIn(dir, INSTALL_FILE) as Partial<Install> | null;
        if (saved?.share === true) writeIn(dir, INSTALL_FILE, { ...saved, share: false }, o.log);
      },
    };
  }
  const ms = o.ms ?? { draft: DRAFT_MS, call: CALL_MS };

  const read = (name: string): unknown => readIn(dir, name);
  const write = (name: string, v: unknown) => writeIn(dir, name, v, o.log);

  // 다른 서버에서 받은 키 · 동의 · 평가는 이 서버로 가져가지 않는다.
  // 비운 내용은 start에서 쓴다: 하나만 도는지 보기 전에 물러날 core가 앞 core의 파일을 덮지 않게
  const saved = read(INSTALL_FILE) as Partial<Install> | null;
  let install: Install =
    saved?.url === url
      ? { url, key: typeof saved.key === "string" && saved.key ? saved.key : null, share: saved.share === true }
      : { url, key: null, share: false };
  if (saved?.url === url && typeof saved.limitedUntil === "number" && saved.limitedUntil > Date.now()) {
    install.limitedUntil = Math.min(saved.limitedUntil, new Date().setUTCHours(24, 0, 0, 0));
  }
  let timer: ReturnType<typeof setInterval> | null = null;
  let saveRetry: ReturnType<typeof setTimeout> | undefined;
  function saveInstall() {
    clearTimeout(saveRetry);
    if (!write(INSTALL_FILE, install) && timer) {
      // 쓰기가 복구되면 메모리에 받은 키를 그대로 저장한다.
      saveRetry = setTimeout(saveInstall, 60_000);
      saveRetry.unref?.();
    }
  }
  let installStale = saved?.url !== url;

  const box = read(OUTBOX_FILE) as { url?: unknown; items?: unknown } | null;
  const outbox: FeedbackReq[] =
    box?.url === url && Array.isArray(box.items) ? (box.items as FeedbackReq[]).slice(-OUTBOX_MAX) : [];
  const saveOutbox = () => write(OUTBOX_FILE, { url, items: outbox });
  let outboxStale = box?.url !== url;

  const showShare = () =>
    o.store.change((s) => {
      s.cloud = { on: true, share: install.share };
    });
  showShare();

  const fail = (route: Route, why: SampleWhy) => {
    o.log(`[core] 클라우드 ${route} ${why}`);
    return new CloudFail(why);
  };

  // 한 번의 요청. 마감까지 남은 시간만 기다리고 리디렉션은 따라가지 않는다
  async function call(route: Route, until: number, body?: unknown, key?: string): Promise<Response> {
    const left = until - Date.now();
    if (left <= 0) throw fail(route, "down");
    let res: Response;
    try {
      res = await o.fetch(`${url}/${route}${route === "reviews" ? "?v=2" : ""}`, {
        method: route === "library" ? "GET" : "POST",
        redirect: "error",
        signal: AbortSignal.timeout(left),
        headers: {
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw fail(route, "down");
    }
    o.log(`[core] 클라우드 ${route} ${res.status}`);
    return res;
  }

  // 본문 읽기도 같은 signal에 묶여 있어 시간이 넘으면 down이다
  async function json(route: Route, res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch (e) {
      throw fail(route, e instanceof SyntaxError ? "bad" : "down");
    }
  }

  let keyReq: Promise<string> | null = null;
  let generation = 0;
  async function newKey(until: number): Promise<string> {
    const activeGeneration = generation;
    const res = await call("installs", until);
    if (res.status === 429 && generation === activeGeneration) {
      // 서버의 IP 발급 한도는 UTC 날짜가 바뀌면 풀린다.
      const tomorrow = new Date();
      install.limitedUntil = tomorrow.setUTCHours(24, 0, 0, 0);
      saveInstall();
    }
    if (!res.ok) throw new CloudFail(whyOf(res.status));
    const key = ((await json("installs", res)) as Partial<InstallRes> | null)?.key;
    if (typeof key !== "string" || !key) throw fail("installs", "bad");
    if (generation !== activeGeneration) throw new CloudFail("down");
    install = { url: install.url, share: install.share, key };
    saveInstall();
    return key;
  }
  // 키가 없으면 받는다. 동시에 여럿이 필요해도 요청은 하나다
  function getKey(until: number): Promise<string> {
    if (install.key) return Promise.resolve(install.key);
    if (Date.now() < (install.limitedUntil ?? 0)) return Promise.reject(new CloudFail("limit"));
    keyReq ??= newKey(until).finally(() => {
      keyReq = null;
    });
    return within(keyReq, until);
  }
  function dropKey(key: string) {
    if (install.key !== key) return; // 다른 요청이 이미 버렸거나 새 키를 받았다
    install = { ...install, key: null };
    saveInstall();
  }

  // 키를 붙여 보낸다. 401이면 키를 버리고 새 키로 한 번만 다시 보낸다(서버 DB 초기화 등)
  async function authed(
    route: "drafts" | "revisions" | "reviews" | "feedback" | "skill-likes" | "guides",
    body: unknown,
    until: () => number,
  ): Promise<Response> {
    for (let again = false; ; again = true) {
      const key = await getKey(until());
      const res = await call(route, until(), body, key);
      if (res.status !== 401 || again) return res;
      dropKey(key);
    }
  }

  async function preset(route: "revisions" | "reviews", body: ReviseReq | ReviewReq, until: number) {
    const end = Math.min(until, Date.now() + 120_000);
    const down = "서버에 연결할 수 없어요. 잠시 뒤 다시 해 주세요";
    const limit = "오늘 첨삭 · 검토 한도에 걸렸어요. 내일 다시 해 주세요";
    const incomplete = "서버가 답을 끝내지 못했어요. 다시 해 주세요";
    let res: Response;
    try {
      res = await authed(route, body, () => end);
    } catch (e) {
      throw new Error(e instanceof CloudFail && e.why === "limit" ? limit : down, { cause: e });
    }
    if (!res.ok) throw new Error(res.status === 502 ? incomplete : res.status === 429 ? limit : down);
    try {
      const data = (await res.json()) as Record<string, unknown> | null;
      if (typeof data?.promptVersion !== "string") throw new SyntaxError();
      return { ...data, promptVersion: data.promptVersion };
    } catch (e) {
      throw new Error(e instanceof SyntaxError ? incomplete : down, {
        cause: e,
      });
    }
  }
  async function syncLibrary(until?: number): Promise<void> {
    try {
      const res = await call("library", until ?? Date.now() + ms.call);
      if (res.ok) o.library.offer(await json("library", res));
    } catch {
      // 저장본 · 기본본으로 버틴다
    }
  }

  async function sendSkillLikes(ids: string[]): Promise<SkillLikeCounts | null> {
    try {
      const visible = new Set(
        o.library
          .current()
          .skills.filter((s) => !s.state)
          .map((s) => s.id),
      );
      const selection = [...new Set(ids.filter((id) => visible.has(id)))];
      const until = Date.now() + Math.min(ms.call, 4_000);
      const res = await authed("skill-likes", selection, () => until);
      if (!res.ok) return null;
      const raw = await json("skill-likes", res);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const entries = Object.entries(raw);
      if (entries.some(([, n]) => !Number.isSafeInteger(n) || n < 0)) return null;
      return Object.fromEntries(entries.filter(([id]) => visible.has(id)));
    } catch {
      return null;
    }
  }

  let likesRequest: Promise<SkillLikeCounts | null> | null = null;
  let likesRevision = 0;
  function syncSkillLikes(ids: string[]): Promise<SkillLikeCounts | null> {
    const revision = ++likesRevision;
    // 이전 선택이 새 선택을 덮지 않게 순서대로 보낸다. 기다리는 동안 다시 바뀐 선택은 건너뛴다.
    const request = likesRequest
      ? likesRequest.then(() => (revision === likesRevision ? sendSkillLikes(ids) : null))
      : sendSkillLikes(ids);
    likesRequest = request;
    return request.finally(() => {
      if (likesRequest === request) likesRequest = null;
    });
  }

  // 앞에서부터 보낸다. 성공 · 400 · 404면 빼고, 그 밖이면 거기서 멈추고 남긴다
  async function drain(): Promise<void> {
    while (outbox.length) {
      const item = outbox[0]!;
      let res: Response;
      try {
        // 평가 쪽은 키 받기 · 보내기마다 CALL_MS를 새로 준다
        res = await authed("feedback", item, () => Date.now() + ms.call);
      } catch {
        return;
      }
      if (!res.ok && res.status !== 400 && res.status !== 404) return;
      // 보내는 사이 OUTBOX_MAX를 넘어 이미 빠졌을 수 있다
      const i = outbox.indexOf(item);
      if (i >= 0) outbox.splice(i, 1);
      saveOutbox();
    }
  }
  let flushing: Promise<void> | null = null;
  function flush(): Promise<void> {
    flushing ??= drain().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  let installRetry: ReturnType<typeof setTimeout> | undefined;
  async function registerInstall(activeGeneration: number): Promise<void> {
    if (install.key) return;
    try {
      await getKey(Date.now() + ms.call);
    } catch {
      if (activeGeneration !== generation) return;
      const delay =
        install.limitedUntil && install.limitedUntil > Date.now() ? install.limitedUntil - Date.now() : 60_000;
      installRetry = setTimeout(() => void registerInstall(activeGeneration), delay);
      installRetry.unref?.();
    }
  }

  return {
    on: true,
    start() {
      if (timer) return;
      if (installStale) {
        // 이전 서버에서 고른 비공개 지침을 새로운 서버로 보내지 않는다.
        if (o.store.get().defaultGuide)
          o.store.change((s) => {
            delete s.defaultGuide;
          });
        saveInstall();
      }
      if (outboxStale) saveOutbox();
      installStale = outboxStale = false;
      const tick = () => {
        void syncLibrary();
        void flush();
      };
      void registerInstall(generation);
      tick();
      timer = setInterval(tick, LIBRARY_EVERY_MS);
      timer.unref?.(); // 이 타이머 때문에 core가 끝나지 못하면 안 된다
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      generation++;
      clearTimeout(installRetry);
      clearTimeout(saveRetry);
    },
    syncLibrary,
    syncSkillLikes,
    async guideLibrary(command) {
      const until = Date.now() + ms.call;
      let res: Response;
      try {
        res = await authed("guides", command, () => until);
      } catch {
        throw new Error("지침 서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.");
      }
      if (res.status === 409)
        throw new Error("원본이나 대상 지침이 변경됐어요. 보관함을 다시 열고 내용을 확인해 주세요.");
      if (res.status === 404) throw new Error("지침을 찾을 수 없거나 서버에서 지침 공유를 지원하지 않아요.");
      if (!res.ok) throw new Error("지침 요청을 처리하지 못했어요. 다시 시도해 주세요.");
      const data = await json("guides", res);
      if (!isGuideShelf(data)) throw new Error("지침 보관함 응답을 확인할 수 없어요.");
      return data;
    },
    async revise(req, until) {
      const data = await preset("revisions", req, until);
      if (!("revision" in data) || !data.revision) throw new Error("서버가 답을 끝내지 못했어요. 다시 해 주세요");
      return { promptVersion: data.promptVersion, revision: data.revision };
    },
    async review(req, until) {
      const data = await preset("reviews", req, until);
      const { errors, suggestions } = data as { errors?: unknown; suggestions?: unknown };
      if (!Array.isArray(errors) || !Array.isArray(suggestions))
        throw new Error("서버가 답을 끝내지 못했어요. 다시 해 주세요");
      return { promptVersion: data.promptVersion, errors: reviewItems(errors), suggestions: reviewItems(suggestions) };
    },
    async draft(req, until) {
      const end = Math.min(until, Date.now() + ms.draft);
      // 지원하는 앱만 사용자 정의 과정을 요청한다.
      const body: DraftReq = {
        purpose: req.purpose,
        size: req.size,
        log: req.log,
        consent: req.consent,
        defaultGuide: req.defaultGuide,
        ...(req.customStages === true && { customStages: true }),
        ...(req.models?.length && { models: req.models }),
      };
      const res = await authed("drafts", body, () => end);
      if (!res.ok) throw new CloudFail(whyOf(res.status));
      const data = await json("drafts", res);
      if (!isDraftRes(data)) throw fail("drafts", "bad");
      return data;
    },
    feedback(req) {
      outbox.push(req);
      if (outbox.length > OUTBOX_MAX) outbox.splice(0, outbox.length - OUTBOX_MAX);
      saveOutbox();
      void flush();
    },
    flush,
    share: () => install.share,
    setShare(on) {
      install = { ...install, share: on };
      saveInstall();
      showShare();
    },
  };
}
