import { frameAt, PAD_H, PAD_W, type DialLevel, type PadCube, type Xy } from "@cubespace/protocol";
import type { SimApi, SimState } from "../preload";
import { MOVE_MS, throttle, toMm } from "./geom";

// 시뮬레이터 화면. 시안 simFrame의 시뮬레이션 화면(기울어진 패드 · 큐브 끌어 놓기 · PC 모니터 흉내 · 기록)을 옮겼다.
// 큐브 자리 · 연결 · 배터리와 가짜 창은 main이 미는 상태를 그리고, 조작은 window.sim으로 보낸다.

declare global {
  interface Window {
    sim: SimApi;
  }
}

const sim = window.sim;
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const COLORS = ["#7c5cff", "#12b5d6", "#f0457a", "#ff8a1f", "#22c55e", "#eab308"]; // 앱의 큐브 A~F 색
const NAMES = "ABCDEF";
// 큐브 다이얼 단계 버튼(실물은 놓은 방향에서 돌려 둔 정도). 0이 확정
const DIAL: DialLevel[] = [-2, -1, 0, 1, 2];
const TAPS = [1, 2, 3] as const; // 한 번 · 두 번 · 세 번 두드림
const S = 48;
// 창 더하기에서 고르는 실행 파일(core apps.ts 표에 있는 이름)
const EXES = [
  "notepad.exe",
  "mspaint.exe",
  "code.exe",
  "msedge.exe",
  "chrome.exe",
  "explorer.exe",
  "windowsterminal.exe",
  "slack.exe",
  "notion.exe",
  "excel.exe",
];
const pad = $("#pad");

type Cube = {
  id: string;
  i: number;
  el: HTMLElement;
  body: HTMLElement;
  pic: HTMLCanvasElement;
  row: HTMLElement;
  up: boolean;
  placed: boolean;
  nx: number;
  ny: number;
  x: number;
  y: number;
  send: (xy: Xy | null) => void;
};
let cubes: Cube[] = [];
let st: SimState | null = null;
let drag: { c: Cube; ox: number; oy: number; sx: number; sy: number; moved: boolean; lx: number; tilt: number } | null =
  null;

/* 큐브 옆면: 얇은 층을 쌓아 둥근 두께를 만든다 */
const CUBE_LAYERS = [...Array(10)]
  .map(
    (_, k) => `<i class="ly" style="transform:translateZ(${k * 1.5}px);background:hsl(222 13% ${8 + k * 1.7}%)"></i>`,
  )
  .join("");
/* 패드 슬랩 두께 */
for (let k = 0; k < 12; k++) {
  const t = document.createElement("i");
  t.className = "th";
  t.style.transform = `translateZ(${-(k + 1) * 2}px)`;
  t.style.background = `hsl(222 14% ${22 - k * 1.6}%)`;
  pad.prepend(t);
}

