# LED 화면 다듬기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** LED 화면과 공용 LED 편집기를 승인된 시안 모양(탭 · 큐브 칸 격자 · 세로 편집 칸)으로 바꾸고, 이미지 여러 장 넣기 · 앞 장 흐리게 · 재생 · 장 옮기기를 더한다.

**Architecture:** 화면(client)만 고친다. 계산은 `model/`의 순수 함수(picEdit · imageToPic · ledList)에 두고 시험을 붙인 뒤, 부품(`LedEditor` · `LedScreen`과 `screens/led/` 아래 부품)이 그 함수를 쓴다. core · 프로토콜 · 화면 API는 그대로다.

**Tech Stack:** TypeScript 6, React 19, Vitest 5 + jsdom, Testing Library. 새 의존성 없음.

**Spec:** `docs/superpowers/specs/led-custom.md` 9절(승인됨). 1~8절은 이미 만든 기능이다. 1~8절 구현 계획은 커밋 a31f3d4까지의 이 파일 기록에 있다.

## Global Constraints

- 고치는 곳은 `apps/client`뿐이다. `apps/core` · `packages/protocol` · `apps/pad-*` · `CubeSpaceApi`는 손대지 않는다.
- 한도: 장 16장, 색 15색, 장 시간 1~65535ms, 장 시간 단추는 100ms씩.
- "큐브에서는 더 어둡게 보여요"는 편집기에 늘 보인다(그 문구 그대로, 자기 `<span>` 하나에).
- 앞 장의 흐린 칸은 화면 표시뿐이다. 저장하는 그림에 들어가면 안 된다.
- 이미지를 끼워 넣어도 이미 칠한 칸의 색 번호와 팔레트 앞쪽 색은 바뀌지 않는다.
- 기본 앱 도안 미리보기는 흰색(`#FFFFFF`) 한 색이다(core `display.ts`가 흰색으로 보낸다).
- 마우스로 하는 일은 키보드로도 된다(장 옮기기는 단추로도).
- 화면 테스트는 역할과 이름으로 찾는다. 아이콘만 있는 단추에는 이름(`aria-label`)을 준다.
- 컴포넌트 파일 하나에 컴포넌트 하나, 파일 이름 = export 이름. 결과를 안 쓰는 Promise 앞에는 `void`. 주석은 한국어 한두 줄로 이유만.
- 커밋은 CONTRIBUTING 규칙: `접두사: 명사형 설명`, 제목 50자 이내, 꼬리 줄 없음.
- 문구는 아래 표 그대로 쓴다.

| 자리                            | 문구                                                                                                                                                                                                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 칸 상태(단추 이름 "이름, 상태") | 바꾼 그림 · 큐브에 못 올림 · 기본 · 기본 아이콘 없음                                                                                                                                                                                                                                |
| 배지                            | 바꾼 그림 · 못 올림 · 기본                                                                                                                                                                                                                                                          |
| 요약(상호작용)                  | 29개 중 N개를 바꿨어요. 나머지는 펌웨어 기본 눈을 써요.                                                                                                                                                                                                                             |
| 요약(앱)                        | 기본 아이콘이 있는 앱은 M개예요. 눌러서 바꿀 수 있어요.                                                                                                                                                                                                                             |
| 맨 아래                         | 큐브에 보이는 그림이 이 화면과 다르면 모든 장면을 다시 올려요. · 모든 큐브에 다시 올리기                                                                                                                                                                                            |
| 상태 줄                         | (padText · syncText 지금 문구) · 큐브 A, B에 올렸어요 · 큐브가 붙으면 올려요 · 바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요 · 기본 아이콘을 쓰고 있어요 · 기본 아이콘이 없어 큐브 등록 아이콘이 떠요 · 다시 올리기                                                               |
| 머리 작은 글                    | 상호작용 · {묶음} · 앱 아이콘 · 기본 아이콘 있음 · 앱 아이콘 · 그 밖의 앱                                                                                                                                                                                                           |
| 편집기 단추 이름                | 재생 / 멈춤 · 앞 장 흐리게 · 지우개 · 색 N · 색 추가 · 고른 색 바꾸기 · 이 색 빼기 · N장, 0.4초 · 빈 장 추가 · 이미지 넣기 · 장 시간 줄이기 · 장 시간 늘리기 · 반복 · 이 장을 앞으로 옮기기 · 이 장을 뒤로 옮기기 · 이 장 복제 · 이 장 빼기 · 기본으로 되돌리기 · 저장(`saveLabel`) |
| 편집기 글                       | 색 · 장 · N / 15 · N / 16 · 흐린 칸은 N장 · · 재생 중 · N / M장 · 저장하지 않은 변경이 있어요 · 이미지를 읽지 못했어요 · 이미지는 여러 장을 한 번에 넣을 수 있어요. 파일 이름 순서대로 장이 되고, 장은 끌어서 순서를 바꿔요. · 놓으면 이미지가 파일 이름 순서대로 장이 돼요         |

## Review Focus

- GIF 하나와 정지 이미지 여럿을 함께 넣으면, GIF의 장들은 그 파일 자리에 붙어 순서대로 들어가야 한다 → Task 2 `insertImages` 시험 + Task 6 화면 시험.
- 팔레트가 이미 15색일 때 이미지를 끼우면 새 색 없이 가장 가까운 기존 색으로 칠해야 한다 → Task 2.
- 재생 중에 장을 빼거나 옮기면 재생이 멈추고, 화면이 없는 장을 가리키지 않아야 한다 → Task 5.
- 이미지를 읽는 동안 다른 그림(`initial` 변경)으로 바뀌면 읽은 결과를 버려야 한다 → Task 6.
- 이미지가 아닌 파일(.txt)을 끌어 놓으면 아무것도 바뀌지 않아야 한다 → Task 2(거르기) + Task 6(끌어 놓기).

