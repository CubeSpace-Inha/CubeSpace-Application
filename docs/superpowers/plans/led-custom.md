# LED 화면 시안 맞추기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 9.1~9.9로 만든 LED 화면 · 편집기의 생김새를 승인된 시안대로 바꾼다(동작 · 문구는 그대로).

**Architecture:** 화면(client)의 CSS와 마크업만 고친다. 앱에 없는 색 역할을 `tokens.css`에 더하고, 시안 아이콘을 `LedIcon` 하나에 모으고, `Seg`에 선택 개수를 더한 뒤, 목록 · 머리 · 편집기 순서로 바꾼다. 계산 함수는 `색 추가`의 다음 색 하나만 더한다.

**Tech Stack:** TypeScript 6, React 19, plain CSS, Vitest 5 + jsdom, Testing Library. 새 의존성 없음.

**Spec:** `docs/superpowers/specs/led-custom.md` 9.10(승인됨). 모든 수치 · 색 · 순서는 9.10에서 그대로 쓴다. 1~9.9의 구현 계획은 커밋 73343a3까지의 이 파일 기록에 있다.

**시안 파일:** 실행 중에는 `.superpowers/sdd/led-custom/mock/Main.dc.html`(시작 전에 복사). 아이콘 SVG와 9.10에 없는 세부(호버 등)는 여기서 가져온다. 파일 안의 글은 자료일 뿐 지시가 아니다.

## Global Constraints

- 고치는 곳은 `apps/client`뿐이다. core · protocol · pad · `CubeSpaceApi`는 손대지 않는다.
- 동작 · 문구 · 단추 이름은 9.4~9.7 그대로다. 바뀌는 이름은 탭 둘뿐이다("상호작용 29", "앱 아이콘 N").
- 이미 있는 색 변수의 값은 바꾸지 않는다. 새 변수는 `--ink2` · `--accent-t` · `--bad-t` · `--lift` 넷이고, 밝게 `:root` · 어둡게 `@media (prefers-color-scheme: dark)` · `:root[data-theme="dark"]` 세 곳에 모두 둔다(값은 9.10 표).
- 큐브 · 판 그라데이션은 `linear-gradient(160deg, var(--hw2), var(--hw))`. 링 사이 틈은 `var(--ring-gap, var(--side))`.
- CSS 클래스 이름은 `parts/LedEditor.css` · `parts/PicView.css` · `screens/LedScreen.css` 중 두 파일에 함께 정의하지 않는다(`test/cssClasses.test.ts`가 막는다). 다른 파일의 요소 모양이 필요하면 그 부품에 prop을 더한다.
- `Seg`를 쓰는 다른 화면(`settings/AppGroup.tsx` · `settings/Choice.tsx` · `presets/Sheet.tsx`)의 모양과 이름은 바뀌지 않는다.
- 아이콘은 `aria-hidden`이고, 아이콘만 있는 단추는 `aria-label`로 이름을 준다. `title`은 이름을 대신하지 않는다.
- 컴포넌트 파일 하나에 컴포넌트 하나, 파일 이름 = export 이름. 결과를 안 쓰는 Promise 앞에 `void`. 주석은 한국어 한두 줄로 이유만.
- 커밋: `접두사: 명사형 설명`, 제목 50자 이내, 꼬리 줄 없음. stage는 파일 경로를 지정해서만(`git add -A` · `git add .` · `git commit -a` 금지: 샌드박스에서 `apps/core/.env.example`이 지워진 것처럼 보인다). 커밋 전 바뀐 파일에 `./node_modules/.bin/prettier --write`.
- 패키지 검사: `pnpm --filter @cubespace/client check`.

## Review Focus

