# LED 커스텀 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 캐릭터 장면 · 앱 · 프리셋의 큐브 LED를 편집기(칠하기 · 이미지 변환)로 바꾸고, 펌웨어 그림 기능으로 실물 큐브에 올린다.

**Architecture:** 그림 형식(`LedPic`)과 장면 표는 `packages/protocol`에 둔다. core가 저장하고 큐브마다 무엇을 올릴지 정해 pad 메시지(`pic` · `picClear`)로 보내면, pad-usb가 방향만큼 돌려 펌웨어 줄(`pic` · `Y` · `pice` · `picx`)로 나누고 `G` 결과를 돌려준다. 화면은 공용 편집기 하나를 LED 메뉴와 프리셋 칸에서 쓴다.

**Tech Stack:** TypeScript 6, React 19, Electron, Vitest 5, Node 22. 새 의존성 없음.

**Spec:** `docs/superpowers/specs/led-custom.md`(승인됨). 실행자는 이 계획과 함께 읽는다.

## Global Constraints

- 메시지 · 그림 형식은 `packages/protocol/src`에만 정의한다. 펌웨어(`CubeSpace-Firmware`)는 고치지 않는다.
- 그림 규칙(펌웨어 `pic.h`와 같음): 팔레트 1~15색(`#RRGGBB`), 장 1~16, 장 시간 1~65535 ms, 칸 64개(행 우선, 0 = 꺼짐, 1~팔레트 길이), 인코딩 최대 593바이트, CRC-16/CCITT-FALSE. 반복을 끈 그림은 마지막 장에서 멈춘다.
- 장면 번호는 펌웨어와 같고 바꾸지 않는다. 0은 "지금 그림"(앱 · 프리셋 아이콘), 저장 장면은 29개, 255는 "모두 지우기"에만 쓴다.
- 큐브는 `led` 명령을 받으면 장면 0을 지운다. 그림이 떠 있는 큐브에는 `led` 줄을 보내지 않는다.
- 캐릭터 장면은 회전하지 않는다. 장면 0만 pad-usb가 큐브 방향만큼 돌린다.
- `CubeSpaceApi`를 바꾸면 `packages/protocol/src/api.ts` · `apps/core/src/api.ts` · `apps/client/src/renderer/dev/fakeApi.ts` · `apps/client/src/preload/index.ts`의 `METHODS`를 같은 커밋에서 고친다.
- 주석은 한국어 한두 줄, 이유만. 컴포넌트 파일 하나에 컴포넌트 하나. 결과를 안 쓰는 Promise 앞에 `void`. 화면 테스트는 역할과 이름으로 찾는다.
- 커밋은 CONTRIBUTING 규칙(`feat: 명사형 제목`, 50자 이내, 꼬리 줄 없음). 브랜치 `feat/led-custom`, push하지 않는다.
- 태스크마다 끝에 루트 `pnpm check`가 통과해야 한다. 이 세션 sandbox에서는 `pnpm install`이 막히고 pipe 테스트가 `listen EPERM`으로 실패한다. 설치는 Sungwo가 하고, pipe 테스트 실패는 sandbox 탓인지 메시지로 확인해 보고한다.

## Review Focus

1. 그림이 떠 있는 큐브에서 찾기가 끝나거나 다시 붙을 때: `led`가 그림을 지우지 않고 그림이 다시 올라가야 한다. → Task 2
2. 그림 기능이 없는 옛 펌웨어 패드: 첫 그림이 두 번 시간 초과되면 "지원 안 함"으로 알리고 더 보내지 않아야 하며, LED · 창 배치는 그대로 돌아야 한다. → Task 2
3. 큐브가 꺼진 동안 장면을 기본으로 되돌리고 "모든 큐브에 다시 올리기"를 누른 뒤 큐브가 붙을 때: 옛 그림이 남지 않아야 한다(전부 지우기 뒤 올리기). → Task 5
4. 올리기가 실패한 장면: 같은 요청을 끝없이 되풀이하지 않아야 한다. → Task 5
5. `led` 칸이 없는 옛 `cubespace.json`, 손상된 그림이 섞인 파일, 옛 core의 snapshot: 켜지고 기본값으로 채워져야 한다. → Task 4

---

### Task 1: LED 그림 형식 · 장면 표 · pad 메시지 (모델: sonnet)

**Files:**

- Create: `packages/protocol/src/pic.ts`, `packages/protocol/src/scenes.ts`
- Create: `packages/protocol/fixtures/pad/pic.json`, `picClear.json`, `picResult.json`
- Modify: `packages/protocol/src/pad.ts`, `packages/protocol/src/index.ts`, `packages/protocol/test/fixtures.test.ts`(`TYPES.pad`에 세 이름)
- Test: `packages/protocol/test/pic.test.ts`