// 상태로 처음 받은 큐브 6개를 그린다: 패드 위 큐브, 받침, 조작 줄
function makeCubes(list: PadCube[]) {
  $("#tray").innerHTML = list
    .map((_, i) => `<div class="slot num" id="slot${i}"><div></div>${NAMES[i]}</div>`)
    .join("");
  cubes = list.map((p, i) => {
    const n = NAMES[i]!;
    const el = document.createElement("div");
    el.className = "cube";
    el.style.setProperty("--c", COLORS[i]!);
    el.innerHTML = `<div class="tilt"><i class="hit"></i><div class="gsh"></div><div class="body">${CUBE_LAYERS}<div class="top"><b>${n}</b><canvas class="pic" width="8" height="8" hidden></canvas></div></div></div>`;
    $("#cubes").append(el);
    const row = document.createElement("li");
    row.style.setProperty("--c", COLORS[i]!);
    row.innerHTML = `<span class="tok">${n}</span><span class="nm"><b>큐브 ${n}</b><small>${esc(p.id)}</small></span>
      <button type="button" class="tg" role="switch" data-a="link" aria-label="큐브 ${n} 켜기"></button>
      <input class="tx num" type="number" min="0" max="100" aria-label="큐브 ${n} 배터리(%)" />
      <small>도크</small><button type="button" class="tg" role="switch" data-a="dock" aria-label="큐브 ${n} 도크"></button>
      <div class="turn"><button type="button" class="mbtn" data-a="lift">살짝 들기</button>${DIAL.map((l) => `<button type="button" class="mbtn num" data-a="dial" data-l="${l}" aria-label="큐브 ${n} 다이얼 ${l}">${l > 0 ? "+" : l < 0 ? "−" : ""}${Math.abs(l)}</button>`).join("")}</div>
      <div class="turn">${TAPS.map((k) => `<button type="button" class="mbtn" data-a="tap" data-n="${k}" aria-label="큐브 ${n} ${k}번 두드림">두드림 ${k}</button>`).join("")}
        <small>저전압</small><button type="button" class="tg" role="switch" data-a="lowVolt" aria-label="큐브 ${n} 저전압"></button>
        <small>잠듦</small><button type="button" class="tg" role="switch" data-a="asleep" aria-label="큐브 ${n} 잠듦"></button></div>`;
    $("#cubeRows").append(row);
    const c: Cube = {
      id: p.id,
      i,
      el,
      body: el.querySelector<HTMLElement>(".body")!,
      pic: el.querySelector<HTMLCanvasElement>(".pic")!,
      row,
      up: true,
      placed: false,
      nx: 0.5,
      ny: 0.5,
      x: 0,
      y: 0,
      send: throttle((xy: Xy | null) => void sim.cube(p.id, xy), MOVE_MS),
    };
    el.addEventListener("pointerdown", (e) => down(e, c));
    row.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset["a"];
      if (a === "link") void sim.link(c.id, c.up ? "down" : "up");
      if (a === "dock") void sim.dock(c.id, !st?.cubes[c.i]?.docked);
      if (a === "lift") {
        // 다시 놓기는 같은 자리에 cube를 다시 보내 3초 타이머를 지운다. 살짝 들었는지는 가상 패드의 상태를 따른다
        const p = st?.cubes[c.i];
        if (!p?.xy) return;
        void (p.lifted ? sim.cube(c.id, p.xy) : sim.lift(c.id));
      }
      if (a === "dial")
        void sim.dial(
          c.id,
          Number((e.target as HTMLElement).closest<HTMLElement>("[data-l]")!.dataset["l"]) as DialLevel,
        );
      if (a === "tap")
        void sim.tap(
          c.id,
          Number((e.target as HTMLElement).closest<HTMLElement>("[data-n]")!.dataset["n"]) as 1 | 2 | 3,
        );
      if (a === "lowVolt") void sim.lowVolt(c.id, !st?.cubes[c.i]?.lowVolt);
      if (a === "asleep") void sim.asleep(c.id, !st?.cubes[c.i]?.asleep);
    });
    row.querySelector("input")!.addEventListener("change", (e) => {
      const input = e.target as HTMLInputElement;
      if (Number.isNaN(input.valueAsNumber)) return;
      const pct = clamp(Math.round(input.valueAsNumber), 0, 100);
      input.value = String(pct);
      void sim.battery(c.id, pct);
    });
    return c;
  });
}

/* 기울어진 패드 면 ↔ 화면 좌표: 네 모서리로 원근 변환(호모그래피)을 구한다 */
let H: number[] = [];
let Hi: number[] = [];
let k0 = 1;
function calibrate() {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = [...pad.querySelectorAll(".cm")].map((e) => {
    const r = e.getBoundingClientRect();
    return [r.left, r.top];
  }) as [number, number][];
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dx3 = x0 - x1 + x2 - x3,
    dy1 = y1 - y2,
    dy2 = y3 - y2,
    dy3 = y0 - y1 + y2 - y3,
    den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den,
    h = (dx1 * dy3 - dx3 * dy1) / den;
  H = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
  const [a, b, c, d, e, f, gg, hh, i] = H as [number, number, number, number, number, number, number, number, number];
  Hi = [
    e * i - f * hh,
    -(b * i - c * hh),
    b * f - c * e,
    -(d * i - f * gg),
    a * i - c * gg,
    -(a * f - c * d),
    d * hh - e * gg,
    -(a * hh - b * gg),
    a * e - b * d,
  ];
  k0 = scaleAt(0.5, 0.5);
}
const project = (u: number, v: number): Xy => {
  const w = H[6]! * u + H[7]! * v + 1;
  return [(H[0]! * u + H[1]! * v + H[2]!) / w, (H[3]! * u + H[4]! * v + H[5]!) / w];
};
const unproject = (x: number, y: number): Xy => {
  const w = Hi[6]! * x + Hi[7]! * y + Hi[8]!;
  return [(Hi[0]! * x + Hi[1]! * y + Hi[2]!) / w, (Hi[3]! * x + Hi[4]! * y + Hi[5]!) / w];
};
/* 큐브 한 변 = 패드 가로의 14.5%. 패드가 커지면 큐브도 같은 비율로 커진다 */
function scaleAt(u: number, v: number) {
  const W = pad.offsetWidth,
    Hh = pad.offsetHeight,
    a = project(u - 0.02, v),
    b = project(u + 0.02, v),
    c = project(u, v - 0.02),
    d = project(u, v + 0.02);
  return (
    Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]) / (0.04 * W), Math.hypot(d[0] - c[0], d[1] - c[1]) / (0.04 * Hh)) *
    ((W * 0.145) / S)
  );
}
function home(c: Cube): Xy {
  const el = $(`#slot${c.i}`)?.firstElementChild;
  if (!el) return [c.x, c.y];
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}
function put(c: Cube, x: number, y: number) {
  c.x = x;
  c.y = y;
  const [u, v] = unproject(x, y),
    near = u > -0.15 && u < 1.15 && v > -0.2 && v < 1.2;
  c.el.style.setProperty("--k", clamp(near ? scaleAt(u, v) : k0, 0.3, 6).toFixed(3));
  c.el.style.transform = `translate(${x - S / 2}px,${y - S / 2}px)`;
}
function park(c: Cube) {
  const [x, y] = c.placed ? project(c.nx, c.ny) : home(c);
  put(c, x, y);
}
function parkAll(instant: boolean) {
  if (!pad.offsetWidth) return;
  calibrate();
  if (instant) cubes.forEach((c) => (c.el.style.transition = "none"));
  cubes.forEach(park);
  if (instant)
    requestAnimationFrame(() => requestAnimationFrame(() => cubes.forEach((c) => (c.el.style.transition = ""))));
}