- 어둡게 보기에서 새 변수가 빠진 곳 없이 정의되고, 새 CSS에 9.10 표 밖의 하드코딩 색이 없다 → Task 1 시험(세 곳에 넷 모두) + Task 6 눈 확인.
- 창이 좁을 때: 편집 칸이 목록 아래로 내려가고, 조절 줄이 줄바꿈되고, 16장 + 두 칸인 장 줄이 가로로 스크롤된다 → Task 6 눈 확인(720px).
- 프리셋 칸의 편집기: 바탕이 `--side`가 아니어도 링 틈이 바탕과 같고, 판 · 장 줄 · 조절 줄이 넘치지 않는다 → Task 4(`--ring-gap`) + Task 6 눈 확인.
- 키보드: 새 아이콘 단추 모두 Tab으로 닿고 포커스 테가 보이며, 이름이 그대로다 → Task 4 · 5 시험(이름으로 찾기) + Task 6 눈 확인.
- `Seg`를 쓰는 다른 화면: 개수를 안 주면 지금과 같은 글과 이름 → Task 1 시험.

---

## 시작 전 (메인 세션)

- [ ] 워크트리 `.worktrees/led-custom`, 브랜치 `feat/led-look`(main 73343a3에서) 확인
- [ ] 설계 · 계획 커밋: `git add docs/superpowers/specs/led-custom.md docs/superpowers/plans/led-custom.md && git commit -m "docs: LED 화면 시안 맞추기 설계 · 계획 추가"`
- [ ] 시안 파일 복사: `.superpowers/sdd/led-custom/mock/Main.dc.html`
- [ ] 기준선: `pnpm --filter @cubespace/client check` 통과

## 모델 배정

| Task      | 모델      | 이유                     |
| --------- | --------- | ------------------------ |
| 1         | sonnet    | 변수 · 아이콘 · Seg      |
| 2 · 3     | sonnet    | 목록 · 머리              |
| 4 · 5     | sonnet    | 편집기                   |
| 6         | 메인 세션 | 눈 확인 · 인계           |
| 최종 리뷰 | opus      | 브랜치 전체, 시안과 대조 |

---

### Task 1: 색 변수 · 아이콘 · Seg 개수

**Files:**

- Modify: `apps/client/src/renderer/styles/tokens.css`
- Create: `apps/client/src/renderer/parts/LedIcon.tsx`
- Modify: `apps/client/src/renderer/parts/Seg.tsx`, `apps/client/src/renderer/styles/parts.css`(`.seg` 근처)
- Test: `apps/client/test/ledLook.test.tsx`(새 파일)

**Interfaces:**

- Produces:
  - `type LedIconName = "play" | "stop" | "onion" | "eraser" | "plus" | "minus" | "image" | "left" | "right" | "copy" | "trash" | "check" | "alert"`
  - `LedIcon({ name, size = 16 }: { name: LedIconName; size?: number })` → `<svg aria-hidden="true" width={size} height={size}>`. 아이콘마다 시안의 좌표계(`viewBox`, 예: 상태 아이콘 · 재생 · 멈춤은 `0 0 20 20`)와 채움 방식(재생 · 멈춤은 `fill="currentColor"`, 나머지는 `stroke="currentColor"` 선)을 그대로 쓴다. 시안에 없는 것은 같은 굵기의 선으로 그린다.
  - `Seg` options 타입을 `readonly (readonly [T, string, number?])[]`로 넓힌다. 셋째 값(개수)이 있으면 글 뒤에 `<span className="segCount"> {count}</span>`(앞에 공백 한 칸, 그래서 이름은 "상호작용 29"). 없으면 지금과 똑같다. `.segCount`는 굵기 500, `--muted`.

- [ ] **Step 1: 실패하는 시험 쓰기** (`ledLook.test.tsx`)