**Interfaces:**

- Produces:

```ts
// pic.ts
export type LedFrame = { ms: number; px: number[] }; // 64칸, 0 = 꺼짐, 1~palette.length
export type LedPic = { loop: boolean; palette: string[]; frames: LedFrame[] };
export const PIC_MAX = 593;
export const PIC_CODE = { ok: 0, badCrc: 1, badFormat: 2, storeFail: 3, cut: 4, gone: 9, timeout: 100, unsupported: 101 } as const; // 100 · 101은 앱이 붙인 번호
export function checkPic(p: unknown): p is LedPic;
export function encodePic(p: LedPic): Uint8Array;
export function decodePic(b: Uint8Array): LedPic | null; // pic.h 규칙에 안 맞으면 null
export function crc16(b: Uint8Array): number;
export function picKey(p: LedPic): number; // crc16(encodePic(p))
export function rotatePic(p: LedPic, deg: 0 | 90 | 180 | 270): LedPic;
export function frameAt(p: LedPic, elapsedMs: number): number; // 반복이면 전체 시간의 나머지로, 아니면 마지막 장에서 멈춤
// scenes.ts
export type SceneInfo = { scene: number; name: string; group: "연결" | "움직임" | "두드림" | "배터리" | "그 밖" };
export const LIVE_SCENE = 0;
export const ALL_SCENES = 255;
export const SCENES: SceneInfo[]; // 저장 장면 29개
export function isStoredScene(n: number): boolean;
// pad.ts
// CoreToPad에 추가
| Envelope<"pic", { cubeId: string; scene: number; pic: LedPic }>
| Envelope<"picClear", { cubeId: string; scene: number }> // scene 255 = 모두
// PadToCore에 추가
| Envelope<"picResult", { cubeId: string; scene: number; code: number }>
```

- [ ] **Step 1: 실패하는 테스트 작성** `packages/protocol/test/pic.test.ts`

```ts
// 펌웨어 host_test/test_pic.cpp의 make_pic과 같은 그림
const SAMPLE: LedPic = {
  loop: false,
  palette: ["#FF0000", "#102030"],
  frames: [
    { ms: 100, px: [1, ...Array(63).fill(0)] },
    { ms: 300, px: [...Array(63).fill(0), 2] },
  ],
};
it("crc16은 CCITT-FALSE: '123456789' → 0x29B1");
it("펌웨어 견본과 바이트가 같다"); // 길이 78, [1,0,2,2,255,0,0,0x10,0x20,0x30,100,0,0x2c,0x01,0x10, 0×62, 0x02]
it("decodePic(encodePic(x))는 x, loop면 flags 1");
it("decodePic은 버전 · 색 수 0/16 · 장 17 · 시간 0 · 팔레트 밖 칸 · 길이 불일치를 null로");
it("checkPic은 #RRGGBB가 아닌 색 · 64칸이 아닌 장을 거절하고, 15색 16장(593바이트)은 받는다");
it("rotatePic: 0도는 그대로, 90도면 칸 0이 칸 56으로, 90 뒤 270이면 제자리");
it("frameAt: SAMPLE은 0→0, 150→1, 1000→1(마지막 장에서 멈춤), loop면 450→0");
it("SCENES 번호는 정확히 1~6 · 8~14 · 22~26 · 30~35 · 40~44(29개), isStoredScene(0 · 7 · 255)은 false");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/protocol exec vitest run test/pic.test.ts` → FAIL(모듈 없음)
- [ ] **Step 3: 구현** — 위 시그니처대로. 바이트 모양은 설계 3장. `rotatePic(p, d)`는 pad-usb `rotateRows(rows, d)`와 같은 변환이다: 칸 (행 y, 열 x)를 (행 x, 열 7 − y)로 옮기는 것을 `(360 − d) / 90 % 4`번 한다. 장면 이름은 설계 3장 그대로.
- [ ] **Step 4: 견본 · 확인** — 세 JSON 견본(`v: 1`, `ts`, 위 payload)을 더하고 `TYPES.pad`에 `"pic"`, `"picClear"`, `"picResult"`. `pnpm --filter @cubespace/protocol check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 그림 형식과 장면 표 추가"`

---

### Task 2: pad-usb 그림 보내기 · 결과 · 방향 (모델: opus)

**Files:**

- Create: `apps/pad-usb/src/picQueue.ts`
- Modify: `apps/pad-usb/src/lines.ts`(`G` 읽기, 그림 줄 만들기), `apps/pad-usb/src/identity.ts`(`Out`에 `picResult`), `apps/pad-usb/src/runner.ts`, `apps/pad-usb/src/main.ts`(`onCore`, 포트 타이머)
- Test: `apps/pad-usb/test/pic.test.ts`