/* ───────── 드래그: 놓기 · 밀기 · 빼기 ───────── */
function down(e: PointerEvent, c: Cube) {
  // 무선이 꺼진 큐브와 꺼진 패드에서는 끌지 않는다
  if (!c.up || !st?.padOn) return;
  e.preventDefault();
  calibrate();
  c.el.setPointerCapture(e.pointerId);
  drag = {
    c,
    ox: c.x - e.clientX,
    oy: c.y - e.clientY,
    sx: e.clientX,
    sy: e.clientY,
    moved: false,
    lx: e.clientX,
    tilt: 0,
  };
  c.el.classList.add("drag");
  $("#desk").style.setProperty("--wt", ".2s");
  c.el.onpointermove = move;
  c.el.onpointerup = up;
  c.el.onpointercancel = up;
}
function inPad(x: number, y: number) {
  const [u, v] = unproject(x, y);
  return u >= 0 && u <= 1 && v >= 0 && v <= 1;
}
// 지금 자리를 패드 mm로 잡아 보낸다. 밀기는 솎고, 마지막 자리는 꼭 간다
function toPad(c: Cube) {
  const [u, v] = unproject(c.x, c.y);
  const xy = toMm(u, v);
  c.nx = xy[0] / PAD_W;
  c.ny = xy[1] / PAD_H;
  c.send(xy);
}
function move(e: PointerEvent) {
  if (!drag) return;
  const { c } = drag;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
  const x = e.clientX + drag.ox,
    y = e.clientY + drag.oy;
  put(c, x, y);
  drag.tilt += (clamp((e.clientX - drag.lx) * 0.9, -14, 14) - drag.tilt) * 0.4;
  drag.lx = e.clientX;
  c.body.style.setProperty("--tilt", drag.tilt + "deg");
  const over = inPad(x, y);
  pad.classList.toggle("hot", over);
  pad.style.setProperty("--hot", COLORS[c.i]!);
  if (c.placed && over) toPad(c);
}
function up() {
  if (!drag) return;
  const { c, moved } = drag;
  drag = null;
  c.el.onpointermove = c.el.onpointerup = c.el.onpointercancel = null;
  c.el.classList.remove("drag");
  c.body.style.removeProperty("--tilt");
  pad.classList.remove("hot");
  $("#desk").style.removeProperty("--wt");
  if (!moved) return park(c);
  if (inPad(c.x, c.y)) {
    c.placed = true;
    toPad(c);
    park(c);
    settle(c);
    ripple(c);
  } else {
    const was = c.placed;
    c.placed = false;
    park(c);
    settle(c);
    if (was) c.send(null);
  }
}
function settle(c: Cube) {
  c.body.classList.remove("settle");
  void c.body.offsetWidth;
  c.body.classList.add("settle");
  setTimeout(() => c.body.classList.remove("settle"), 520);
}
function ripple(c: Cube) {
  const d = document.createElement("div");
  d.className = "ripple";
  d.style.cssText = `--c:${COLORS[c.i]};left:${c.nx * 100}%;top:${c.ny * 100}%`;
  $("#pad .surf").append(d);
  setTimeout(() => d.remove(), 900);
}
function box(el: HTMLElement, r: [number, number, number, number]) {
  el.style.left = r[0] * 100 + "%";
  el.style.top = r[1] * 100 + "%";
  el.style.width = r[2] * 100 + "%";
  el.style.height = r[3] * 100 + "%";
}