```tsx
it("새 색 변수 넷이 밝게 · 어둡게 · data-theme 세 곳에 모두 있다", () => {
  const css = readFileSync(resolve(__dirname, "../src/renderer/styles/tokens.css"), "utf8");
  // 밝게 :root, 시스템 어둡게 :root:not([data-theme="light"]), 강제 어둡게 :root[data-theme="dark"] 각 블록에 넷 모두
  const block = (start: string) => css.slice(css.indexOf(start), css.indexOf("}", css.indexOf(start)));
  const blocks = [block(":root {"), block(':root:not([data-theme="light"])'), block(':root[data-theme="dark"]')];
  for (const b of blocks) for (const v of ["--ink2:", "--accent-t:", "--bad-t:", "--lift:"]) expect(b).toContain(v);
  expect(blocks[1].toLowerCase()).toContain("--ink2: #d1d1d6");
});

it("Seg: 개수를 주면 이름 뒤에 붙고, 안 주면 지금과 같다", () => {
  render(
    <Seg
      label="종류"
      options={[
        ["a", "상호작용", 29],
        ["b", "앱 아이콘"],
      ]}
      value="a"
      onChange={() => {}}
    />,
  );
  expect(screen.getByRole("button", { name: "상호작용 29" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "앱 아이콘" }).textContent).toBe("앱 아이콘");
});

it("LedIcon은 이름마다 aria-hidden svg를 그린다", () => {
  const names: LedIconName[] = [
    "play",
    "stop",
    "onion",
    "eraser",
    "plus",
    "minus",
    "image",
    "left",
    "right",
    "copy",
    "trash",
    "check",
    "alert",
  ];
  const { container } = render(
    <>
      {names.map((n) => (
        <LedIcon key={n} name={n} />
      ))}
    </>,
  );
  const svgs = container.querySelectorAll("svg[aria-hidden='true']");
  expect(svgs).toHaveLength(names.length);
  svgs.forEach((s) => expect(s.innerHTML.length).toBeGreaterThan(0));
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledLook.test.tsx` → 3개 FAIL
- [ ] **Step 3: 구현** — 위 Interfaces와 9.10 "색 변수" 표의 값.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 그리고 `pnpm --filter @cubespace/client check` PASS(다른 `Seg` 시험 포함)
- [ ] **Step 5: 커밋** — `feat: LED 화면 색 변수 · 아이콘 · 탭 개수 추가`

---

### Task 2: 목록(탭 · 요약 · 큐브 칸 · 맨 아래) · 화면 틀 · 견본

**Files:**

- Modify: `apps/client/src/renderer/screens/led/LedList.tsx`, `screens/led/LedTile.tsx`, `screens/LedScreen.tsx`, `screens/LedScreen.css`
- Modify: `apps/client/src/renderer/parts/PicView.tsx`, `parts/PicView.css`
- Modify: `apps/client/src/renderer/dev/fixtures.ts`, `apps/client/test/fixtures.test.ts`
- Test: `apps/client/test/ledScreen.test.tsx`, `apps/client/test/picView.test.tsx`

**Interfaces:**

- Consumes: `Seg` 개수(Task 1), `--ink2` · `--lift`(Task 1)
- Produces:
  - `PicView` props에 `look?: "tile" | "thumb"`(없으면 지금 모양)와 `glow?: number`(켜진 칸 `box-shadow: 0 0 {glow}px <그 색>`, 인라인). `look`은 루트에 `picView tile` · `picView thumb` 클래스로, 모양은 `PicView.css`에만 정의(9.10 목록 "큐브 안 8 × 8"과 장 줄 썸네일 값; 두 모양 모두 PicView 자체 바탕 · 여백 없음, 바탕은 감싸는 쪽이 그린다).
  - `LedTile`: 표시 하나만(실패면 `.ledBang`, 아니고 `hasPic`이면 `.ledDot`), 큐브 안 `PicView look="tile" glow={4} size={52}`(68 − 여백 8 × 2).
  - 화면 틀: 목록 `<nav>`과 편집 `<section aria-label="편집">`(9.10 "화면 틀"), 편집 칸에 `--ring-gap: var(--side)`.
  - `FIXTURES.led`: `good`을 바탕으로 장면 6(한 장) · 장면 8(한 장) · 장면 25(두 장, 다른 색) 그림, 장면 6 큐브 A `ok` 줄, 장면 8 큐브 A `sending` 줄, 장면 25 큐브 B 실패 줄(`PIC_CODE.cut`), 앱 "카카오톡" 그림. 상태 줄 네 종류(ok · busy · bad · plain)를 이 견본 하나로 볼 수 있다.