**Interfaces:**

- Consumes: Task 1의 `LedPic` · `encodePic` · `crc16` · `rotatePic` · `PIC_CODE` · `LIVE_SCENE` · `ALL_SCENES`, pad 메시지 세 개
- Produces:

```ts
// lines.ts
PadLine에 | { k: "G"; slot: number; scene: number; code: number }
out.picBegin(slot: number, scene: number, len: number, crc: number): string // `pic,${slot},${scene},${len},${4자리 대문자 hex}\n`
out.picData(slot: number, off: number, bytes: Uint8Array): string          // `Y${slot}${off 4자리 대문자 hex}${대문자 hex}\n`
out.picEnd(slot: number, scene: number): string                              // `pice,${slot},${scene}\n`
out.picClear(slot: number, scene: number): string                            // `picx,${slot},${scene}\n`
// identity.ts
Out에 | { to: "core"; type: "picResult"; payload: { cubeId: string; scene: number; code: number } }
// picQueue.ts
export function createPicQueue(o: {
  toPad(line: string): void;
  toCore(r: { cubeId: string; scene: number; code: number }): void;
  slotFor(id: string): number | undefined;
  heading(id: string): Deg;
  ledLine(id: string): string | undefined; // 그 큐브의 마지막 led 줄(방향 반영), 없으면 undefined
  timeoutMs?: number; // 기본 30_000
}): {
  pic(cmd: { cubeId: string; scene: number; pic: LedPic }): void;
  clear(cmd: { cubeId: string; scene: number }): void;
  hasLive(id: string): boolean;   // 장면 0 그림이 있으면 runner는 led 줄을 보내지 않는다
  reshow(id: string): void;       // led를 다시 보내야 할 때 대신 부른다: 장면 0을 지금 방향으로 다시 올린다
  result(slot: number, scene: number, code: number): void;
  tick(nowMs: number): void;
  cubeDown(id: string): void;
  padRestarted(): void;
};
// runner.ts: createRunner 결과에 pic(cmd) · picClear(cmd) · tick(nowMs) 추가
```

- [ ] **Step 1: 실패하는 테스트 작성** `apps/pad-usb/test/pic.test.ts`(Task 1의 `SAMPLE`, 가짜 `toPad` · `toCore`, 시각은 `tick`으로 넘긴다)

```ts
it("parseLine('G,3,6,0') → { k: 'G', slot: 3, scene: 6, code: 0 }");
it("그림 하나를 pic · Y(64바이트씩) · pice 줄로 보낸다"); // 첫 줄 `pic,2,6,78,${crc}`, Y 줄 데이터를 이으면 encodePic(SAMPLE)
it("큐브마다 한 번에 하나: G 0을 받으면 다음 그림을 보내고 core에 code 0");
it("캐릭터 장면 지우기는 picx 줄을 보내고 G를 기다린다");
it("장면 0 지우기는 picx 대신 마지막 led 줄을 보내고 바로 code 0, 그 뒤 led 줄은 다시 나간다");
it("장면 0 그림이 있는 동안 runner.led는 led 줄을 내지 않는다");
it("G 0 뒤 찾기가 끝나거나 C up · 패드 재시작 · 방향 바뀜으로 led를 다시 낼 때는 장면 0을 다시 올린다");
it("장면 0은 heading만큼 rotatePic해서 보낸다(캐릭터 장면은 돌리지 않는다)");
it("순서: 장면 255 지우기 → 장면 0 → 캐릭터 장면, 줄 선 장면 0은 새 것으로 바꾼다");
it("G가 0이 아니면 한 번 다시 보내고, 또 실패하면 그 code로 알린다");
it("30초 안에 G가 없으면 timeout(100)으로 한 번 다시, 또 넘으면 100으로 알린다");
it(
  "G를 한 번도 못 받은 패드에서 첫 그림이 두 번 시간 초과면 기다리던 것을 모두 unsupported(101)로 알리고 더 보내지 않는다, padRestarted 뒤에는 다시 보낸다",
);
it("cubeDown이면 그 큐브의 줄 · 기다림 · 장면 0 기억을 결과 없이 버린다");
it("한 색 그림의 rotatePic은 rotateRows와 같다(0 · 90 · 180 · 270)");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/pad-usb exec vitest run test/pic.test.ts` → FAIL
- [ ] **Step 3: 구현** — 위 시그니처대로. runner: `sendLastLed(id)`는 `queue.hasLive(id)`면 `queue.reshow(id)`로 바꾼다(찾기 끝 · `C` up · `resendAll` · 방향 `redraw`가 모두 이 길을 지난다). `G` 줄은 `queue.result`, `C` down은 `cubeDown`, 패드 재시작(`restarted`)과 포트를 새로 열 때 `padRestarted`. `H` 줄 자체는 재시작으로 보지 않는다. main.ts는 포트 타이머(`setInterval`, `WATCH_MS`)에서 `runner.tick(Date.now())`를 부르고 `onCore`에 `pic` · `picClear`를 잇는다. 결과는 `send({ to: "core", type: "picResult", payload })`. "G를 한 번도 못 받았다"는 `padRestarted` 뒤 첫 `G`를 받기 전까지다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, `pnpm --filter @cubespace/pad-usb check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: pad-usb 그림 올리기와 결과 처리 추가"`