/* ───────── 상태 그리기 ───────── */
// 큐브 윗면에 지금 그림을 8 × 8로 그린다. 캐릭터 장면은 눈 상태를 몰라 그리지 않는다
function drawPics() {
  cubes.forEach((c, i) => {
    const live = st?.live[i] ?? null;
    c.pic.hidden = !live;
    c.el.classList.toggle("hasPic", !!live);
    if (!live) return;
    const f = live.pic.frames[frameAt(live.pic, Date.now() - live.at)]!;
    const g = c.pic.getContext("2d")!;
    g.clearRect(0, 0, 8, 8);
    f.px.forEach((v, k) => {
      if (!v) return;
      g.fillStyle = live.pic.palette[v - 1]!;
      g.fillRect(k % 8, Math.floor(k / 8), 1, 1);
    });
  });
}
setInterval(drawPics, 50);

function renderCubes(s: SimState) {
  s.cubes.forEach((p, i) => {
    const c = cubes[i]!;
    c.up = p.link === "up";
    c.el.classList.toggle("unlinked", !c.up);
    c.el.style.opacity = !s.padOn && c.placed ? ".45" : "";
    const tg = c.row.querySelector(".tg")!;
    tg.classList.toggle("on", c.up);
    tg.setAttribute("aria-checked", String(c.up));
    for (const [a, on] of [
      ["dock", !!p.docked],
      ["lowVolt", !!p.lowVolt],
      ["asleep", !!p.asleep],
    ] as const) {
      const t = c.row.querySelector(`[data-a="${a}"]`)!;
      t.classList.toggle("on", on);
      t.setAttribute("aria-checked", String(on));
    }
    const lb = c.row.querySelector<HTMLButtonElement>('[data-a="lift"]')!;
    lb.textContent = p.lifted ? "다시 놓기" : "살짝 들기";
    lb.disabled = !p.xy || !c.up;
    const finding = s.finding === c.id;
    c.el.classList.toggle("find", finding);
    c.row.classList.toggle("find", finding);
    c.el.classList.toggle("lifted", !!p.lifted);
    const input = c.row.querySelector("input")!;
    if (document.activeElement !== input) input.value = p.battPct === null ? "" : String(p.battPct);
    if (drag?.c === c) return;
    // 끌고 있지 않은 큐브는 가상 패드가 아는 자리로 옮긴다
    const placed = p.xy !== null;
    const nx = p.xy ? p.xy[0] / PAD_W : c.nx;
    const ny = p.xy ? p.xy[1] / PAD_H : c.ny;
    if (placed === c.placed && Math.abs(nx - c.nx) < 1e-3 && Math.abs(ny - c.ny) < 1e-3) return;
    Object.assign(c, { placed, nx, ny });
    if (H.length) park(c);
  });
}

// PC 모니터 흉내: 받은 배치의 사각형([x0, y0, x1, y1])마다 그 창의 이름 상자
const boxes = new Map<string, HTMLElement>();
function renderDesk(s: SimState) {
  const shown = new Set<string>();
  for (const it of s.win.layout) {
    const w = s.win.windows.find((x) => x.hwnd === it.hwnd);
    if (!w) continue;
    shown.add(it.hwnd);
    let el = boxes.get(it.hwnd);
    const fresh = !el;
    if (!el) {
      el = document.createElement("div");
      el.className = "ww";
      el.innerHTML = `<div class="win"><div class="tb"><s></s><s></s><s></s><span></span></div><div class="wb"></div></div>`;
      $("#wins").append(el);
      boxes.set(it.hwnd, el);
    }
    el.querySelector(".tb span")!.textContent = `${w.exe.replace(/\.exe$/i, "")} · ${w.title}`;
    const [x0, y0, x1, y1] = it.rect;
    box(el, [x0, y0, x1 - x0, y1 - y0]);
    el.classList.toggle("ghost", w.noResponse); // 응답 없는 창은 옮겨지지 않았다
    if (fresh) void el.offsetWidth; // 새 상자도 나타나는 움직임이 보이게
    el.classList.add("on");
  }
  for (const [hwnd, el] of boxes) {
    if (shown.has(hwnd)) continue;
    el.classList.remove("on");
    if (!s.win.windows.some((w) => w.hwnd === hwnd)) {
      el.remove();
      boxes.delete(hwnd);
    }
  }
  $("#empty").classList.toggle("hide", shown.size > 0);
}