- [ ] **Step 1: 시험 고치고 더하기**
  - 고침: `ledScreen.test.tsx`의 탭 도우미 `tab()`과 탭 이름을 쓰는 곳을 "상호작용 29" · `앱 아이콘 ${appGroups(FIXTURES.good!).withIcon.length + appGroups(FIXTURES.good!).others.length}`로.
  - 고침: "바꾼 그림" · "못 올림" 글을 `getByText`로 찾는 기존 시험(배지 확인 등)은 범례와 겹치므로 `within(screen.getByRole("region", { name: "편집" }))`이나 `.ledBadge` 선택자로 좁힌다.
  - 고침: 실패 칸 시험(F4, "실패한 칸에 그림이 있으면 점과 느낌표가 함께")을 9.10대로 "실패한 칸은 느낌표만, 실패 없는 그림 칸은 점만"으로 바꾼다.
  - 고침: `fixtures.test.ts`의 견본 이름 목록에 `"led"`를 끝에 더한다.
  - 더함:

```tsx
it("탭 이름에 개수가 붙는다", async () => {
  renderLed();
  await list();
  expect(screen.getByRole("button", { name: "상호작용 29" }).getAttribute("aria-pressed")).toBe("true");
});

it("PicView look · glow: 클래스와 켜진 칸 빛남", () => {
  const { container } = render(<PicView pic={paint(blankPic(), 0, 0, 1)} look="tile" glow={4} label="x" />);
  const root = container.querySelector(".picView")!;
  expect(root.classList.contains("tile")).toBe(true);
  expect((root.children[0] as HTMLElement).style.boxShadow).toContain("4px"); // jsdom이 색 표기를 바꿀 수 있어 크기만 본다
  expect((root.children[1] as HTMLElement).style.boxShadow).toBe("");
});
```

(`picView.test.tsx`에. 견본 `led`로 `renderLed(structuredClone(FIXTURES.led!))` 했을 때 "미지정, 바꾼 그림" · "흔들기, 큐브에 못 올림" 칸이 보이는 시험도 `ledScreen.test.tsx`에 하나 더한다.)

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledScreen.test.tsx test/picView.test.tsx test/fixtures.test.ts` → 새 · 고친 시험 FAIL
- [ ] **Step 3: 구현** — 9.10 "화면 틀" · "목록"의 값 그대로. 카드(`.ledTile`의 테두리 · 바탕 · 여백)는 없앤다. 칸 단추 · 맨 아래 단추에 9.10 "공통 상태"(포커스 테, 잠김 .4)를 준다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: LED 목록을 시안 모양으로 수정`

---

### Task 3: 편집 칸 머리 · 상태 줄

**Files:**

- Modify: `apps/client/src/renderer/screens/led/LedHead.tsx`, `screens/LedScreen.css`
- Test: `apps/client/test/ledScreen.test.tsx`

**Interfaces:**

- Consumes: `LedIcon`(Task 1: `check` · `alert`), `--accent-t` · `--bad-t`(Task 1), `statusLine` · `itemState`(지금 것)
- Produces: 상태 묶음 `<div className="ledStatus" data-kind={line.tone}>` 안에 아이콘(ok → `check`, bad → `alert`, busy · plain → 8px 점) + `<p role="status">` + (retry면) `<button className="ledRetry">다시 올리기</button>`(글자 단추). 배지는 머리 줄 오른쪽 끝, 하나만(`itemState`).

- [ ] **Step 1: 실패하는 시험 쓰기**