---

### Task 3: 실물로 전송 시간 재기 (Sungwo와 함께, 멈춤 조건)

**Files:**

- Create: `apps/pad-usb/src/probe.ts`(개발용 실행 파일: 포트를 열어 장면 0 그림 하나를 올리고 시각을 찍는다)
- Modify: `apps/pad-usb/package.json`(`"probe"` 스크립트, `start`와 같은 방식으로 빌드 · 실행)

**Interfaces:**

- Consumes: Task 2의 `createPicQueue` · `out` · `parseLine`

- [ ] **Step 1:** `probe.ts`는 `--port <경로> --slot <1~6>`를 받아 `hello` 뒤 `C,<slot>,up` 줄이 올 때까지 기다리고, 15색 16장 그림(593바이트)과 1색 1장 그림을 장면 0으로 차례로 올린다. 그림마다 첫 줄을 보낸 시각과 `G`를 받은 시각을 ms로 찍고 끝낸다.
- [ ] **Step 2:** `pnpm --filter @cubespace/pad-usb check` → 통과. 커밋 `git commit -m "chore: pad-usb 그림 전송 시간 측정 도구 추가"`
- [ ] **Step 3 (Sungwo):** 패드 · 큐브(펌웨어 `44328a5` 이후)를 붙이고 실행. 두 그림의 `G`까지 시간과, 눈으로 본 큐브 표시 시각(스톱워치)을 적는다.
- [ ] **Step 4: 멈춤 조건 판단** — 큰 그림이 기준(제안 2초, 설계 7장)을 넘으면 여기서 멈추고 Sungwo에게 알린다. 앱 · 프리셋 아이콘을 한 색 도안으로 돌리는 쪽으로 Task 5 · 9를 고친 뒤 이어 간다. 넘지 않으면 그대로 Task 4로 간다. 잰 값은 설계 7장에 적는다.

---

### Task 4: 화면 API와 저장 — 장면 · 앱 · 프리셋 그림 (모델: sonnet)

**Files:**

- Modify: `packages/protocol/src/snapshot.ts`, `packages/protocol/src/api.ts`
- Modify: `apps/core/src/store.ts`(`emptySnapshot`), `apps/core/src/api.ts`, `apps/core/src/persist.ts`
- Modify: `apps/client/src/renderer/dev/fakeApi.ts`, `apps/client/src/renderer/dev/fixtures.ts`(모든 Snapshot에 새 칸), `apps/client/src/preload/index.ts`, `apps/client/src/renderer/model/draft.ts`(`toDraft` · `toUsageDraft`가 `led`를 옮김), `apps/client/src/main/coreClient.ts`(`fromOldCore`가 `led` · `ledSync` 기본값을 채움)
- Test: `apps/core/test/led.test.ts`, `apps/core/test/ledPersist.test.ts`, `apps/client/test/draft.test.ts`(추가), `apps/client/test/coreClient.test.ts`(추가)

**Interfaces:**

- Consumes: Task 1의 `LedPic` · `checkPic` · `isStoredScene`
- Produces:

```ts
// snapshot.ts
export type LedCustom = { scenes: Record<number, LedPic>; apps: Record<string, LedPic> };
export type LedSync = { cubeId: string; scene: number; state: "sending" | "ok" | "failed"; code?: number };
Snapshot.led: LedCustom;            // 기본 { scenes: {}, apps: {} }
Snapshot.ledSync: LedSync[];        // 기본 [], 저장하지 않는다
Cube.sentScenes?: Record<number, number>; // 장면 → 올리기에 성공한 그림의 picKey. undefined = 모름(전부 지우기 뒤 다시 올린다)
Usage.led?: LedPic;
// api.ts
UsageDraft.led?: LedPic;
setScenePic(scene: number, pic: LedPic | null): Promise<void>; // null = 기본으로
setAppPic(app: string, pic: LedPic | null): Promise<void>;
resendScenes(): Promise<void>; // 모든 큐브의 sentScenes를 undefined로
// persist.ts
Persisted.led?: LedCustom;              // 옛 파일에는 없다
PersistedCube.sentScenes?: Record<number, number>;
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// led.test.ts (createApi + createStore)
it("setScenePic: 저장 장면이 아니면 '없는 장면', 그림이 틀리면 '그림 모양이 틀림'으로 거절");
it("setScenePic(6, pic) 뒤 led.scenes[6], null이면 지운다");
it("setAppPic: 빈 이름은 '앱 이름이 비어 있음', 아니면 led.apps에 넣고 null이면 지운다");
it("resendScenes는 모든 큐브의 sentScenes를 undefined로");
it("saveUsage는 초안의 led를 프리셋에 옮기고, 틀린 그림이면 '그림 모양이 틀림'");
// ledPersist.test.ts (임시 폴더 + loadData · attachPersist)
it("led 칸이 없는 옛 파일도 읽고 led는 기본값");
it("틀린 그림(장면 · 앱 · 프리셋)과 저장 장면이 아닌 번호만 버리고 나머지는 남긴다");
it("led · sentScenes · 프리셋 led가 저장 뒤 다시 읽어도 같다, ledSync는 저장하지 않는다");
// draft.test.ts
it("toDraft · toUsageDraft는 led를 그대로 옮긴다");
// coreClient.test.ts
it("led · ledSync가 없는 옛 core snapshot은 기본값으로 채운다");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/led.test.ts test/ledPersist.test.ts` → FAIL
- [ ] **Step 3: 구현** — 타입은 위 그대로. core api는 기존 `done(() => store.change(...))` 모양. persist는 `readable`이 `led`를 요구하지 않게 두고, `clean`에서 `checkPic` · `isStoredScene`로 거른다. fakeApi는 같은 규칙으로 `push`. preload `METHODS`에 세 이름.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 그림 저장과 화면 API 추가"`

---

### Task 5: core가 큐브로 그림 보내기 (모델: opus)

**Files:**

- Create: `apps/core/src/picSync.ts`
- Modify: `apps/core/src/display.ts`(`scene0For`), `apps/core/src/padLink.ts`, `apps/core/src/api.ts`(`unregisterCube`가 `cubeDown`을 부르게)
- Test: `apps/core/test/picSync.test.ts`, `apps/core/test/display.test.ts`(추가)

**Interfaces:**

- Consumes: Task 1의 pad 메시지 · `picKey` · `LIVE_SCENE` · `ALL_SCENES` · `SCENES`, Task 4의 `Snapshot.led` · `ledSync` · `Cube.sentScenes` · `Usage.led`
- Produces:

```ts
// display.ts
export function scene0For(s: Snapshot, c: Cube): LedPic | null;
// picSync.ts
export function createPicSync(store: Store): {
  plan(s: Snapshot): CoreToPad[]; // 순수하게 보낼 목록만 만든다(store를 바꾸지 않는다)
  sent(msgs: CoreToPad[]): void; // 보낸 뒤 부른다: 기다림에 (큐브, 장면, 대상 키)를 고정하고 ledSync를 sending으로
  result(cubeId: string, scene: number, code: number): void;
  cubeDown(cubeId: string): void; // 장면 0 기억 · 기다림 · 실패 보류를 지운다
  reset(): void; // 패드 연결이 붙거나 끊길 때 전부 지운다
};
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// display.test.ts — scene0For
it("창 모드: 맡은 창의 앱에 사용자 그림이 있으면 그 그림, 없거나 안 묶였으면 null");
it(
  "AI 모드: 작업이 없거나 phase가 done · halt · fail이면 c.settings[c.current]?.usage를 s.usages에서 찾은 프리셋의 led",
);
it("AI 모드: run · ask이거나 effortEdit이거나, 배정이 없거나 프리셋이 지워졌으면 null");
// picSync.test.ts
it("붙은 큐브에 sentScenes와 다른 캐릭터 장면만 pic으로, 끊긴 큐브에는 보내지 않는다");
it("기본으로 되돌린 장면은 picClear, 성공하면 sentScenes에서 지운다");
it("sentScenes가 undefined인 큐브는 picClear(255)를 맨 먼저, 성공하면 sentScenes = {} 뒤 사용자 장면을 올린다");
it("성공 결과면 sentScenes[scene] = 보낼 때 고정한 picKey, ledSync ok");
it("보내는 중에 그림이 A→B로 바뀌면 A의 성공은 A로 적고, 다음 plan에서 B를 보낸다");
it(
  "실패 결과면 ledSync failed + code, 같은 대상은 다시 보내지 않고, 대상이 바뀌거나 다시 붙거나 resendScenes면 다시 보낸다",
);
it("기다리는 요청이 없는 결과는 버린다");
it("장면 0: 앱 그림 있는 창을 묶으면 pic(0), 그림 없는 창으로 바꾸면 picClear(0)");
it("다시 붙은 큐브에는 장면 0 상태를 한 번 보낸다(그림 없음이면 picClear(0))");
it("AI 작업이 run이 되면 프리셋 장면 0을 지우고, done이 되면 다시 보낸다");
it("잠듦 · 저전압으로 down이 되거나 등록 해제되면 cubeDown");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/picSync.test.ts test/display.test.ts` → FAIL
- [ ] **Step 3: 구현** — padLink `redraw()`는 `led`를 보낸 뒤 `const m = pics.plan(s)`를 보내고 `pics.sent(m)`. `sent` · `result`가 store를 바꿔도 `plan`이 같은 것을 다시 내지 않게 기다림 · 실패 보류를 먼저 본다. `attach` · `onClose`에서 `pics.reset()`, `reflect()`에서 down이 되면 `pics.cubeDown(mac4)`, `onMessage`에 `case "picResult"`.
- [ ] **Step 4: 확인** — 위 명령 → PASS, `pnpm --filter @cubespace/core check` → 통과(sandbox의 pipe 테스트 실패는 Global Constraints대로)
- [ ] **Step 5: 커밋** — `git commit -m "feat: core가 큐브로 LED 그림 보내기 추가"`