---

## 시작 전 (메인 세션)

- [ ] 워크트리 `.worktrees/led-custom`에서 새 브랜치: `git checkout -b feat/led-screen`
- [ ] 설계 · 계획 문서 커밋: `git add docs/superpowers/specs/led-custom.md docs/superpowers/plans/led-custom.md && git commit -m "docs: LED 화면 다듬기 설계 · 계획 추가"`
- [ ] 기준선: `pnpm --filter @cubespace/client check` 통과 확인

## 모델 배정

| Task          | 모델      | 이유                   |
| ------------- | --------- | ---------------------- |
| 1 · 2 · 3     | sonnet    | 순수 함수 + 시험       |
| 4 · 5 · 6 · 7 | sonnet    | 부품 · 화면 시험       |
| 8             | 메인 세션 | 확인 · 스크린샷 · 인계 |

---

### Task 1: 장 옮기기 · 빈 그림 · 앞 장 · 시간 글

**Files:**

- Modify: `apps/client/src/renderer/model/picEdit.ts`
- Test: `apps/client/test/picEdit.test.ts`

**Interfaces:**

- Produces:
  - `moveFrame(p: LedPic, from: number, to: number): LedPic` — 범위 밖이거나 같은 자리면 `p` 그대로
  - `isBlankPic(p: LedPic): boolean` — 모든 장의 모든 칸이 0
  - `prevFrameIndex(p: LedPic, frame: number): number` — 앞 장 번호, 없으면 -1
  - `msText(ms: number): string`

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
it("moveFrame은 장을 옮기고, 같은 자리 · 범위 밖은 그대로", () => {
  let p = blankPic();
  p = addFrame(addFrame(p)); // 3장
  p = paint(paint(p, 1, 0, 1), 2, 1, 1);
  const m = moveFrame(p, 2, 0);
  expect(m.frames[0].px[1]).toBe(1);
  expect(m.frames[2].px[0]).toBe(1);
  expect(moveFrame(p, 1, 1)).toBe(p);
  expect(moveFrame(p, 0, 3)).toBe(p);
  expect(moveFrame(p, -1, 0)).toBe(p);
});

it("isBlankPic은 모든 장이 꺼졌을 때만 참", () => {
  expect(isBlankPic(addFrame(blankPic()))).toBe(true);
  expect(isBlankPic(paint(addFrame(blankPic()), 1, 63, 1))).toBe(false);
});

it("prevFrameIndex: 앞 장, 1장이면 반복 · 2장 이상일 때만 마지막 장", () => {
  const two = addFrame(blankPic());
  expect(prevFrameIndex(two, 1)).toBe(0);
  expect(prevFrameIndex(two, 0)).toBe(1);
  expect(prevFrameIndex({ ...two, loop: false }, 0)).toBe(-1);
  expect(prevFrameIndex(blankPic(), 0)).toBe(-1);
});