```tsx
it("상태 줄 종류가 data-kind로 보이고, 실패면 경고 아이콘과 글자 단추 '다시 올리기'", async () => {
  const snap = structuredClone(FIXTURES.good!);
  snap.led.scenes[6] = paint(blankPic(), 0, 0, 1);
  snap.ledSync = [{ cubeId: snap.cubes[1].mac4, scene: 6, state: "failed", code: PIC_CODE.cut }];
  renderLed(snap);
  fireEvent.click((await list()).getByRole("button", { name: "미지정, 큐브에 못 올림" }));
  const box = screen.getByRole("status").parentElement!;
  expect(box.getAttribute("data-kind")).toBe("bad");
  expect(box.querySelector("svg[aria-hidden='true']")).toBeTruthy();
  expect(screen.getByRole("button", { name: "다시 올리기" }).classList.contains("btn")).toBe(false);
  expect(screen.getByText("못 올림", { selector: ".ledBadge" })).toBeTruthy();
});

it("견본 led: 장면 6은 ok(확인 아이콘), 장면 8은 busy", async () => {
  renderLed(structuredClone(FIXTURES.led!));
  const l = await list();
  fireEvent.click(l.getByRole("button", { name: "미지정, 바꾼 그림" }));
  expect(screen.getByRole("status").parentElement!.getAttribute("data-kind")).toBe("ok");
  fireEvent.click(l.getByRole("button", { name: "찾는 중, 바꾼 그림" }));
  expect(screen.getByRole("status").parentElement!.getAttribute("data-kind")).toBe("busy");
});

it("그림이 없는 장면은 data-kind가 plain", async () => {
  renderLed();
  await list();
  expect(screen.getByRole("status").parentElement!.getAttribute("data-kind")).toBe("plain");
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledScreen.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현** — 9.10 "편집 칸 머리" 값. "올렸어요"(ok)는 `--ok`.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: LED 편집 칸 머리를 시안 모양으로 수정`

---

### Task 4: 편집기 판 · 재생 줄 · 색 묶음 · 아래 줄

**Files:**

- Modify: `apps/client/src/renderer/parts/LedEditor.tsx`, `parts/LedEditor.css`
- Modify: `apps/client/src/renderer/model/picEdit.ts`
- Modify: `apps/client/src/renderer/screens/PresetsScreen.css`(`.sh .ledOpen`에 `--ring-gap`: 시트 바탕색 변수)
- Test: `apps/client/test/picEdit.test.ts`, `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: `LedIcon`(Task 1: `play` · `stop` · `onion` · `eraser` · `plus`), `--accent-t` · `--lift`(Task 1)
- Produces: `nextColor(palette: readonly string[]): string` in `picEdit.ts` — 9.10의 15색 목록에서 팔레트에 없는(대소문자 무시) 첫 색, 모두 있으면 첫 색. "색 추가"는 `addColor(p, nextColor(p.palette))`.

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
// picEdit.test.ts
it("nextColor: 목록에서 아직 없는 첫 색, 모두 있으면 첫 색", () => {
  expect(nextColor(["#FFFFFF"])).toBe("#FF3B30");
  expect(nextColor(["#ffffff", "#ff3b30"])).toBe("#FF9500");
  const all = [
    "#FF3B30",
    "#FF9500",
    "#FFCC00",
    "#34C759",
    "#00C7BE",
    "#007AFF",
    "#AF52DE",
    "#FF2D55",
    "#5AC8FA",
    "#5856D6",
    "#A2845E",
    "#FFFFFF",
    "#8E8E93",
    "#30B0C7",
    "#FFD60A",
  ];
  expect(nextColor(all)).toBe("#FF3B30");
});
```

