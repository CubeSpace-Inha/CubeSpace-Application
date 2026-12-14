// 실물 패드 프로그램: USB 시리얼 ↔ core(pipe "pad"). pad-sim 자리를 대신한다.
// 쓰기: pnpm pad [--port <경로>] [--record <파일>] [--replay <파일>] [--config <파일>]
import { appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type { Server } from "node:net";
import { keepAlive, listen, pipePath, type Conn } from "../../../packages/protocol/src/pipe";
import type { CoreToPad } from "../../../packages/protocol/src/pad";
import { DEFAULT_CONFIG_PATH, loadConfig } from "./config";
import type { Out } from "./identity";
import { out, parseLine } from "./lines";
import { createEcho } from "./echo";
import { createRunner } from "./runner";
import { claimSingleInstance } from "./singleInstance";
import { createPinger, createPortWatch, nextPort, type SessionEnd } from "./watch";

const RETRY_MS = 1000;
const WATCH_MS = 250;
const MAX_FIRMWARE = 1_310_720; // 큐브 앱 파티션 크기. 이보다 큰 파일은 읽지 않는다

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const config = loadConfig(arg("config") ?? DEFAULT_CONFIG_PATH);
const recordPath = arg("record");
const replayPath = arg("replay");
if (recordPath) writeFileSync(recordPath, "");

let write: (line: string) => void = () => {}; // 열린 포트에 쓴다. 닫혀 있으면 버린다
let server: Server | null = null;
const conns = new Set<Conn>();
const pingDue = createPinger();
const echo = createEcho(); // USB 왕복 재기(설정 > 테스트)

// 올릴 파일 경로는 사용자 설정에서 온다: 보통 파일만, 크기가 맞을 때만 읽는다(내용은 otaQueue가 core가 검사한 빌드의 sha256과 맞는지 다시 본다)
function readFirmware(path: string): Uint8Array {
  const st = statSync(path);
  if (!st.isFile() || st.size > MAX_FIRMWARE) throw new Error("펌웨어 파일이 아님");
  return readFileSync(path);
}

const toCore = (type: string, payload: unknown) => conns.forEach((c) => c.send(type, payload));
const runner = createRunner(
  (o: Out) => {
    if (o.to === "pad") write(o.line);
    else if (o.type === "sync") toCore("sync", { cubes: runner.cubes() });
    else toCore(o.type, o.payload);
  },
  config.tracker,
  () => {
    // 패드만 다시 켜졌다: core가 "패드 끊김"을 보고 hello부터 다시 하도록 pipe를 닫았다 연다
    closePipe();
    openPipeSoon();
  },
  readFirmware,
);

// core가 붙으면 hello + sync + 아는 해시. core의 요청은 받았다고만 답한다(pad-sim과 같다)
function onCore(c: Conn) {
  conns.add(c);
  write(out.ping()); // 앱이 붙었다: 패드가 곧바로 명령을 받게(첫 주기까지 기다리지 않는다)
  c.onClose(() => {
    conns.delete(c);
    // 앞 core의 그림 요청은 버린다: 다시 붙는 core가 모두 다시 보낸다
    if (!conns.size) {
      runner.coreLost();
      runner.sensors(false); // 테스트 화면이 사라졌다
    }
  });
  keepAlive(c, () => c.close());
  c.onMessage((e) => {
    const m = e as CoreToPad;
    if (m.type === "led") runner.led(m.payload);
    else if (m.type === "padFrame") runner.padFrame(m.payload.cells);
    else if (m.type === "padBright") runner.bright(m.payload.pct);
    else if (m.type === "cubeBright") runner.cubeBright(m.payload.step);
    else if (m.type === "sensors") runner.sensors(m.payload.on);
    else if (m.type === "rescan") runner.rescan();
    else if (m.type === "find") runner.find(m.payload.cubeId, m.payload.glyph);
    else if (m.type === "error") runner.error(m.payload.cubeId, m.payload.on);
    else if (m.type === "pic") runner.pic(m.payload);
    else if (m.type === "picClear") runner.picClear(m.payload);
    else if (m.type === "otaStart") runner.otaStart(m.payload);
    else if (m.type === "otaCancel") runner.otaCancel(m.payload);
    if (e.id) c.reply(e.id, { ok: true, value: null });
  });
  const info = runner.info();
  c.send("hello", { role: "pad", padId: info?.padId ?? "usb", fw: info?.fw ?? "?" });
  c.send("sync", { cubes: runner.cubes() });
  for (const v of runner.versions()) c.send("version", v); // 앞 연결 때 온 V 줄
}

// 패드가 H로 자기를 밝힌 뒤에야 pipe를 연다: hello에 padId·fw가 실려야 해서
async function openPipe() {
  if (!server) server = await listen(pipePath("pad"), onCore);
}
// 열기에 실패하면 1 s 뒤 다시(이미 열려 있으면 그대로)
function openPipeSoon() {
  openPipe().catch((e: Error) => {
    console.error(`pad pipe를 못 엶: ${e.message}`);
    setTimeout(openPipeSoon, RETRY_MS);
  });
}
function closePipe() {
  for (const c of [...conns]) c.close();
  conns.clear();
  server?.close();
  server = null;
}

function feed(ms: number, line: string) {
  const wasUp = runner.info() !== null;
  runner.line(ms, line);
  if (!wasUp && runner.info()) openPipeSoon();
}

// VID가 맞는 포트 모두. 큐브도 같은 칩이라 USB로 꽂혀 있으면 함께 나온다
async function listPorts(): Promise<string[]> {
  const given = arg("port");
  if (given) return [given];
  const { SerialPort } = await import("serialport");
  const list = await SerialPort.list();
  return list.filter((p) => p.vendorId?.toLowerCase() === config.vendorId.toLowerCase()).map((p) => p.path);
}

// 포트 하나를 연 동안 기다렸다가, 끝난 까닭을 돌려준다. 2 s 안에 H가 없으면 패드가 아니고, H 뒤 F가 2 s 끊기면 다시 연다
async function session(path: string): Promise<SessionEnd> {
  const { SerialPort, ReadlineParser } = await import("serialport");
  const t0 = Date.now();
  const watch = createPortWatch(t0);
  let end: SessionEnd = "closed";
  let timer: NodeJS.Timeout | undefined;
  await new Promise<void>((resolve) => {
    const port = new SerialPort({ path, baudRate: 115200 }, (err) => {
      if (err) {
        console.error(`포트를 못 엶: ${err.message}`);
        resolve();
        return;
      }
      write = (line) => port.write(line);
      write(out.hello());
      write(out.ping()); // 패드의 앱 감시를 켠다: 그 뒤 앱이 5 s 안에 안 붙으면 패드가 큐브 인식을 푼다
      console.log(`포트 열림: ${path}`);
      timer = setInterval(() => {
        if (pingDue(Date.now(), conns.size > 0)) write(out.ping());
        const n = conns.size > 0 ? echo.due(performance.now()) : null;
        if (n !== null) write(out.echo(n));
        runner.tick(Date.now()); // 그림 G · 펌웨어 올리기 기다림 시간
        const v = watch.check(Date.now());
        if (v === "hello") write(out.hello());
        if (v !== "notPad" && v !== "stale") return;
        end = v;
        console.error(v === "notPad" ? `패드가 아님(H 없음): ${path}` : `F 줄이 끊김: ${path} 다시 엶`);
        port.close();
      }, WATCH_MS);
    });
    // 펌웨어가 줄 끝을 \n으로 보낸다(parseLine이 \r도 받는다)
    port.pipe(new ReadlineParser({ delimiter: "\n" })).on("data", (line: string) => {
      const ms = Date.now() - t0;
      if (recordPath) appendFileSync(recordPath, `${ms}\t${line.replace(/\r$/, "")}\n`);
      const parsed = parseLine(line);
      watch.line(parsed?.k, Date.now());
      if (parsed?.k === "P") {
        const rtt = echo.got(parsed.n, performance.now());
        if (rtt !== null) toCore("stats", { usbRttMs: Math.round(rtt * 10) / 10 });
      }
      feed(ms, line);
    });
    port.on("close", resolve);
    port.on("error", () => {}); // 뒤따르는 close에서 처리한다
  });
  clearInterval(timer);
  write = () => {};
  return end;
}

async function replay(path: string) {
  let prev = 0;
  for (const row of readFileSync(path, "utf8").split("\n")) {
    const tab = row.indexOf("\t");
    if (tab < 0) continue;
    const ms = Number(row.slice(0, tab));
    await new Promise((r) => setTimeout(r, Math.max(0, ms - prev)));
    prev = ms;
    feed(ms, row.slice(tab + 1));
  }
  console.log("기록 끝. core 연결은 그대로 둔다(Ctrl+C로 끝냄)");
}

async function main() {
  if (replayPath) return replay(replayPath);
  // pnpm dev가 pad를 같이 켜므로 이미 도는 pad가 있으면 조용히 물러난다
  if (!(await claimSingleInstance())) {
    console.log("pnpm pad가 이미 실행 중이라 이 프로그램은 끝냅니다");
    process.exit(0);
  }
  let last: string | null = null;
  let end: SessionEnd | null = null;
  for (;;) {
    const path = nextPort(await listPorts(), last, end);
    if (path) {
      last = path;
      end = await session(path);
    } else console.error(`포트 없음(vendorId ${config.vendorId}). ${RETRY_MS / 1000} s 뒤 다시`);
    // 끊기면 core pipe를 닫아 core가 패드 없음을 알게 한다. 다시 붙어 H가 오면 pipe가 다시 열린다
    closePipe();
    runner.reset();
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
}

void main();
