// 실물 패드 프로그램: USB 시리얼 ↔ core(pipe "pad"). pad-sim 자리를 대신한다.
// 쓰기: pnpm pad [--port <경로>] [--record <파일>] [--replay <파일>] [--config <파일>]
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import type { Server } from "node:net";
import { keepAlive, listen, pipePath, type Conn } from "../../../packages/protocol/src/pipe";
import type { CoreToPad } from "../../../packages/protocol/src/pad";
import { DEFAULT_CONFIG_PATH, loadConfig } from "./config";
import type { Out } from "./identity";
import { createRunner } from "./runner";

const RETRY_MS = 1000;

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
);

// core가 붙으면 hello + sync. core의 요청은 받았다고만 답한다(pad-sim과 같다)
function onCore(c: Conn) {
  conns.add(c);
  c.onClose(() => conns.delete(c));
  keepAlive(c, () => c.close());
  c.onMessage((e) => {
    const m = e as CoreToPad;
    if (m.type === "led") runner.led(m.payload);
    else if (m.type === "padFrame") runner.padFrame(m.payload.cells);
    else if (m.type === "find") runner.find(m.payload.cubeId);
    else if (m.type === "error") runner.error(m.payload.cubeId, m.payload.on);
    if (e.id) c.reply(e.id, { ok: true, value: null });
  });
  const info = runner.info();
  c.send("hello", { role: "pad", padId: info?.padId ?? "usb", fw: info?.fw ?? "?" });
  c.send("sync", { cubes: runner.cubes() });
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

async function pickPort(): Promise<string | undefined> {
  const given = arg("port");
  if (given) return given;
  const { SerialPort } = await import("serialport");
  const list = await SerialPort.list();
  return list.find((p) => p.vendorId?.toLowerCase() === config.vendorId.toLowerCase())?.path;
}

// 포트 하나를 연 동안 기다렸다가, 닫히면 돌려준다
async function session(path: string) {
  const { SerialPort, ReadlineParser } = await import("serialport");
  const t0 = Date.now();
  await new Promise<void>((resolve) => {
    const port = new SerialPort({ path, baudRate: 115200 }, (err) => {
      if (err) {
        console.error(`포트를 못 엶: ${err.message}`);
        resolve();
        return;
      }
      write = (line) => port.write(line);
      write("hello\n");
      console.log(`패드 포트 열림: ${path}`);
    });
    // 펌웨어가 줄 끝을 \n으로 보낸다(parseLine이 \r도 받는다)
    port.pipe(new ReadlineParser({ delimiter: "\n" })).on("data", (line: string) => {
      const ms = Date.now() - t0;
      if (recordPath) appendFileSync(recordPath, `${ms}\t${line.replace(/\r$/, "")}\n`);
      feed(ms, line);
    });
    port.on("close", resolve);
    port.on("error", () => {}); // 뒤따르는 close에서 처리한다
  });
  write = () => {};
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
  for (;;) {
    const path = await pickPort();
    if (path) await session(path);
    else console.error(`포트 없음(vendorId ${config.vendorId}). ${RETRY_MS / 1000} s 뒤 다시`);
    // 끊기면 core pipe를 닫아 core가 패드 없음을 알게 한다. 다시 붙어 H가 오면 pipe가 다시 열린다
    closePipe();
    runner.reset();
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
}

void main();