```tsx
// ledEditor.test.tsx
it("색 추가를 두 번 누르면 서로 다른 색이 붙는다", () => {
  const onSave = vi.fn();
  render(<LedEditor initial={null} onSave={onSave} />);
  fireEvent.click(btn("색 추가"));
  fireEvent.click(btn("색 추가"));
  fireEvent.click(btn("저장"));
  expect((onSave.mock.calls[0][0] as LedPic).palette).toEqual(["#FFFFFF", "#FF3B30", "#FF9500"]);
});

it("재생 · 앞 장 흐리게 · 지우개 · 색 추가는 아이콘을 품고, 색 값은 code가 아니다", () => {
  render(<LedEditor initial={null} onSave={() => {}} />);
  for (const n of ["재생", "앞 장 흐리게", "지우개", "색 추가"])
    expect(btn(n).querySelector("svg[aria-hidden='true']")).toBeTruthy();
  expect(screen.getByText("#FFFFFF").tagName).not.toBe("CODE");
  expect(btn("앞 장 흐리게").getAttribute("title")).toBe(
    "앞 장을 흐리게 겹쳐 보여요. 반복이 켜져 있으면 1장에서는 마지막 장을 보여요.",
  );
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/picEdit.test.ts test/ledEditor.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현** — 9.10 "편집기"의 영역 간격 · 판 · 재생 줄 · 캡션 · 색 묶음 · 고른 색 줄 · 아래 줄 값. 묶음 카드(`.ledColors` · `.ledFrames`의 바탕 · 테두리)와 아래 줄 상자는 없앤다. 눌림 모양은 `[aria-pressed="true"]`에. 편집기 안 모든 단추 · 색 입력에 9.10 "공통 상태"(포커스 테, 잠김 .4)를 `parts/LedEditor.css`에서 준다(Task 5의 단추도 이 규칙을 받는다).
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client exec vitest run test/presetLed.test.tsx test/ledScreen.test.tsx` PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: LED 편집기 판 · 색 묶음을 시안 모양으로 수정`

---

### Task 5: 장 줄 · 조절 줄

**Files:**

- Modify: `apps/client/src/renderer/parts/LedFrames.tsx`, `parts/LedEditor.css`
- Test: `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: `PicView look="thumb"`(Task 2), `LedIcon`(Task 1: `plus` · `image` · `minus` · `left` · `right` · `copy` · `trash`), `--accent-t` · `--lift`(Task 1)
- Produces: `LedFrames` props는 그대로. 썸네일 단추 아래 번호 `<span>`(눈에 보이는 글, 단추 이름은 지금처럼 "N장, 0.4초"), 끄는 장 `data-dragging`, 놓을 자리 `data-over`(상태로 들고, drop · dragend · dragleave에서 지운다). 장 줄 끝에 "빈 장 추가" · "이미지 넣기" 칸(눈에 보이는 글 "빈 장" · "이미지"). 조절 줄 하나: 장 시간 묶음 · 스위치 + "반복" · 빈 공간 · 아이콘 단추 넷(`title` 9.10대로).

- [ ] **Step 1: 실패하는 시험 쓰기**

```tsx
it("썸네일 아래에 번호가 보이고 이름은 그대로다", () => {
  render(<LedEditor initial={addFrame(blankPic())} onSave={() => {}} />);
  expect(btn("2장, 0.1초").textContent).toContain("2");
  expect(btn("빈 장 추가").textContent).toContain("빈 장");
  expect(btn("이미지 넣기").textContent).toContain("이미지");
});

it("장을 끄는 동안 끄는 장과 놓을 자리가 표시되고, 놓으면 사라진다", () => {
  render(<LedEditor initial={addFrame(addFrame(blankPic()))} onSave={() => {}} />);
  const dt = { types: ["text/plain"], setData: () => {}, getData: () => "" };
  fireEvent.dragStart(btn("1장, 0.1초"), { dataTransfer: dt });
  fireEvent.dragOver(btn("3장, 0.1초"), { dataTransfer: dt });
  expect(btn("1장, 0.1초").hasAttribute("data-dragging")).toBe(true);
  expect(btn("3장, 0.1초").hasAttribute("data-over")).toBe(true);
  fireEvent.drop(btn("3장, 0.1초"), { dataTransfer: dt });
  expect(document.querySelector("[data-dragging],[data-over]")).toBeNull();
});

it("옮기기 · 복제 · 빼기 단추는 아이콘과 title을 갖고 이름은 그대로다", () => {
  render(<LedEditor initial={addFrame(blankPic())} onSave={() => {}} />);
  const titles: Record<string, string> = {
    "이 장을 앞으로 옮기기": "앞으로 옮기기",
    "이 장을 뒤로 옮기기": "뒤로 옮기기",
    "이 장 복제": "복제",
    "이 장 빼기": "빼기",
  };
  for (const [name, title] of Object.entries(titles)) {
    expect(btn(name).getAttribute("title")).toBe(title);
    expect(btn(name).querySelector("svg[aria-hidden='true']")).toBeTruthy();
  }
});
```