---

### Task 6: 시뮬레이터가 그림 받기 (모델: sonnet)

**Files:**

- Modify: `apps/pad-sim/src/sim.ts`(pad pipe의 `onMessage`), 화면 상태를 넘기는 곳(`apps/pad-sim/src/main.ts` · `preload.ts`), `apps/pad-sim/src/renderer/sim.ts`
- Test: `apps/pad-sim/test/sim.test.ts`(추가)

**Interfaces:**

- Consumes: Task 1의 pad 메시지 · `LedPic` · `frameAt`

- [ ] **Step 1: 실패하는 테스트 작성** — `it("pic을 받으면 picResult code 0, 장면 0이면 그 큐브의 지금 그림, picClear(0)이나 led를 받으면 지운다")`, `it("캐릭터 장면 · 255 지우기는 저장 · 지우고 code 0만 돌려준다")`, `it("그림 상태가 바뀌면 바로 화면 상태를 내보낸다")`
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/pad-sim exec vitest run test/sim.test.ts` → FAIL
- [ ] **Step 3: 구현** — 큐브마다 `{ live: LedPic | null; scenes: Map<number, LedPic> }`. 결과는 `c.send("picResult", ...)`. 적용 직후 화면 상태를 보낸다(지금의 로그 뒤 보내기에 기대지 않는다). 시뮬레이터 화면의 큐브 윗면에 `live`를 8 × 8로 그리고 `frameAt`으로 장을 넘긴다. 캐릭터 장면은 눈 상태를 몰라 그리지 않는다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, `pnpm --filter @cubespace/pad-sim check` → 통과. `pnpm sim`으로 띄워 앱 그림을 저장하면 시뮬레이터 큐브에 보이는지 눈으로 확인하고 결과를 적는다.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 시뮬레이터가 LED 그림을 받아 그리기 추가"`

---

### Task 7: 편집기 부품과 이미지 변환 (모델: sonnet)

**Files:**