it("msText: 100 배수는 소수 한 자리, 아니면 필요한 만큼", () => {
  expect(msText(400)).toBe("0.4초");
  expect(msText(1000)).toBe("1.0초");
  expect(msText(70)).toBe("0.07초");
  expect(msText(1250)).toBe("1.25초");
  expect(msText(1)).toBe("0.001초");
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/picEdit.test.ts` → 새 4개가 "is not a function"으로 FAIL

- [ ] **Step 3: 네 함수 구현** — `msText`는 `ms % 100 === 0`이면 `toFixed(1)`, `ms % 10 === 0`이면 `toFixed(2)`, 아니면 `toFixed(3)` 뒤에 "초".

- [ ] **Step 4: 통과 확인** — 같은 명령 → 파일 전체 PASS

- [ ] **Step 5: 커밋** — `git commit -m "feat: 장 옮기기 · 앞 장 · 시간 글 함수 추가"` (두 파일)

---

### Task 2: 이미지 장을 그림에 끼우기

**Files:**

- Modify: `apps/client/src/renderer/model/imageToPic.ts`
- Modify: `apps/client/src/renderer/parts/readImage.ts` (`<img>` 길의 `ms: 100` → `ms: 0`: 정지 이미지를 GIF 장과 구분한다. `imageToPic`이 0을 100으로 바꾸므로 지금 동작은 같다)
- Test: `apps/client/test/imageToPic.test.ts`

**Interfaces:**

- Consumes: `isBlankPic` (Task 1)
- Produces:
  - `type ImageInsert = { pic: LedPic; first: number; added: number; cut: number }`
  - `insertImages(p: LedPic, after: number, frames: ImageFrame[]): ImageInsert` — `p`가 비면 바꾸고(`first` 0), 아니면 `after` 장 뒤에 끼운다(`first` = `after + 1`). `cut` = 16장 한도로 뺀 장 수
  - `sortImageFiles<T extends { name: string; type: string }>(files: readonly T[]): T[]` — `image/`만 남기고 `localeCompare(…, undefined, { numeric: true })` 순
  - `importNote(r: ImageInsert, failed: number): string`

- [ ] **Step 1: 실패하는 시험 쓰기** (`img()` 도우미는 파일에 있는 것을 쓴다)

```ts
const solid = (c: Px, ms = 0) => img(8, 8, () => c, ms);
const RED: Px = [255, 0, 0, 255],
  BLUE: Px = [0, 0, 255, 255],
  GREEN: Px = [0, 255, 0, 255];

it("빈 그림이면 넣은 장으로 바꾸고 반복은 지킨다", () => {
  const r = insertImages({ ...blankPic(), loop: false }, 0, [solid(RED), solid(BLUE)]);
  expect(r).toMatchObject({ first: 0, added: 2, cut: 0 });
  expect(r.pic.frames).toHaveLength(2);
  expect(r.pic.loop).toBe(false);
  expect(r.pic.frames[0].ms).toBe(100);
});

it("그림이 있으면 after 뒤에 끼우고, 지금 색과 칸은 그대로 둔다", () => {
  const base = paint(addColor(blankPic(), "#00FF00"), 0, 0, 2); // 팔레트 [#FFFFFF, #00FF00]
  const r = insertImages(base, 0, [solid(RED)]);
  expect(r).toMatchObject({ first: 1, added: 1, cut: 0 });
  expect(r.pic.palette.slice(0, 2)).toEqual(["#FFFFFF", "#00FF00"]);
  expect(r.pic.frames[0].px[0]).toBe(2);
  expect(r.pic.palette[r.pic.frames[1].px[0] - 1]).toBe("#FF0000");
});

it("끼우는 정지 이미지는 after 장의 시간, GIF 장은 제 시간", () => {
  const base = setFrameMs(paint(blankPic(), 0, 0, 1), 0, 400);
  const r = insertImages(base, 0, [solid(RED), solid(BLUE, 70)]);
  expect(r.pic.frames.map((f) => f.ms)).toEqual([400, 400, 70]);
});

it("팔레트가 15색이면 새 색 없이 가장 가까운 기존 색으로", () => {
  let base = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 13; i++) base = addColor(base, "#101010");
  base = addColor(base, "#F00000"); // 15색
  const r = insertImages(base, 0, [solid(RED)]);
  expect(r.pic.palette).toEqual(base.palette);
  expect(r.pic.palette[r.pic.frames[1].px[0] - 1]).toBe("#F00000");
});

it("16장 한도를 넘는 장은 빼고 cut으로 센다", () => {
  let base = paint(blankPic(), 0, 0, 1);
  for (let i = 0; i < 14; i++) base = addFrame(base); // 15장
  const r = insertImages(base, 14, [solid(RED), solid(BLUE), solid(GREEN)]);
  expect(r).toMatchObject({ first: 15, added: 1, cut: 2 });
  expect(r.pic.frames).toHaveLength(16);
});

it("sortImageFiles는 이미지가 아닌 파일을 빼고 숫자를 크기대로 센다", () => {
  const f = (name: string, type = "image/png") => ({ name, type });
  expect(
    sortImageFiles([f("10.png"), f("memo.txt", "text/plain"), f("2.png"), f("1.gif", "image/gif")]).map((x) => x.name),
  ).toEqual(["1.gif", "2.png", "10.png"]);
});

it("importNote: 넣은 자리 · 뺀 장 · 못 읽은 파일", () => {
  const pic = blankPic();
  expect(importNote({ pic, first: 1, added: 3, cut: 0 }, 0)).toBe("이미지 3장을 2~4장에 넣었어요.");
  expect(importNote({ pic, first: 0, added: 1, cut: 2 }, 1)).toBe(
    "이미지 1장을 1장에 넣었어요. 16장까지라 2장은 뺐어요. 1장은 읽지 못했어요.",
  );
  expect(importNote({ pic, first: 15, added: 0, cut: 2 }, 0)).toBe("장은 16장까지라 더 넣지 못했어요.");
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/imageToPic.test.ts` → 새 시험 FAIL

- [ ] **Step 3: 구현** — 빈 그림은 `imageToPic(src, p.loop)`. 끼울 때는 지금 팔레트를 그대로 앞에 두고, 새 장 칸 색을 파일 안의 `reduce`로 `15 − 지금 색 수`까지 줄여 뒤에 붙인 뒤, 새 칸은 합친 팔레트에서 가장 가까운 색. 남은 자리가 0이면 `reduce`를 부르지 않는다(`reduce(counts, 0)`도 한 색을 돌려주므로 16색이 된다). 색 줄이기에는 실제로 넣는 장(한도 안)만 쓴다. 한 파일에서 16장을 넘는 GIF의 나머지는 `readImageFrames`가 읽지 않으므로 `cut`에 들지 않는다(알려진 한계, 고치지 않는다). 장 시간은 `ms > 0`이면 `min(65535, round(ms))`, 아니면 `p.frames[after].ms`. `cellColors` · `reduce` · `hex` · `dist`는 파일 안의 것을 다시 쓴다.

- [ ] **Step 4: 통과 확인** — 같은 명령 → 파일 전체 PASS

- [ ] **Step 5: 커밋** — `git commit -m "feat: 여러 이미지를 장으로 끼우는 함수 추가"`

---

### Task 3: LED 칸 상태 · 상태 줄 계산

**Files:**

- Modify: `apps/client/src/renderer/model/ledList.ts`
- Test: `apps/client/test/ledList.test.ts`

**Interfaces:**

- Produces:
  - `type ItemState = "mine" | "failed" | "default" | "noIcon"`
  - `appGroups(s: Snapshot): { withIcon: string[]; others: string[] }` — `appKeys(s)`를 `Object.hasOwn(APP_ICON_KEY, 앱)`로 나눈다(순서 유지)
  - `defaultAppPic(app: string): LedPic | null` — 도안의 `.`이 아닌 칸 = 1, 팔레트 `["#FFFFFF"]`, 한 장 100ms, 반복
  - `itemState(s: Snapshot, pick: LedPick): ItemState` — 실패(101 제외) > 그림 있음 > 앱에 도안 없음 > 기본
  - `type StatusLine = { text: string; tone: "bad" | "busy" | "ok" | "plain"; retry: boolean }`
  - `statusLine(s: Snapshot, pick: LedPick): StatusLine` — 우선순위는 spec 9.4 상태 줄 1~5. `retry`는 실패일 때만 참

- [ ] **Step 1: 실패하는 시험 쓰기** (파일의 견본 만드는 방식을 따른다)

```ts
it("appGroups: 기본 도안 앱과 그 밖의 앱으로 나눈다", () => {
  // 견본: 창에 카카오톡 · VS Code, 그림 넣은 앱 "Arc"
  expect(g.withIcon).toContain("VS Code");
  expect(g.others).toEqual(expect.arrayContaining(["카카오톡", "Arc"]));
  expect(g.withIcon).not.toContain("카카오톡");
});

it("defaultAppPic: 도안은 흰색 한 색, 도안 없는 앱은 null", () => {
  const p = defaultAppPic("VS Code")!;
  expect(p.palette).toEqual(["#FFFFFF"]);
  expect(p.frames[0].px.filter((v) => v === 1).length).toBe(ICON_ROWS.vscode.join("").replace(/\./g, "").length);
  expect(defaultAppPic("카카오톡")).toBeNull();
});

it("itemState: 실패가 그림보다 앞서고, 앱은 도안 없음을 따로 본다", () => {
  // 장면 6 그림 + 장면 6 실패 → "failed", 장면 6 그림만 → "mine", 장면 1 → "default"
  // 앱 "VS Code" → "default", "카카오톡" → "noIcon", 그림 넣은 "카카오톡" → "mine"
});

it("statusLine 우선순위: 패드 미지원 > 실패 > 올리는 중 > 올렸어요 · 붙으면 > 기본 문구", () => {
  // 101 줄 → { text: "패드 펌웨어가 그림을 받지 못해요", tone: "bad", retry: false }
  // 101 줄 + 같은 장면의 일반 실패 줄 → 위와 같은 패드 문구 하나(retry: false)
  // 일반 실패 + sending 줄 → 실패 쪽, sending + ok 줄 → 올리는 중 쪽
  // 전부 지우기(255) 일반 실패 → 장면 항목은 실패, 앱 항목("VS Code")은 실패가 아님
  // 실패 줄 → { text: "큐브 B 올리기 실패", tone: "bad", retry: true }
  // sending 줄 → { text: "큐브 1개에 올리는 중", tone: "busy", retry: false }
  // 그림 + ok 줄(A, B) → { text: "큐브 A, B에 올렸어요", tone: "ok", retry: false }
  // 그림 + 줄 없음 → { text: "큐브가 붙으면 올려요", tone: "plain", retry: false }
  // 장면 그림 없음 → "바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요"
  // VS Code → "기본 아이콘을 쓰고 있어요", 카카오톡 → "기본 아이콘이 없어 큐브 등록 아이콘이 떠요"
});
```

주석으로 적은 경우는 각각 `expect(…).toEqual(…)` 한 줄로 쓴다.

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledList.test.ts` → 새 시험 FAIL

- [ ] **Step 3: 구현** — `statusLine`의 실패 · 올리는 중은 지금 `syncText`의 문구를 그대로 쓴다(같은 `rowsFor`). 올렸어요의 큐브 이름은 `ok` 줄을 `syncText`가 실패 이름을 찾는 방식으로 찾아 ", "로 잇는다.

- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS

- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 칸 상태 · 상태 줄 계산 추가"`

---

### Task 4: 편집기를 세로 한 흐름으로

**Files:**

- Modify: `apps/client/src/renderer/parts/LedEditor.tsx`, `apps/client/src/renderer/parts/LedEditor.css`
- Create: `apps/client/src/renderer/parts/LedFrames.tsx` (장 줄 · 장 시간 · 반복 · 옮기기 단추)
- Modify: `apps/client/src/renderer/screens/LedScreen.tsx` (`note` 넘기기만 뺀다. 화면 모양은 Task 7)
- Test: `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: `moveFrame` · `msText` (Task 1), 지금 `picEdit` 함수들, `Switch`(`parts/Switch.tsx`), `PicView`
- Produces:
  - `LedEditor` props: `{ initial: LedPic | null; saveLabel?: string; onSave: (p: LedPic) => void; onReset?: () => void }` — `note`는 없앤다
  - `LedFrames` props: `{ pic: LedPic; frame: number; playing?: number; onPick(i: number): void; onEdit(fn: (p: LedPic) => LedPic, frame?: number): void; onAddImage(): void }` (`playing`은 Task 5가 채운다)

배치(위에서 아래): 칠하는 판 → 캡션(`<span>큐브에서는 더 어둡게 보여요</span>`) → 색 묶음(`<section aria-label="색">`, 제목 "색" + "N / 15", 지우개 · "색 N" · "색 추가", 색을 고르면 "고른 색 바꾸기"(색 입력) · 대문자 색 값 · "이 색 빼기") → 장 묶음(`LedFrames`, `<section aria-label="장">`, 제목 "장" + "N / 16", 썸네일 단추 "N장, 0.4초"(`aria-pressed`, 안에 `PicView`), "빈 장 추가", "이미지 넣기"(지금처럼 숨은 `input[type=file]`을 누르는 진짜 단추, `data-testid="led-file"` 유지), 안내 한 줄, "장 시간 줄이기" · `msText` · "장 시간 늘리기", `Switch label="반복"`, 아이콘 단추 넷) → 아래 줄("저장하지 않은 변경이 있어요" · "기본으로 되돌리기" · 저장). 썸네일은 `draggable`로 끌어 옮긴다(`moveFrame`). "기본으로 되돌리기"는 `onReset`이 있고 `initial !== null` 또는 저장 안 한 변경이 있을 때만. 저장 안 한 변경 = 지금 그림 JSON ≠ `fresh(initial)`의 그림 JSON.

- [ ] **Step 1: 시험 고치고 더하기**
  - 고침: `"장 추가 · 색 추가 단추가 한도에서 잠긴다"`와 `"한도 전에는…"`의 `"장 추가"` → `"빈 장 추가"`.
  - 고침: `"'기본으로 되돌리기'는 onReset을 부른다"`는 `initial={paint(blankPic(), 0, 0, 1)}`로.
  - 지움: `"note는 그림이 없을 때만 보이고…"` (note가 없어진다).
  - 더함:

```ts
it("그림이 없고 안 칠했으면 '기본으로 되돌리기'가 없고, 칠하면 나온다", () => {
  render(<LedEditor initial={null} onSave={() => {}} onReset={() => {}} />);
  expect(screen.queryByRole("button", { name: "기본으로 되돌리기" })).toBeNull();
  fireEvent.click(btn("1행 1열"));
  expect(btn("기본으로 되돌리기")).toBeTruthy();
});

it("칠하면 '저장하지 않은 변경이 있어요', 같은 내용으로 되돌리면 사라진다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.queryByText("저장하지 않은 변경이 있어요")).toBeNull();
  fireEvent.click(btn("1행 1열"));
  expect(screen.getByText("저장하지 않은 변경이 있어요")).toBeTruthy();
  fireEvent.click(btn("지우개"));
  fireEvent.click(btn("1행 1열"));
  expect(screen.queryByText("저장하지 않은 변경이 있어요")).toBeNull();
});

it("장 시간 단추는 100ms씩, 초로 보인다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={setFrameMs(blankPic(), 0, 400)} onSave={onSave} />);
  expect(screen.getByText("0.4초")).toBeTruthy();
  fireEvent.click(btn("장 시간 늘리기"));
  expect(screen.getByText("0.5초")).toBeTruthy();
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[0].ms).toBe(500);
});