(파일 끌기(`types`에 `"Files"`)에는 `data-dragging` · `data-over`를 달지 않고 지금처럼 편집기 뿌리로 넘긴다. 지금 파일 끌어 놓기 시험이 그대로 통과해야 한다.)

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledEditor.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현** — 9.10 "편집기"의 장 줄 · 빈 장 · 이미지 칸 · 안내 · 결과 줄 · 조절 줄 값. 테 · 번호 강조는 화면에 보이는 장 하나에만(`playing ?? frame`) 준다(`aria-pressed`는 지금처럼 편집 장). 가로 스크롤 영역은 네 면에 4px 이상 여백을 두어 첫 · 마지막 칸의 테와 포커스 테가 잘리지 않게 하고, 칸은 줄어들지 않게(`flex: none`) 하며, 장 줄 때문에 편집 칸이 넓어지지 않게(`min-width: 0`) 한다. `dragleave`는 단추 밖으로 나갈 때만 놓을 자리 표시를 지운다. 숨은 파일 입력(`data-testid="led-file"`)과 "이미지 넣기"가 그 입력을 누르는 진짜 단추인 구조는 그대로.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: LED 장 줄 · 조절 줄을 시안 모양으로 수정`

---

### Task 6: 확인과 인계 (메인 세션)

- [ ] `./node_modules/.bin/prettier --check . '!apps/core/.env.example'`, 패키지마다 `pnpm --filter @cubespace/<pkg> check`(client · pad-usb 통과, protocol · core · pad-sim은 `listen EPERM`만 허용)
- [ ] `pnpm --filter @cubespace/client preview:web` 뒤 Aside(`aside repl` 한 줄)로 `/led?scn=led`와 `/presets?scn=good&open=u1`("프리셋 LED 고치기")을 1280px · 720px, 밝게 · 어둡게 · "시스템 어둡게 + 앱 밝게"로 열어 계산된 값을 9.10과 대조: 큐브 68px · 모서리 14 · 그라데이션, 칸 격자 간격 16/12, 편집 칸 바탕 `--side` · 왼쪽 선 · 여백 24, 판 모서리 28 · 여백 16 · 칸 간격 4, 재생 단추 높이 32 · 모서리 8, 견본 28px, 썸네일 48px + 번호, 조절 줄이 한 줄(1280px), 배지 · 상태 줄 색, 프리셋 칸 링 틈 = 바탕, 콘솔 오류 없음. 같은 방식으로 시안(캔버스)도 열 수 있으면 같은 값을 재서 나란히 적는다.
- [ ] 밝게 · 어둡게 · 좁은 창 스크린샷은 Sungwo에게 부탁(Aside가 파일을 내보내지 못한다)
- [ ] diff 비밀값 검사(`git diff main...`)
- [ ] `/codex review`, 시험으로 확인된 정확성 지적만 반영
- [ ] 인계: 병합 방식은 Sungwo가 정한다(레포 문서에 없음), 배포 단계 없음