- Create: `apps/client/src/renderer/model/picEdit.ts`, `apps/client/src/renderer/model/imageToPic.ts`
- Create: `apps/client/src/renderer/parts/PicView.tsx`, `apps/client/src/renderer/parts/LedEditor.tsx`(+ `.css`), `apps/client/src/renderer/parts/readImage.ts`
- Test: `apps/client/test/picEdit.test.ts`, `apps/client/test/imageToPic.test.ts`, `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: Task 1의 `LedPic` · `checkPic` · `frameAt`
- Produces:

```ts
// picEdit.ts (순수 함수, 늘 checkPic을 지나는 그림을 돌려준다)
export const blankPic = (): LedPic; // 1색(#FFFFFF), 1장(100 ms), 모두 꺼짐, loop true
export function paint(p: LedPic, frame: number, cell: number, color: number): LedPic;
export function addFrame(p: LedPic): LedPic;                 // 빈 장 추가(16장이면 그대로)
export function dupFrame(p: LedPic, frame: number): LedPic;
export function removeFrame(p: LedPic, frame: number): LedPic; // 마지막 한 장은 남긴다
export function setFrameMs(p: LedPic, frame: number, ms: number): LedPic; // 1~65535로 자른다
export function addColor(p: LedPic, hex: string): LedPic;     // 15색이면 그대로
export function setColor(p: LedPic, index: number, hex: string): LedPic;
export function removeColor(p: LedPic, index: number): LedPic; // 그 색 칸은 꺼짐, 뒤 번호는 하나씩 당김, 마지막 한 색은 남긴다
// imageToPic.ts
export type ImageFrame = { rgba: Uint8ClampedArray; width: number; height: number; ms: number };
export function imageToPic(frames: ImageFrame[], loop: boolean): LedPic;
// readImage.ts (화면 전용, 단위 시험 없음)
export function readImageFrames(file: File): Promise<ImageFrame[]>;
// 부품
export function PicView({ pic, size, label }: { pic: LedPic; size?: number; label: string }); // role="img", frameAt으로 장을 넘긴다
export function LedEditor({ initial, note, onSave, onReset }: { initial: LedPic | null; note?: string; onSave: (p: LedPic) => void; onReset?: () => void });
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// picEdit.test.ts — 위 함수마다 경계(16장 · 15색 · 마지막 한 장/한 색 · 시간 자르기 · removeColor 번호 당김), 결과는 늘 checkPic 통과
// imageToPic.test.ts
it("16 × 16 두 색 체크무늬는 8 × 8 두 색 그림");
it("투명한 칸은 꺼짐");
it("20색 이미지는 15색 이하로 줄인다");
it("정사각형이 아니어도 8 × 8로 나온다");
it("17장이면 앞 16장, 장 시간 0은 100 ms");
it("결과는 checkPic을 지난다");
// ledEditor.test.tsx
it("칸 '1행 1열'을 누르면 칠해지고, 저장하면 onSave에 그 그림");
it("장 추가 · 색 추가 단추가 한도에서 잠긴다");
it("'기본으로 되돌리기'는 onReset을 부른다");
it("'큐브에서는 더 어둡게 보여요' 안내가 보인다");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/picEdit.test.ts test/imageToPic.test.ts test/ledEditor.test.tsx` → FAIL
- [ ] **Step 3: 구현** — 칸은 `button`(이름 "n행 m열"), 누르고 끌어 칠하기. 이미지 변환은 칸 영역 평균(알파 가중), 평균 알파 0.5 미만은 꺼짐, 색 줄이기는 빌더가 고른다(모든 장을 함께 줄임). `readImageFrames`는 `ImageDecoder`가 있으면 여러 장, 없으면 `<img>` + canvas로 첫 장만. 편집기의 "이미지 넣기"는 파일 고르기 → `readImageFrames` → `imageToPic`.
- [ ] **Step 4: 확인** — 위 명령 → PASS, `pnpm --filter @cubespace/client check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 편집기와 이미지 변환 추가"`

---

### Task 8: LED 메뉴 화면 (모델: sonnet)

**Files:**

- Create: `apps/client/src/renderer/screens/LedScreen.tsx`(+ `.css`), `apps/client/src/renderer/screens/led/LedList.tsx`, `apps/client/src/renderer/screens/led/SyncState.tsx`, `apps/client/src/renderer/model/ledList.ts`
- Modify: `apps/client/src/renderer/layout/nav.ts`(`id`에 `"led"`, `{ id: "led", label: "LED", path: "/led" }`), `apps/client/src/renderer/App.tsx`(`/led` 경로)
- Test: `apps/client/test/ledList.test.ts`, `apps/client/test/ledScreen.test.tsx`

**Interfaces:**

- Consumes: Task 4의 API · `Snapshot.led` · `ledSync`, Task 7의 `LedEditor` · `PicView`, Task 1의 `SCENES` · `PIC_CODE`
- Produces:

```ts
// ledList.ts
export function appKeys(s: Snapshot): string[]; // APP_ICON_KEY 앱 ∪ 지금 창의 앱 ∪ 그림이 있는 앱, 가나다순, 중복 없이
export function syncText(s: Snapshot, scene: number): string | null;
// 예: "큐브 2개에 올리는 중" · "큐브 C 올리기 실패" · "패드 펌웨어가 그림을 받지 못해요"(code 101) · 모두 ok면 null
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// ledList.test.ts — appKeys 합치기 · 정렬, syncText 네 경우
// ledScreen.test.tsx (fakeApi)
it("메뉴에 'LED'가 있고 누르면 LED 화면");
it("장면 '미지정'을 골라 칠하고 저장하면 snapshot led.scenes[6]이 생긴다");
it("그림 없는 장면은 '지금은 펌웨어 기본 눈' 안내");
it("'기본으로 되돌리기'면 led.scenes[6]이 사라진다");
it("앱 목록에 지금 창의 앱이 나오고, 앱 그림을 저장하면 led.apps에 들어간다");
it("올리기 실패 · 펌웨어 미지원 문구가 보인다");
it("'모든 큐브에 다시 올리기'는 모든 큐브의 sentScenes를 비운다");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledList.test.ts test/ledScreen.test.tsx` → FAIL
- [ ] **Step 3: 구현** — 왼쪽 목록(장면 묶음별 · 앱), 오른쪽 `LedEditor`(장면은 note "지금은 펌웨어 기본 눈", 앱은 "지금은 기본 아이콘")와 `SyncState`. 저장 · 되돌리기는 `void api.setScenePic(...)` · `void api.setAppPic(...)`.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 메뉴 화면 추가"`