let lastWins = "";
function renderWinList(s: SimState) {
  $("#winOn").classList.toggle("on", s.win.enabled);
  $("#winOn").setAttribute("aria-checked", String(s.win.enabled));
  $("#winN").textContent = `${s.win.windows.length}개`;
  const json = JSON.stringify(s.win.windows);
  if (json === lastWins) return; // 큐브를 미는 동안 20 Hz로 오는 상태에도 스위치 포커스가 남게 바뀔 때만 다시 그린다
  lastWins = json;
  $("#winList").innerHTML = s.win.windows
    .map((w) => {
      const n = esc(w.exe.replace(/\.exe$/i, ""));
      const tags =
        (w.elevated ? `<span class="bdg">관리자</span>` : "") + (w.minimized ? `<span class="bdg">최소화</span>` : "");
      return `<li><span class="nm"><b>${n}</b><small>${esc(w.title)}</small></span>${tags}
        <small>응답 안 함</small><button type="button" class="tg${w.noResponse ? " on" : ""}" role="switch" aria-checked="${w.noResponse}" aria-label="${n} 응답 안 함" data-nr="${esc(w.hwnd)}"></button>
        <button type="button" class="mbtn" data-close="${esc(w.hwnd)}" aria-label="${n} 닫기">닫기</button></li>`;
    })
    .join("");
}

// 기록은 오래된 것부터 30줄. 새로 붙은 줄만 위에 더한다(이미 있는 줄이 다시 움직이지 않게)
let logged: string[] = [];
function renderLog(lines: string[]) {
  let fresh = lines.length;
  for (let k = 0; k < logged.length; k++) {
    const tail = logged.slice(k);
    if (tail.length <= lines.length && tail.every((l, j) => lines[j] === l)) {
      fresh = lines.length - tail.length;
      break;
    }
  }
  logged = lines;
  const ul = $("#log");
  for (const line of lines.slice(lines.length - fresh)) {
    const li = document.createElement("li");
    const dot = document.createElement("i");
    const c = cubes.find((x) => line.includes(x.id));
    if (c) dot.style.setProperty("--c", COLORS[c.i]!);
    const time = document.createElement("time");
    time.className = "num";
    time.textContent = line.slice(0, 8);
    li.append(dot, document.createTextNode(line.slice(9)), time);
    ul.prepend(li);
  }
  while (ul.children.length > lines.length) ul.lastChild!.remove();
}

function render(s: SimState) {
  st = s;
  if (!cubes.length) makeCubes(s.cubes);
  renderCubes(s);
  drawPics();
  pad.classList.toggle("disc", !s.padOn);
  $("#padBtn").textContent = s.padOn ? "패드 끊기" : "다시 연결";
  $("#pill").classList.toggle("off", !s.padOn);
  $("#pill").classList.toggle("wait", s.padOn && !s.coreConnected);
  $("#pillT").textContent = !s.padOn ? "패드 꺼짐" : s.coreConnected ? "앱 연결됨" : "앱 기다리는 중";
  $("#dockPwr").classList.toggle("on", s.dockPower);
  $("#dockPwr").setAttribute("aria-checked", String(s.dockPower));
  renderDesk(s);
  renderWinList(s);
  renderLog(s.log);
}

/* ───────── 시작 ───────── */
$<HTMLSelectElement>("#exe").innerHTML = EXES.map((x) => `<option>${x}</option>`).join("");
$("#padBtn").onclick = () => void sim.pad(!st?.padOn);
$("#sideBtn").onclick = () => void sim.padButton();
$("#dockPwr").onclick = () => void sim.dockPower(!st?.dockPower);
$("#winOn").onclick = () => void sim.winEnable(!st?.win.enabled);
$("#winAdd").onclick = () => void sim.winAdd($<HTMLSelectElement>("#exe").value);
$("#winList").onclick = (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-nr],[data-close]");
  const nr = t?.dataset["nr"];
  const close = t?.dataset["close"];
  if (nr) void sim.winNoResponse(nr, !st?.win.windows.find((w) => w.hwnd === nr)?.noResponse);
  if (close) void sim.winClose(close);
};
// 테마는 시스템 설정을 따른다
const dark = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (document.documentElement.dataset["theme"] = dark.matches ? "dark" : "light");
theme();
dark.addEventListener("change", theme);

sim.onState(render);
void sim.state().then(render);
addEventListener("resize", () => parkAll(true));
/* 카드가 올라오는 동안 큐브를 숨겼다가, 자리를 잡고 나타낸다 */
setTimeout(() => {
  parkAll(true);
  document.body.classList.add("ready");
}, 1000);
