// 시험용 가짜 `codex app-server`(Node 내장 모듈만). 시험이 자식 프로세스로 띄우고 시계는 진짜다.
// 환경: FAKE_CODEX = 시나리오 JSON 파일, FAKE_CODEX_LOG = 받은 것을 한 줄씩 적을 파일. 둘 다 시험이 지어낸 값만 담는다.
// 시나리오: { account, login?: { ms, success, authUrl? }, models?, turns: [{ events: [[delayMs, method, params]], end, error? }],
//   die?: { afterTurnStart }, garbage?, mute?: string[], fail?: string[], linger? }.
//   k번째 turn/start(1부터)가 turns[k - 1]을 쓴다. mute의 메서드에는 답하지 않고, fail의 메서드에는 오류로 답한다.
//   linger면 stdin이 닫혀도 끝나지 않는다(닫기 뒤 죽이기 시험용. 그래도 10초 뒤에는 스스로 끝난다).
import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

if (process.argv[2] !== "app-server") process.exit(2);

const scn = process.env.FAKE_CODEX ? JSON.parse(readFileSync(process.env.FAKE_CODEX, "utf8")) : { turns: [] };
const log = (o) => {
  if (process.env.FAKE_CODEX_LOG) appendFileSync(process.env.FAKE_CODEX_LOG, JSON.stringify(o) + "\n");
};
// 첫 줄: 받은 환경 변수 이름과 설정 폴더, 그리고 시험이 자식이 남았는지 볼 번호
log({ env: { names: Object.keys(process.env).sort(), CODEX_HOME: process.env.CODEX_HOME }, pid: process.pid });

let account = scn.account ?? null;
let roots = [];
let threads = 0;
let turns = 0;
let asks = 0;
let current = null; // 도는 턴 { id, threadId, stopped }
let loginTimer;
let garbage = Boolean(scn.garbage);
const asked = new Map(); // 서버가 보낸 물음 id → { method, done }

const write = (m) => {
  if (garbage) {
    garbage = false;
    process.stdout.write("fake codex: warming up\n");
  }
  process.stdout.write(JSON.stringify(m) + "\n");
};
const note = (method, params) => write({ method, params });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function skills() {
  const out = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) {
      const file = join(root, name, "SKILL.md");
      if (!existsSync(file)) continue;
      const head = readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
      const field = (k) => head.match(new RegExp(`^${k}:\\s*(.*)$`, "m"))?.[1].trim() ?? "";
      out.push({
        name: field("name") || name,
        description: field("description"),
        path: realpathSync(file),
        enabled: true,
        scope: "user",
      });
    }
  }
  return out;
}

const handlers = {
  initialize: () => ({ userAgent: "fake-codex" }),
  "account/read": () => ({ account }),
  "account/login/start": () => {
    const login = scn.login;
    if (login)
      loginTimer = setTimeout(() => {
        if (login.success) account = { type: "chatgpt", email: "x@example.test", planType: "plus" };
        note("account/login/completed", {
          loginId: "L1",
          success: login.success,
          error: login.success ? null : "login failed",
        });
      }, login.ms);
    return { type: "chatgpt", authUrl: login?.authUrl ?? "https://example.test/login", loginId: "L1" };
  },
  "account/login/cancel": () => {
    clearTimeout(loginTimer);
    return {};
  },
  "account/logout": () => {
    account = null;
    return {};
  },
  "model/list": () => ({ data: scn.models ?? [] }),
  "skills/extraRoots/set": (p) => {
    roots = p?.extraRoots ?? [];
    return {};
  },
  "skills/list": (p) => ({ data: (p?.cwds ?? [""]).map((cwd) => ({ cwd, skills: skills(), errors: [] })) }),
  "thread/start": () => ({ thread: { id: `T${++threads}` } }),
};

function ask(method, params) {
  const id = `S${++asks}`;
  return new Promise((done) => {
    asked.set(id, { method, done });
    write({ id, method, params });
  });
}

const ended = (turn, status, error = null) =>
  note("turn/completed", { threadId: turn.threadId, turn: { id: turn.id, status, error } });

async function startTurn(id, params) {
  const n = ++turns;
  if (scn.die?.afterTurnStart === n) process.exit(1);
  const turn = { id: `U${n}`, threadId: params?.threadId, stopped: false };
  current = turn;
  write({ id, result: { turn: { id: turn.id } } });
  const plan = scn.turns?.[n - 1] ?? { events: [], end: "completed" };
  for (const [ms, method, p] of plan.events) {
    await sleep(ms);
    if (turn.stopped) return;
    // 승인 물음은 요청으로 보내고 답이 올 때까지 다음 사건을 미룬다
    if (method.endsWith("/requestApproval")) await ask(method, p);
    else note(method, p);
  }
  if (turn.stopped || plan.end === "hang") return;
  current = null;
  ended(turn, plan.end, plan.end === "failed" ? { message: plan.error ?? "turn failed" } : null);
}

function interrupt(id) {
  const turn = current;
  write({ id, result: {} });
  if (!turn) return;
  turn.stopped = true;
  current = null;
  ended(turn, "interrupted");
}

function onRequest(id, method, params) {
  if (scn.mute?.includes(method)) return;
  if (scn.fail?.includes(method)) return write({ id, error: { code: -32000, message: `failed: ${method}` } });
  if (method === "turn/start") return void startTurn(id, params);
  if (method === "turn/interrupt") return interrupt(id);
  const h = handlers[method];
  if (!h) return write({ id, error: { code: -32601, message: `unknown method: ${method}` } });
  write({ id, result: h(params) });
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (typeof m.method !== "string") {
    // 서버가 보낸 물음의 답
    const a = asked.get(m.id);
    if (!a) return;
    asked.delete(m.id);
    log({ reply: a.method, result: m.result, error: m.error });
    a.done();
    return;
  }
  log({ method: m.method, params: m.params });
  if (m.id !== undefined) onRequest(m.id, m.method, m.params);
});
rl.on("close", () => {
  if (!scn.linger) process.exit(0);
  setTimeout(() => process.exit(0), 10_000);
});