---

### Task 9: 프리셋 LED (모델: sonnet)

**Files:**

- Create: `apps/client/src/renderer/screens/presets/PresetLed.tsx`
- Modify: `apps/client/src/renderer/screens/presets/Sheet.tsx`(머리의 `<Face icon={frameIcon(src.frame)} />` 자리)
- Test: `apps/client/test/presetLed.test.tsx`

**Interfaces:**

- Consumes: Task 4의 `Usage.led` · `UsageDraft.led` · `toDraft` · `toUsageDraft`, Task 7의 `LedEditor` · `PicView`
- Produces: `PresetLed({ pic, frame, onSave }: { pic?: LedPic; frame: FrameId; onSave: (p: LedPic | null) => void })` — 단추(이름 "프리셋 LED 고치기")에 그림이 있으면 `PicView`, 없으면 지금의 `Face`. 누르면 머리 아래에 `LedEditor`가 펼쳐진다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("LED 없는 프리셋은 지금처럼 틀 아이콘을 보인다");
it("만드는 중인 초안에서 LED를 칠해 저장하면, 초안을 저장한 프리셋에 led가 있다");
it("저장한 프리셋의 LED를 고치면 saveUsage로 저장되고 판이 오른다");
it("'기본으로 되돌리기'면 led가 사라진다");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/presetLed.test.tsx` → FAIL
- [ ] **Step 3: 구현** — 초안은 `draft.onEdit((d) => ({ ...d, led }))`. 저장한 프리셋은 기존 스킬 바꾸기와 같은 방식으로 `void api.saveUsage(toUsageDraft({ ...toDraft(u), led }), u.id)`. `null`이면 `led`를 뺀다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: 프리셋 만들기와 고치기에 LED 추가"`

---

### Task 10: 실물 확인 (Sungwo와 함께, 코드 변경 없음)

필요: 펌웨어 `44328a5`(2026-12-03) 이후의 패드 · 큐브, `pnpm build:mac` 또는 Windows 환경.

- [ ] **Step 1:** `pnpm dev`로 띄우고 LED 메뉴에서 장면 "미지정"을 그려 저장 → 안 묶인 큐브에 그 그림이 보인다. "기본으로 되돌리기" → 펌웨어 눈으로 돌아온다
- [ ] **Step 2:** 장면 "두드림 1"을 여러 장으로 그려 저장 → 큐브를 한 번 두드리면 그림이 보이고, 펌웨어 흐름대로 배터리 표시로 넘어간다
- [ ] **Step 3:** 앱(예: VS Code) 그림을 여러 색 이미지로 넣어 저장 → 그 앱 창을 묶은 큐브에 여러 색으로 보인다. `G` 시각과 눈으로 본 표시 시각을 따로 적는다
- [ ] **Step 4:** 그 큐브를 패드 위에서 90° 돌린 뒤 밀어서 방향이 다시 잡히게 한다 → 그림이 바로 선 채로 다시 보이고, 그동안 창 배치 · 다이얼 반응이 늦지 않다
- [ ] **Step 5:** 그 큐브로 "큐브 찾기"를 한다 → 깜빡임이 끝나면 그림이 돌아온다
- [ ] **Step 6:** 그 큐브를 재운 뒤, 그림 없는 앱 창으로 바꾸고 깨운다 → 옛 그림이 아니라 한 색 도안이 보인다
- [ ] **Step 7:** 프리셋에 LED를 넣어 AI 모드 큐브에 담는다 → 작업 전에는 프리셋 그림, 작업 중에는 단계 숫자, 끝나면 다시 프리셋 그림
- [ ] **Step 8:** GIF를 넣어 여러 장이 들어오는지(`ImageDecoder`) 확인한다. 안 되면 첫 장만 들어오는지 확인한다. 결과(시간 · 사진)를 PR 설명에 붙인다
