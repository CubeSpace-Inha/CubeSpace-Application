// 개발용: 실물 패드에 장면 0 그림 둘을 올려 첫 줄 전송부터 G 수신까지의 시간을 잰다.
// 쓰기: pnpm --filter @cubespace/pad-usb probe -- --port <경로> --slot <1~6>
import { ReadlineParser, SerialPort } from "serialport";
import { createPicQueue } from "./picQueue";
import { out, parseLine } from "./lines";
import { probePics } from "./probePics";

const WAIT_MS = 30_000;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function die(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const path = arg("port");
const slot = Number(arg("slot"));
if (!path || !Number.isInteger(slot) || slot < 1 || slot > 6) die("쓰기: probe --port <경로> --slot <1~6>");

const t0 = Date.now();
const ms = () => Date.now() - t0;

const pics = probePics();
let idx = -1; // 지금 올리는 그림
let sentAt = 0;
let cubeUp = false;
let deadline = Date.now() + WAIT_MS;
let what = `C,${slot},up 줄(큐브 ${slot} 인식)`;

const port = new SerialPort({ path, baudRate: 115200 }, (err) => {
  if (err) die(`포트를 못 엶: ${err.message}`);
  port.write(out.hello());
  port.write(out.ping());
  console.log(`포트 열림: ${path}. 큐브 ${slot} 인식을 기다림`);
});
port.on("error", (e) => die(`포트 오류: ${e.message}`));

const queue = createPicQueue({
  // 첫 줄을 보낸 시각만 남긴다(다시 보내기는 다음 그림 전에 sentAt을 0으로 돌려 따로 잰다)
  toPad(line) {
    if (sentAt === 0) sentAt = ms();
    port.write(line);
  },
  toCore(r) {
    const got = ms();
    const { name } = pics[idx]!;
    console.log(`${name}: 첫 줄 ${sentAt} ms, G ${got} ms, 걸린 시간 ${got - sentAt} ms (결과 번호 ${r.code})`);
    if (r.code !== 0) die("그림 올리기가 실패했다");
    next();
  },
  slotFor: () => slot,
  heading: () => 0,
  ledLine: () => undefined,
  timeoutMs: WAIT_MS,
});

function next() {
  idx++;
  if (idx >= pics.length) {
    port.close();
    process.exit(0);
  }
  sentAt = 0;
  deadline = Date.now() + WAIT_MS;
  what = `그림 "${pics[idx]!.name}"의 G 줄`;
  queue.pic({ cubeId: "probe", scene: 0, pic: pics[idx]!.pic });
}

port.pipe(new ReadlineParser({ delimiter: "\n" })).on("data", (line: string) => {
  const l = parseLine(line);
  if (l?.k === "C" && l.slot === slot && l.up && !cubeUp) {
    cubeUp = true;
    console.log(`큐브 ${slot} 인식 ${ms()} ms. 그림 올리기 시작`);
    next();
  } else if (l?.k === "G" && l.slot === slot) queue.result(l.slot, l.scene, l.code);
});

setInterval(() => {
  port.write(out.ping()); // 패드는 앱 ping이 5 s 끊기면 큐브 인식을 푼다
  queue.tick(Date.now());
  if (Date.now() > deadline) die(`${WAIT_MS / 1000} s 안에 ${what}이 오지 않았다`);
}, 1000);