it("'이 장을 뒤로 옮기기'로 장 순서가 바뀌고 옮긴 장을 계속 고른다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={paint(addFrame(blankPic()), 0, 0, 1)} onSave={onSave} />);
  fireEvent.click(btn("1장, 0.1초"));
  expect(btn("이 장을 앞으로 옮기기").disabled).toBe(true);
  fireEvent.click(btn("이 장을 뒤로 옮기기"));
  expect(btn("2장, 0.1초").getAttribute("aria-pressed")).toBe("true");
  expect(btn("이 장을 뒤로 옮기기").disabled).toBe(true);
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.frames[1].px[0]).toBe(1);
  expect(p.frames[0].px[0]).toBe(0);
});

it("고른 색 줄: 색 값이 보이고 한 색이면 '이 색 빼기'가 잠긴다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(screen.getByText("#FFFFFF")).toBeTruthy();
  expect(btn("이 색 빼기").disabled).toBe(true);
  expect(screen.getByLabelText("고른 색 바꾸기")).toBeTruthy();
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledEditor.test.tsx` → 새 · 고친 시험 FAIL
- [ ] **Step 3: 구현** — 위 배치. CSS는 앱 변수(`--side` · `--raise` · `--sunk` · `--line` · `--muted` · `--accent` · `--hw` · `--hw2` · `--hw-rim` · `--thumb-shadow`)만 쓰고 어둡게 보기에서도 맞게. 칠하는 판은 폭 100%, 최대 320px, 정사각형.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 그리고 `pnpm --filter @cubespace/client exec vitest run test/presetLed.test.tsx test/ledScreen.test.tsx` PASS. 단 `ledScreen.test.tsx`의 `"그림 없는 장면은 '지금은 펌웨어 기본 눈' 안내, 그림이 있으면 그 안내 없이 어둡게 보인다는 안내만"`과 `"앱 목록에 지금 창의 앱이 나오고, 앱 그림을 저장하면 led.apps에 들어간다"` 둘은 note가 없어져 FAIL이 맞고 Task 7에서 고친다. 이 둘 말고 FAIL이 있으면 멈추고 보고한다
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 편집기를 세로 한 흐름으로 정리"`

---

### Task 5: 재생 · 앞 장 흐리게

**Files:**

- Modify: `apps/client/src/renderer/parts/LedEditor.tsx`, `apps/client/src/renderer/parts/LedFrames.tsx`, `apps/client/src/renderer/parts/LedEditor.css`
- Test: `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: `prevFrameIndex` (Task 1), `frameAt` (`@cubespace/protocol`)
- Produces: `LedEditor` props에 `onion?: boolean; onOnionChange?: (on: boolean) => void` 추가. 주면 그 값을 쓰고(Task 7의 LED 화면), 안 주면 편집기 안 상태(처음 꺼짐).

재생: 판 아래 "재생"(`aria-pressed`, 2장 미만이면 잠김) · "앞 장 흐리게"(`aria-pressed`). 재생 중에는 `frameAt(pic, 지난 시간)`의 장을 판에 그리고(40ms마다), 칸 누르기는 무시하고, 캡션 앞에 `<span>재생 중 · N / M장</span>`, `LedFrames`의 그 썸네일에 `data-playing`. 반복이 꺼진 그림은 총 시간이 지나면 멈추고 마지막 장을 고른 채로 둔다. 칠하기 말고 다른 편집 · 장 고르기 · 저장을 하면 멈춘다. 앞 장 흐리게: 재생 중이 아니고 켜져 있으면 `prevFrameIndex`의 장에서 켜진 칸 중 지금 장에서 꺼진 칸을 그 색 30% 불투명으로 그리고 `data-ghost` 속성을 단다. 캡션 앞에 `<span>흐린 칸은 N장 · </span>`.

- [ ] **Step 1: 실패하는 시험 쓰기** (`vi.useFakeTimers()`를 이 시험들 안에서 켜고 끝에 끈다)

```ts
const twoFrames = () => paint(paint(addFrame(blankPic()), 0, 0, 1), 1, 1, 1); // 1장 1행1열, 2장 1행2열, 100ms씩

it("앞 장 흐리게: 2장에서 1장의 칸이 흐리게 보이고 저장 그림에는 없다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={twoFrames()} onSave={onSave} />);
  fireEvent.click(btn("2장, 0.1초"));
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(false);
  fireEvent.click(btn("앞 장 흐리게"));
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(true);
  expect(screen.getByText("흐린 칸은 1장 ·", { exact: false })).toBeTruthy();
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames[1].px[0]).toBe(0);
  fireEvent.click(btn("1행 1열")); // 두 장 모두 켜진 칸은 지금 장 색으로, 흐리지 않게
  expect(btn("1행 1열").hasAttribute("data-ghost")).toBe(false);
});

it("앞 장 흐리게: 1장에서는 반복이면 마지막 장, 반복이 꺼지면 없음", () => {
  const { rerender } = render(<LedEditor initial={twoFrames()} onion onSave={() => {}} />);
  expect(btn("1행 2열").hasAttribute("data-ghost")).toBe(true);
  rerender(<LedEditor initial={{ ...twoFrames(), loop: false }} onion onSave={() => {}} />);
  expect(btn("1행 2열").hasAttribute("data-ghost")).toBe(false);
});

it("onion prop을 주면 누를 때 onOnionChange를 부른다", () => {
  const onOnionChange = vi.fn();
  render(<LedEditor initial={twoFrames()} onion={false} onOnionChange={onOnionChange} onSave={() => {}} />);
  fireEvent.click(btn("앞 장 흐리게"));
  expect(onOnionChange).toHaveBeenCalledWith(true);
});

it("재생: 장 시간대로 판이 넘어가고, 재생 중 칠하기는 막힌다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={twoFrames()} onSave={onSave} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(150));
  expect(screen.getByText("재생 중 · 2 / 2장", { exact: false })).toBeTruthy();
  fireEvent.mouseDown(btn("1행 5열"));
  fireEvent.click(btn("멈춤"));
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames.every((f) => f.px[4] === 0)).toBe(true);
});

it("재생 중 장을 빼면 재생이 멈춘다", async () => {
  render(<LedEditor initial={twoFrames()} onSave={() => {}} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(150));
  fireEvent.click(btn("이 장 빼기"));
  expect(btn("재생").getAttribute("aria-pressed")).toBe("false");
  expect(btn("재생").disabled).toBe(true); // 1장만 남음
});

it("반복이 꺼진 그림은 끝까지 재생하면 멈추고 마지막 장을 고른다", async () => {
  render(<LedEditor initial={{ ...twoFrames(), loop: false }} onSave={() => {}} />);
  fireEvent.click(btn("재생"));
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(btn("재생").getAttribute("aria-pressed")).toBe("false");
  expect(btn("2장, 0.1초").getAttribute("aria-pressed")).toBe("true");
});

it("1장짜리 그림은 재생 단추가 잠긴다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  expect(btn("재생").disabled).toBe(true);
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledEditor.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현** — 위 설명대로. 지난 시간은 `Date.now()` 차이로 잰다(가짜 타이머에서도 맞게). 재생 타이머는 `useEffect` 정리 함수로 지운다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 편집기 재생 · 앞 장 흐리게 추가"`

---

### Task 6: 이미지 여러 장 넣기 · 끌어 놓기

**Files:**

- Modify: `apps/client/src/renderer/parts/LedEditor.tsx`, `apps/client/src/renderer/parts/LedEditor.css`
- Test: `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: `insertImages` · `sortImageFiles` · `importNote` (Task 2), `readImageFrames` (`parts/readImage.ts`)

파일 입력에 `multiple`. 고르거나 편집기 뿌리 요소에 끌어 놓은 파일(`dataTransfer.types`에 `"Files"`가 있을 때만 `preventDefault`)을 `sortImageFiles` 순서로 `readImageFrames`(`Promise.allSettled`)해 장을 이어 붙인다. 끼울 자리는 고른 순간의 지금 장(다 읽었을 때 장 수보다 크면 마지막 장으로 줄인다). 다 읽으면 그때 그림에 `insertImages`, `added`가 1 이상이면 지금 장 = `first`(0이면 고른 장 그대로), `importNote` 글을 `role="status"` 한 줄에(안내 줄 자리에) 보이고 다음 편집에서 지운다. 읽은 장이 하나도 없으면 지금처럼 "이미지를 읽지 못했어요"(`role="alert"`). 고른 순간 뒤에 `initial` 내용이 바뀌어 편집기가 새로 시작했으면 결과를 버린다(새로 시작할 때 올리는 번호를 `useRef`로 비교). 파일을 끌고 있는 동안 편집기 위에 "놓으면 이미지가 파일 이름 순서대로 장이 돼요" 덮개(`pointer-events: none`).

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
vi.mock("../src/renderer/parts/readImage", () => ({ readImageFrames: vi.fn() }));
// readImageFrames: 이름에 "red"가 있으면 빨강 8×8 한 장(ms 0), "blue"면 파랑(ms 0), "anim"이면 빨강 70ms · 파랑 80ms 두 장, "bad"면 reject. 앞 파일일수록 늦게 풀리게(예: 이름 길이 × 5ms 기다림) 해서 읽기 끝나는 순서와 상관없이 이름 순서인지 본다
const file = (name: string, type = "image/png") => new File(["x"], name, { type });
const pick = (files: File[]) => fireEvent.change(screen.getByTestId("led-file"), { target: { files } });

it("여러 이미지는 파일 이름 순서(숫자는 크기대로)로 장이 된다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  pick([file("10-blue.png"), file("2-red.png")]);
  expect(await screen.findByText("이미지 2장을 1~2장에 넣었어요.")).toBeTruthy();
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.palette[p.frames[0].px[0] - 1]).toBe("#FF0000");
  expect(p.palette[p.frames[1].px[0] - 1]).toBe("#0000FF");
});

it("그림이 있으면 지금 장 뒤에 끼우고, GIF의 장은 그 파일 자리에 붙는다", async () => {
  const onSave = vi.fn();
  render(<LedEditor initial={paint(blankPic(), 0, 63, 1)} onSave={onSave} />);
  pick([file("2-anim.gif", "image/gif"), file("1-red.png")]);
  expect(await screen.findByText("이미지 3장을 2~4장에 넣었어요.")).toBeTruthy();
  expect(btn("2장, 0.1초").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(btn("저장"));
  const p = onSave.mock.calls[0][0] as LedPic;
  expect(p.frames.map((f) => f.ms)).toEqual([100, 100, 70, 80]);
  expect(p.frames[0].px[63]).toBe(1);
  expect(p.palette[0]).toBe("#FFFFFF");
});

it("못 읽은 파일은 세어 알리고, 하나도 못 읽으면 실패 문구", async () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  pick([file("bad.png"), file("red.png")]);
  expect(await screen.findByText("이미지 1장을 1장에 넣었어요. 1장은 읽지 못했어요.")).toBeTruthy();
  pick([file("bad.png")]);
  expect((await screen.findByRole("alert")).textContent).toBe("이미지를 읽지 못했어요");
  expect(btn("1장, 0.1초")).toBeTruthy(); // 앞에 넣은 한 장 그대로, 늘지 않음
  expect(screen.queryByRole("button", { name: /^2장/ })).toBeNull();
});

it("이미지가 아닌 파일을 끌어 놓으면 아무것도 바뀌지 않는다", async () => {
  const onSave = vi.fn();
  const { container } = render(<LedEditor initial={null} onSave={onSave} />);
  fireEvent.drop(container.firstElementChild!, { dataTransfer: { types: ["Files"], files: [file("memo.txt", "text/plain")] } });
  await act(() => Promise.resolve());
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).frames).toHaveLength(1);
});

it("이미지 파일을 끌어 놓으면 고른 것과 같이 들어간다", async () => {
  const { container } = render(<LedEditor initial={null} onSave={() => {}} />);
  fireEvent.drop(container.firstElementChild!, { dataTransfer: { types: ["Files"], files: [file("red.png")] } });
  expect(await screen.findByText("이미지 1장을 1장에 넣었어요.")).toBeTruthy();
});

it("읽는 동안 initial이 바뀌면 읽은 결과를 버린다", async () => {
  // readImageFrames를 손으로 푸는 Promise로 바꿔, 고른 뒤 rerender(다른 initial) → 풀기 → 새 initial 그대로
});
```

마지막 시험은 주석대로 `let release` 패턴으로 쓴다: 풀고 나서 저장한 그림이 새 `initial`과 같고 결과 글이 없다.

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledEditor.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 이미지 여러 장 넣기 · 끌어 놓기 추가"`

---

### Task 7: LED 화면을 탭 · 큐브 칸 격자로

**Files:**

- Modify: `apps/client/src/renderer/screens/LedScreen.tsx`, `apps/client/src/renderer/screens/LedScreen.css`
- Modify: `apps/client/src/renderer/screens/led/LedList.tsx` (다시 씀)
- Create: `apps/client/src/renderer/screens/led/LedTile.tsx`, `apps/client/src/renderer/screens/led/LedHead.tsx`
- Delete: `apps/client/src/renderer/screens/led/SyncState.tsx` (`LedHead`가 맡는다)
- Test: `apps/client/test/ledScreen.test.tsx`

**Interfaces:**

- Consumes: `appGroups` · `defaultAppPic` · `itemState` · `statusLine` · `padText` (Task 3), `Seg`(`parts/Seg.tsx`), `PicView`, `LedEditor`의 `onion` · `onOnionChange` (Task 5)
- Produces:
  - `LedList` props: `{ s: Snapshot; pick: LedPick; onPick(p: LedPick): void; onResend(): void }` — `<nav aria-label="LED 목록">` 안에 `Seg label="LED 종류"`(상호작용 · 앱 아이콘), 요약 · 범례, 묶음(`<section aria-label={묶음}>` + 제목 "묶음 수"), 맨 아래(상호작용만)
  - `LedTile` props: `{ name: string; pic: LedPic | null; state: ItemState; selected: boolean; onClick(): void }` — 단추 이름 `${name}, ${상태 문구}`, `aria-pressed={selected}`, 어두운 큐브 타일 안 `PicView`(그림 없으면 꺼진 8×8), 파란 점 · 빨간 "!"는 `aria-hidden`
  - `LedHead` props: `{ s: Snapshot; pick: LedPick; onRetry(): void }` — 작은 글 · `<h2>` 이름 · 배지 · 상태 줄(`role="status"`, `retry`면 "다시 올리기" 단추)

`LedScreen`은 `pick`(처음 `{ kind: "scene", scene: 1 }`)과 `onion`(처음 false)을 들고, 목록 | 편집 칸(`<section aria-label="편집">`: `LedHead` + `LedEditor key=…`) 두 칸을 그린다. 탭은 `pick.kind`에서 나오고, 상호작용 묶음 순서는 배열 `["연결", "움직임", "두드림", "배터리", "그 밖"]`로 고정한다(지금 `LedList`의 `Set` 순서는 그 밖이 두드림보다 앞이라 버린다). 묶음 제목은 `<h3>{묶음}<span>{수}</span></h3>`. 탭을 바꾸면 그 탭의 첫 항목(장면: 묶음 순서의 첫 장면, 앱: `withIcon` → `others`의 첫 앱)을 고른다. 앱 칸 그림은 `s.led.apps[앱] ?? defaultAppPic(앱)`. 설정 화면 틀(`.set` · `.sg` · `.sp`)은 더 쓰지 않는다. 넓은 창은 목록 | 편집 칸(약 420px), 좁으면 편집 칸이 아래로(flex-wrap).

- [ ] **Step 1: 시험 고치고 더하기** — 도우미 `const tab = (name: "상호작용" | "앱 아이콘") => fireEvent.click(screen.getByRole("button", { name }))`를 두고:
  - 고침: `"그림 없는 장면은 '지금은 펌웨어 기본 눈' 안내…"` → 미지정에서 `"바꾸지 않았어요. 큐브는 펌웨어 기본 눈을 보여요"`, 찾는 중(그림 있음)에서 그 글이 없고 "큐브가 붙으면 올려요". 두 곳 모두 "큐브에서는 더 어둡게 보여요".
  - 고침: `"앱 목록에 지금 창의 앱이 나오고…"` → `tab("앱 아이콘")` 뒤 카카오톡, `"기본 아이콘이 없어 큐브 등록 아이콘이 떠요"`.
  - 고침: `"고른 장면 · 앱의 올리는 중 · 실패 문구가 보인다"` → 앱 둘 앞에 `tab("앱 아이콘")`, 마지막 줄은 `expect(screen.getByRole("status").textContent).toBe("기본 아이콘을 쓰고 있어요")`.
  - 고침: `"그림을 받지 못하는 패드…"` → 앱 항목 앞에 탭 전환.
  - 더함:

```ts
it("탭을 바꾸면 그 탭의 칸이 보이고 첫 항목을 고른다", async () => {
  renderLed();
  await list();
  expect(screen.queryByRole("button", { name: /^카카오톡, / })).toBeNull();
  tab("앱 아이콘");
  expect(screen.getByRole("button", { name: "카카오톡, 기본 아이콘 없음" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(appGroups(FIXTURES.good!).withIcon[0]);
  expect(screen.queryByRole("button", { name: "모든 큐브에 다시 올리기" })).toBeNull();
  tab("상호작용");
  expect(screen.getByRole("button", { name: "부팅, 기본" }).getAttribute("aria-pressed")).toBe("true");
  const groups = within(await list())
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);
  expect(groups).toEqual(["연결8", "움직임7", "두드림6", "배터리5", "그 밖3"]);
});

it("칸 이름에 상태가 붙고 요약이 바꾼 수를 센다", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  snap.led.scenes[25] = paint(blankPic(), 0, 0, 1);
  snap.ledSync = [{ cubeId: snap.cubes[1].mac4, scene: 25, state: "failed", code: PIC_CODE.cut }];
  renderLed(snap);
  const l = await list();
  expect(l.getByRole("button", { name: "미지정, 바꾼 그림" })).toBeTruthy();
  expect(l.getByRole("button", { name: "흔들기, 큐브에 못 올림" })).toBeTruthy();
  expect(l.getByRole("button", { name: "부팅, 기본" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("29개 중 2개를 바꿨어요. 나머지는 펌웨어 기본 눈을 써요.")).toBeTruthy();
});

it("실패 줄의 '다시 올리기'는 모든 큐브에 다시 올리기와 같다", async () => {
  // 장면 6 실패 줄 + sentScenes → 미지정 고르고 "다시 올리기" → sentScenes가 모두 undefined, 실패 줄 없음
});

it("앞 장 흐리게는 다른 항목으로 옮겨도 켜진 채다", async () => {
  // 미지정 고르고 "앞 장 흐리게" → 찾는 중 고르면 그 단추 aria-pressed="true"
});

it("머리에 묶음 · 이름 · 배지가 보인다", async () => {
  // 미지정(그림 있음) → "상호작용 · 연결", h2 "미지정", 배지 "바꾼 그림"
});
```

주석으로 적은 시험은 위 시험과 같은 모양으로 쓴다.

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledScreen.test.tsx` → FAIL
- [ ] **Step 3: 구현** — 위 설명대로. CSS는 Task 4와 같은 변수만.
- [ ] **Step 4: 통과 확인** — `pnpm --filter @cubespace/client check` 전체 PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: LED 화면을 탭 · 큐브 칸 격자로 정리"`

---

### Task 8: 확인과 인계 (메인 세션)

- [ ] `pnpm format` 뒤 루트 `pnpm check` → 모든 단계 통과(출력 붙이기)
- [ ] `pnpm --filter @cubespace/client preview:web` 뒤 `http://127.0.0.1:5199/led?scn=good`(장면 탭 · 앱 탭 · 칠하고 재생 · 앞 장 흐리게)과 `http://127.0.0.1:5199/presets?scn=good&open=u1`에서 "프리셋 LED 고치기"를 눌러 펼친 LED 편집기를 밝게 · 어둡게 스크린샷. 창을 좁혀 편집 칸이 목록 아래로 내려가는지도 본다. 시안(9절 맨 위 링크)과 다른 곳을 적는다
- [ ] `pnpm dev`(Electron)에서 이미지 여러 장 고르기와 파일 끌어 놓기를 한 번 확인한다. 샌드박스에서 Electron을 못 띄우면 Sungwo에게 확인을 부탁한다
- [ ] diff에 키 · 토큰 · 비밀번호가 없는지 확인(`git diff main...`)
- [ ] `/codex review`(CLAUDE.md 검증), 시험으로 확인된 정확성 지적만 반영
- [ ] PR 인계: 링크, `gh pr merge` 명령(레포 규칙의 병합 방식), 배포 단계(레포 문서 기준, 없으면 없다고)
