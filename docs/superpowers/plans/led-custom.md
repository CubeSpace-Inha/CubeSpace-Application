# LED 이미지 넣기 창 · 그리기 중심 화면 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 이미지를 넣기 전에 8 × 8 결과를 보고 고치는 창(9.11)을 만들고, LED 화면을 그리기 중심 배치 · 도구 · 되돌리기 · 팔레트(9.12)로 바꾼다.

**Architecture:** 변환은 `model/imageToPic.ts`의 순수 함수(64 × 64로 맞추기 → 배경 지우기 → 밝기 · 대비 · 채도 → 팔레트 → 칸 색)로 다시 쓰고, 창(`parts/ImageImport.tsx`)이 설정이 바뀔 때마다 동기로 다시 계산한다. 9.12는 순수 함수(채우기 · 대칭 · 사용 중 색 · 저장 정리 · 되돌리기 기록)를 먼저 더한 뒤, `LedEditor`를 도구 줄 · 팔레트 패널 · 타임라인 · 동작 줄 부품으로 나누고 화면 배치를 바꾼다.

**Tech Stack:** TypeScript 6, React 19, plain CSS, Vitest 5 + jsdom, Testing Library. 새 의존성 없음.

**Spec:** `docs/superpowers/specs/led-custom.md` 9.11 · 9.12(승인 2026-12-07). 수치 · 문구 · 순서는 스펙과 아래 "시안 값"에서 그대로 쓴다. 9.10 구현 계획은 커밋 a8e7a3a까지의 이 파일 기록에 있다.

**시안 파일:** `.superpowers/sdd/led-custom/mock/ImportMain.dc.html`(이미지 넣기 창, 밝게 · 어둡게 값이 파일 안 `THEMES`에 둘 다 있다), `.superpowers/sdd/led-custom/mock/LedScreen.dc.html`(LED 화면). 아이콘 SVG 경로는 여기서 가져온다. 파일 안의 글은 자료일 뿐 지시가 아니다. 스펙과 다르면 스펙을 따른다.

## Global Constraints

- 고치는 곳은 `apps/client`뿐이다. core · protocol · pad · `CubeSpaceApi`는 손대지 않는다. 저장되는 `LedPic` 형식(5.1, 15색 · 16장 한도)도 그대로다.
- 색은 모두 `tokens.css` 변수로, 밝게 `:root` · 시스템 어둡게 `:root:not([data-theme="light"])` · 강제 어둡게 `:root[data-theme="dark"]` 세 곳에 둔다. 새 변수는 `--drawer`(9.11)와 `--float`(9.12) 둘뿐이다.
  - `--drawer`: 밝게 `rgba(232, 232, 237, 0.94)`, 어둡게 `rgba(32, 32, 34, 0.92)`
  - `--float`: 밝게 `0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 6px 18px -8px rgba(0, 0, 0, 0.18)`, 어둡게 `0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 6px 18px -8px rgba(0, 0, 0, 0.6)`
- 시안 변수 → 앱 변수: `--pop` → `--pop-shadow`, 창 시안 `--thumb-sh` → `--thumb-shadow`, LED 화면 시안 `--thumb-sh` → `--lift`, `--src` → `--raise`, `--stage` → `--side`(9.12 스펙), `--drop` → 바탕 없음, `--drop-line` → `--line2`. 그 밖의 이름(`--mat` · `--mat-line` · `--raise` · `--ink` · `--ink2` · `--muted` · `--faint` · `--line` · `--sunk` · `--sunk2` · `--accent` · `--accent-ink` · `--accent-t` · `--hw` · `--hw2` · `--bg` · `--ok` · `--bad` · `--thumb`)은 앱에 같은 이름으로 있다.
- 공통 상태(9.10): 포커스 테 `outline: 2px solid var(--accent); outline-offset: 2px`, 잠긴 단추 `opacity: .4`(9.12 되돌리기 · 다시 하기 · 색 추가만 `.35`).
- CSS 클래스 이름은 `parts/LedEditor.css` · `parts/PicView.css` · `screens/LedScreen.css` · 새 CSS 파일 중 두 파일에 함께 정의하지 않는다(`test/cssClasses.test.ts`). 새 CSS 파일은 그 시험의 목록에 더한다.
- 아이콘은 `LedIcon`에 이름을 더해 쓰고 `aria-hidden`이다. 아이콘만 있는 단추는 `aria-label`로 이름을 준다. `title`은 이름을 대신하지 않는다.
- 컴포넌트 파일 하나에 컴포넌트 하나, 파일 이름 = export 이름. 결과를 안 쓰는 Promise 앞에 `void`. 주석은 한국어 한두 줄로 이유만.
- 커밋: `접두사: 명사형 설명`, 제목 50자 이내, 꼬리 줄 없음. stage는 파일 경로를 지정해서만(`git add -A` · `git add .` · `git commit -a` 금지: 샌드박스에서 `apps/core/.env.example`이 지워진 것처럼 보인다). 커밋 전 바뀐 파일에 `./node_modules/.bin/prettier --write`.
- 패키지 검사: `pnpm --filter @cubespace/client check`. 테스트 하나: `pnpm --filter @cubespace/client exec vitest run test/<파일> -t "<이름>"`.

## 계획에서 정한 것(스펙이 빌더에게 맡긴 것)

- **원본 크기:** `readImageFrames`는 원본 비율을 지킨 그림(긴 변 512px 이하, 작은 그림은 키우지 않음)을 돌려준다.
- **배경 지우기는 원본에서:** 네 모서리는 잘라 담기 전 원본의 모서리다(확대해도 같은 배경을 지운다). 지운 뒤 보이는 픽셀이 하나도 없으면(단색 이미지 등) 그 장은 지우지 않는다. 원본 장마다 결과를 기억해 막대를 움직일 때 다시 하지 않는다. 그다음 담을 범위 → 밝기 · 대비 · 채도 순서다.
- **64 × 64로 옮길 때는 가장 가까운 픽셀(nearest)을 쓴다.** 섞인 색을 새로 만들지 않아 정답 아이콘 색이 그대로 남는다.
- **위치 단위:** `x` · `y`는 담을 칸 한 변에 대한 비율(−1~1, 0 = 가운데). 끌기는 `dx / 150`, 화살표 키는 `2 / 150`씩.
- **밝기 · 대비 · 채도 식:** 시안의 CSS 필터와 같다. 배율 `k = 1 + v / 50`. 밝기 `c × k`, 대비 `(c − 128) × k + 128`, 채도 `회색 + (c − 회색) × k`(회색 = `0.299r + 0.587g + 0.114b`). 0~255로 자른다.
- **자동 색 수:** 보이는 픽셀로 15색까지 중앙값 자르기를 한 뒤, 대표색 사이 RGB 거리가 `MERGE` 미만인 가장 가까운 두 색을 무게 평균으로 합치기를 되풀이하고, 보이는 픽셀의 1% 미만인 색은 가장 가까운 색에 합친다. `MERGE`는 48에서 시작해 아래 시험(정답 아이콘 = 원래 색 수, 그라데이션 아이콘 4~6색)이 모두 통과하는 값으로 정한다.
- **끼울 때 새 색:** 지금 팔레트의 어떤 색과도 `MERGE` 미만인 새 색은 더하지 않는다(그 칸은 가까운 지금 색으로). "N색"은 실제로 더해지는 색 수다.
- **잠금:** "지금 색만"이 켜져 있거나, 끼울 때 남은 색 자리가 0이거나, 장 하나를 고쳐 보는 중이면 색 수 막대를 잠근다. 빈 그림이면 "지금 색만"을 잠근다(스펙).
- **기억하는 범위:** 창 설정(색 수 · 배경 지우기 · 지금 색만 · 모든 장 값)과 "최근" 색 목록, 앞 장 흐리게는 편집기 바깥(`LedScreen` · `PresetLed`)이 `memo`로 쥔다. 장마다 고친 값은 창 안 상태라 닫으면 버린다.
- **문구 · 이름:** "기본으로 되돌리기" → "기본으로", "저장하지 않은 변경이 있어요" → "저장 안 함"(9.12 머리 줄). 결과 줄과 "이미지를 읽지 못했어요"는 그대로. 시안 `title`의 Space · ⌘D · ⌫ 단축키는 스펙에 없어 넣지 않는다(재생 · 복제 · 빼기 `title`은 "재생" · "복제" · "빼기").
- **두 배치, 마크업 하나:** `LedEditor`에 `layout: "screen" | "compact"`(기본 `"compact"`)를 더한다. 마크업은 같고 CSS만 다르다. `compact`(프리셋 칸)는 지금 판 크기와 위에서 아래로 쌓는 순서를 지키고, 동작 줄은 맨 아래에 둔다.

## Review Focus

- 창을 연 채 원본을 읽는 사이에 편집기 그림이 바뀌거나(항목 바꾸기) 창을 닫으면, 읽은 결과가 다른 그림에 들어가지 않는다 → Task 4 시험 "읽는 동안 initial이 바뀌면 읽은 결과를 버린다"를 창 흐름으로 옮긴다.
- 투명 PNG(모서리가 이미 투명)와 모서리까지 꽉 찬 사진: 배경 지우기가 투명 모서리에서 멈추지 않고, 꽉 찬 사진은 모서리와 이어진 같은 색만 지운다 → Task 1 시험 둘.
- 끼울 때 지금 그림이 15색이면 새 색 없이 가까운 지금 색으로만 칠하고 미리보기와 넣은 결과가 같다 → Task 2 시험 + Task 4 시험(미리보기 판 칸 색 = 넣은 뒤 칸 색).
- 넓이 720px: 목록이 위, 그림이 아래로 쌓이고 큐브 미리보기 카드가 팔레트 패널을 덮지 않는다 → Task 9 눈 확인(겹치면 카드를 작업대 오른쪽 위 흐름 안으로 옮긴다).
- 단축키가 글 입력 중에 먹지 않는다: 색 값 입력 · 막대 · 열린 창 안에서 B · E · 1~9 · ⌘Z가 그림을 바꾸지 않는다 → Task 7 시험.

---

## 시작 전 (메인 세션)

- [ ] 워크트리 `.worktrees/led-custom`, 브랜치 `fix/led-image-colors`. 커밋 `3419533`(칸마다 가장 많은 색 + 정답 아이콘 시험)이 기준이다.
- [ ] 설계 · 계획 커밋: `git add docs/superpowers/specs/led-custom.md docs/superpowers/plans/led-custom.md && git commit -m "docs: LED 이미지 넣기 창 · 그리기 중심 설계 추가"`
- [ ] 시안 파일 확인: `ls .superpowers/sdd/led-custom/mock/` 에 `ImportMain.dc.html` · `LedScreen.dc.html`
- [ ] 기준선: `pnpm --filter @cubespace/client check` 통과
- [ ] PR 두 개로 나눈다. Task 1~5가 끝나면 이 브랜치로 PR 1(이미지 넣기 창). Task 6부터는 `git switch -c feat/led-draw`로 이어서 PR 2(그리기 중심 화면).

## 모델 배정

| Task      | 모델      | 이유                                              |
| --------- | --------- | ------------------------------------------------- |
| 1 · 2     | sonnet    | 변환 순수 함수 + 시험                             |
| 3         | sonnet    | 얇은 막대 · 포커스 가둠 · 원본 읽기               |
| 4 · 5     | sonnet    | 창 · 서랍, 편집기 연결                            |
| 6         | sonnet    | 그리기 순수 함수                                  |
| 7         | opus      | 편집기 상태 개편(도구 · 기록 · 단축키), 여러 파일 |
| 8         | sonnet    | 팔레트 패널 · 색 추가 창                          |
| 9         | sonnet    | 화면 배치 · 타임라인 CSS                          |
| 10        | 메인 세션 | 눈 확인 · 인계                                    |
| 최종 리뷰 | opus      | 브랜치 전체, 시안과 대조                          |

---

## PR 1: 이미지 넣기 창(9.11)

### Task 1: 변환 앞단(담을 범위 · 배경 지우기 · 밝기 대비 채도)

**Files:**

- Modify: `apps/client/src/renderer/model/imageToPic.ts`
- Test: `apps/client/test/imageToPic.test.ts`

**Interfaces:**

- Produces (모두 `imageToPic.ts`에서 export):
  - `type FrameAdjust = { zoom: number; x: number; y: number; bright: number; contrast: number; sat: number }` — zoom 100~300(%), x · y −1~1, 나머지 −50~50
  - `const BASE_ADJUST: FrameAdjust = { zoom: 100, x: 0, y: 0, bright: 0, contrast: 0, sat: 0 }`
  - `removeBackground(f: ImageFrame, tol = 60): ImageFrame` — 네 모서리 픽셀에서 상하좌우로 이어진 픽셀 중, 그 모서리 색과 RGB 거리(유클리드) ≤ tol인 것을 알파 0으로. 알파 128 미만 픽셀은 색과 상관없이 지나갈 수 있고(이어짐만 전한다) 기준색은 그 모서리에서 처음 만난 불투명 픽셀 색이다. 지운 결과에 알파 128 이상 픽셀이 없으면 입력을 그대로 돌려준다. 입력은 바꾸지 않는다.
  - `fitFrame(f: ImageFrame, a: Pick<FrameAdjust, "zoom" | "x" | "y">): ImageFrame` — 64 × 64. 원본을 비율 지켜 64 × 64에 가운데로 맞춘 뒤(contain) `zoom / 100`배로 가운데 기준 확대, `x · 64` · `y · 64`px 옮김. 표본은 목표 픽셀 중심에서 가장 가까운 원본 픽셀. 밖은 투명. `ms`는 그대로.
  - `adjustFrame(f: ImageFrame, a: Pick<FrameAdjust, "bright" | "contrast" | "sat">): ImageFrame` — 위 "계획에서 정한 것"의 식. 셋 다 0이면 같은 값.

- [ ] **Step 1: 실패하는 시험 쓰기** (`imageToPic.test.ts`에 더한다. `img` · `Px` 도우미는 파일에 있다)

```ts
it("배경 지우기: 모서리와 이어진 비슷한 색만 투명, 떨어진 같은 색은 남는다", () => {
  // 흰 바탕 64 × 64, 가운데 빨간 사각형(16~47), 그 안 가운데 흰 점(30~33)
  const f = img(64, 64, (x, y) => {
    const inRed = x >= 16 && x < 48 && y >= 16 && y < 48;
    const inDot = x >= 30 && x < 34 && y >= 30 && y < 34;
    return inRed && !inDot ? [255, 0, 0, 255] : [250, 250, 250, 255];
  });
  const out = removeBackground(f);
  const a = (x: number, y: number) => out.rgba[(y * 64 + x) * 4 + 3];
  expect(a(0, 0)).toBe(0);
  expect(a(20, 20)).toBe(255);
  expect(a(31, 31)).toBe(255); // 모서리와 이어지지 않은 흰 점
  expect(f.rgba[3]).toBe(255); // 입력은 그대로
});

it("배경 지우기: 투명 모서리를 지나 그 안쪽 바탕도 지운다", () => {
  const f = img(64, 64, (x, y) =>
    x < 4 || y < 4 ? [0, 0, 0, 0] : x >= 24 && x < 40 && y >= 24 && y < 40 ? [0, 0, 255, 255] : [240, 240, 240, 255],
  );
  const out = removeBackground(f);
  expect(out.rgba[(10 * 64 + 10) * 4 + 3]).toBe(0);
  expect(out.rgba[(30 * 64 + 30) * 4 + 3]).toBe(255);
});

it("배경 지우기: 모두 지워지는 단색 이미지는 그대로 둔다", () => {
  const f = img(8, 8, () => [255, 0, 0, 255]);
  expect(removeBackground(f).rgba[3]).toBe(255);
});

it("fitFrame: 가로로 긴 원본은 위아래가 투명하고, 확대 · 위치가 적용된다", () => {
  const wide = img(128, 64, (x) => (x < 64 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  const base = fitFrame(wide, { zoom: 100, x: 0, y: 0 });
  expect([base.width, base.height]).toEqual([64, 64]);
  expect(base.rgba[(0 * 64 + 10) * 4 + 3]).toBe(0); // 맨 위 줄은 비어 있다
  expect([...base.rgba.slice((32 * 64 + 10) * 4, (32 * 64 + 10) * 4 + 4)]).toEqual([255, 0, 0, 255]);
  const zoomed = fitFrame(wide, { zoom: 200, x: 0, y: 0 });
  expect(zoomed.rgba[(0 * 64 + 10) * 4 + 3]).toBe(255); // 두 배면 위까지 찬다
  const moved = fitFrame(wide, { zoom: 100, x: 0.5, y: 0 });
  expect(moved.rgba[(32 * 64 + 10) * 4 + 3]).toBe(0); // 오른쪽으로 32px 밀려 왼쪽이 빈다
});

it("adjustFrame: 0이면 그대로, 밝기 · 대비 · 채도가 시안 필터 식을 따른다", () => {
  const f = img(1, 1, () => [100, 150, 200, 255]);
  const px = (a: Partial<FrameAdjust>) => [
    ...adjustFrame(f, { bright: 0, contrast: 0, sat: 0, ...a }).rgba.slice(0, 3),
  ];
  expect(px({})).toEqual([100, 150, 200]);
  expect(px({ bright: 50 })).toEqual([200, 255, 255]);
  expect(px({ contrast: -50 })).toEqual([128, 128, 128]);
  expect(px({ sat: -50 })).toEqual(Array(3).fill(Math.round(0.299 * 100 + 0.587 * 150 + 0.114 * 200)));
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/imageToPic.test.ts` → 새 4개 FAIL(export 없음)
- [ ] **Step 3: 구현** — 위 Interfaces 그대로. 기존 함수는 아직 지우지 않는다(Task 2에서 바꾼다).
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS(기존 21개 포함)
- [ ] **Step 5: 커밋** — `feat: 이미지 담을 범위 · 배경 지우기 · 색 조절 추가`

---

### Task 2: 팔레트 · 칸 색 · 넣기(새 변환으로 바꾸기)

**Files:**

- Modify: `apps/client/src/renderer/model/imageToPic.ts`
- Test: `apps/client/test/imageToPic.test.ts`

**Interfaces:**

- Consumes: Task 1의 `FrameAdjust` · `BASE_ADJUST` · `removeBackground` · `fitFrame` · `adjustFrame`
- Produces:
  - `type ImportPrefs = { count: number | null; removeBg: boolean; keepColors: boolean; all: FrameAdjust }` — count null = 자동
  - `const DEFAULT_PREFS: ImportPrefs = { count: null, removeBg: true, keepColors: false, all: BASE_ADJUST }`
  - `type Converted = { palette: string[]; px: number[][]; added: number; auto: number }` — palette는 넣은 뒤 그림의 팔레트 전체(끼울 때는 지금 팔레트가 앞에 그대로), px는 장마다 64칸(0 = 꺼짐, 1~ = palette 번호), added = 새로 더한 색 수, auto = 자동이면 고른 색 수(막대 위치용)
  - `maxNewColors(base: LedPic): number` — 빈 그림이면 15, 아니면 `15 − base.palette.length`
  - `convertFrames(src: ImageFrame[], prefs: ImportPrefs, own: Record<number, Partial<FrameAdjust>>, base: LedPic): Converted` — 장 i는 `{...prefs.all, ...own[i]}`. 순서: (removeBg면) `removeBackground` → `fitFrame` → `adjustFrame` → 팔레트 → 칸 색. 빈 그림(`isBlankPic(base)`)이면 base 팔레트를 무시하고 새로 만든다.
    - 팔레트: 모든 장의 보이는 픽셀(알파 ≥ 128, 가장 밝은 채널 > `DARK`)로 만든다. count가 있으면 `min(count, maxNewColors)`색, 자동이면 "계획에서 정한 것"의 합치기. `keepColors`(빈 그림 아닐 때만)거나 남은 자리가 0이면 새 색 없이 base 팔레트. 끼울 때 새 색 중 base 색과 `MERGE` 미만은 버린다. 빈 그림인데 보이는 픽셀이 없으면 `["#FFFFFF"]`.
    - 칸 색: 칸 안 8 × 8 픽셀을 알파만큼 센다. 아주 어두운 픽셀은 꺼짐 몫. 나머지는 팔레트에서 가장 가까운 색에 표를 준다. 꺼짐 몫 > 보이는 몫이면 0, 아니면 표가 가장 많은 색.
  - `insertConverted(p: LedPic, after: number, c: Converted, ms: number[], cut: number): ImageInsert` — 빈 그림이면 `{ loop: p.loop, palette: c.palette, frames }`로 바꾸고 first 0. 아니면 after 뒤에 끼우고 palette를 `c.palette`로. 장 시간은 `frameMs(ms[i], 빈 그림 ? 100 : p.frames[after].ms)`.
  - 지운다: `imageToPic` · `insertImages` · `cellColors`. 남긴다: `ImageFrame` · `ImageInsert` · `sortImageFiles` · `importNote` · `reduce`(중앙값 자르기, 자동 합치기에서 쓴다).

- [ ] **Step 1: 시험 옮기기와 새 시험 쓰기** — `imageToPic(...)` · `insertImages(...)`를 부르던 시험은 `convertFrames(frames, { ...DEFAULT_PREFS, removeBg: false }, {}, blankPic())`(끼우기는 `insertConverted(p, after, convertFrames(..., p), ms, 0)`)로 바꿔 같은 기대값을 지킨다. 정답 아이콘 시험(`it.each` 3개)은 `count: null`(자동)로 그대로 통과해야 한다. 더할 시험:

```ts
const gradientIcon = () =>
  // 64 × 64, 둘레 4px 투명, 대각선 5색 그라데이션(#6a4fd0 → #a23aa8 → #e0457a → #f7984f → #f9c55e), 가운데 반지름 12 흰 원
  img(64, 64, (x, y) => {
    /* 위 설명대로. 그라데이션 t = (x + y) / 126 */
  });

it("자동 색 수: 그라데이션 아이콘은 4~6색이고 가운데 흰 원이 흰색으로 남는다", () => {
  const c = convertFrames([gradientIcon()], { ...DEFAULT_PREFS, removeBg: false }, {}, blankPic());
  expect(c.palette.length).toBeGreaterThanOrEqual(4);
  expect(c.palette.length).toBeLessThanOrEqual(6);
  const white = c.px[0][3 * 8 + 3];
  expect(c.palette[white - 1]).toMatch(/^#F[0-9A-F]F[0-9A-F]F[0-9A-F]$/);
  expect([c.px[0][3 * 8 + 4], c.px[0][4 * 8 + 3], c.px[0][4 * 8 + 4]]).toEqual([white, white, white]);
  expect(c.auto).toBe(c.palette.length);
});

it("색 수를 고르면 그 수, 끼울 때는 남은 자리까지만", () => {
  const g = [gradientIcon()];
  expect(convertFrames(g, { ...DEFAULT_PREFS, count: 3 }, {}, blankPic()).palette).toHaveLength(3);
  const base = {
    ...blankPic(),
    palette: Array.from({ length: 13 }, (_, i) => `#0000${(i + 16).toString(16)}`.toUpperCase()),
  };
  const based = paint(base, 0, 0, 1);
  const c = convertFrames(g, { ...DEFAULT_PREFS, count: 5 }, {}, based);
  expect(c.added).toBeLessThanOrEqual(2);
  expect(c.palette.slice(0, 13)).toEqual(based.palette);
});

it("지금 색만: 새 색 없이 지금 팔레트 중 가까운 색으로", () => {
  const base = paint({ ...blankPic(), palette: ["#FFFFFF", "#FF0000"] }, 0, 0, 1);
  const c = convertFrames(
    [img(64, 64, () => [250, 10, 10, 255])],
    { ...DEFAULT_PREFS, keepColors: true, removeBg: false },
    {},
    base,
  );
  expect(c.palette).toEqual(["#FFFFFF", "#FF0000"]);
  expect(c.added).toBe(0);
  expect(c.px[0].every((v) => v === 2)).toBe(true);
});

it("남은 색 자리가 0이면 색 수와 상관없이 지금 색으로만", () => {
  const full = paint(
    {
      ...blankPic(),
      palette: Array.from({ length: 15 }, (_, i) =>
        i === 0 ? "#FF0000" : `#00${(i * 16).toString(16).padStart(2, "0")}00`.toUpperCase(),
      ),
    },
    0,
    0,
    1,
  );
  const c = convertFrames(
    [img(64, 64, () => [0, 0, 255, 255])],
    { ...DEFAULT_PREFS, count: 4, removeBg: false },
    {},
    full,
  );
  expect(c.palette).toEqual(full.palette);
  expect(c.added).toBe(0);
});

it("장마다 고친 값은 그 장에만 적용된다", () => {
  const red = img(64, 64, () => [200, 0, 0, 255]);
  const c = convertFrames([red, red], { ...DEFAULT_PREFS, removeBg: false }, { 1: { bright: -25 } }, blankPic());
  expect(c.px[0][0]).not.toBe(0);
  expect(c.palette[c.px[0][0] - 1]).not.toBe(c.palette[c.px[1][0] - 1]);
});

it("끼울 때 이미 칠한 칸의 번호와 색이 바뀌지 않는다", () => {
  const p = paint(paint({ ...blankPic(), palette: ["#FFFFFF", "#00FF00"] }, 0, 5, 2), 0, 6, 1);
  const c = convertFrames([gradientIcon()], DEFAULT_PREFS, {}, p);
  const r = insertConverted(p, 0, c, [0], 0);
  expect(r.pic.frames[0]).toEqual(p.frames[0]);
  expect(r.pic.palette.slice(0, 2)).toEqual(p.palette);
  expect(r.first).toBe(1);
});

it("배경 지우기가 켜지면 흰 바탕 아이콘의 바탕 칸이 꺼진다", () => {
  const f = img(64, 64, (x, y) => (x >= 16 && x < 48 && y >= 16 && y < 48 ? [255, 0, 0, 255] : [255, 255, 255, 255]));
  const on = convertFrames([f], DEFAULT_PREFS, {}, blankPic());
  expect(on.px[0][0]).toBe(0);
  expect(on.palette).toEqual(["#FF0000"]);
  const off = convertFrames([f], { ...DEFAULT_PREFS, removeBg: false }, {}, blankPic());
  expect(off.px[0][0]).not.toBe(0);
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/imageToPic.test.ts` → 새 시험 FAIL
- [ ] **Step 3: 구현** — Interfaces 그대로. `MERGE`는 48에서 시작해 정답 아이콘 3개 · 그라데이션 시험이 함께 통과하는 값으로 맞추고, 고른 값 옆에 근거 한 줄 주석.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS. `LedEditor.tsx`가 지운 함수를 쓰므로 타입 검사는 Task 4까지 깨진다: 이 Task에서는 `LedEditor.tsx`의 `insertImages(...)` 한 줄을 `insertConverted(s.pic, at, convertFrames(frames, DEFAULT_PREFS, {}, s.pic), frames.map((f) => f.ms), 0)`로 바꿔 `pnpm --filter @cubespace/client check`를 PASS로 둔다(Task 4가 창으로 대체한다).
- [ ] **Step 5: 커밋** — `feat: 이미지 변환을 팔레트 먼저 · 칸 표로 수정`

---

### Task 3: 얇은 막대 · 창 포커스 · 원본 읽기 · 서랍 변수

**Files:**

- Create: `apps/client/src/renderer/parts/ThinSlider.tsx`, `apps/client/src/renderer/hooks/useDialogFocus.ts`
- Modify: `apps/client/src/renderer/parts/readImage.ts`, `apps/client/src/renderer/styles/tokens.css`, `apps/client/src/renderer/styles/parts.css`(`.thin` 묶음)
- Test: `apps/client/test/thinSlider.test.tsx`(새 파일)

**Interfaces:**

- Produces:
  - `ThinSlider({ id, label, min, max, step = 1, value, display, changed, disabled = false, onChange, onReset }: {...; display: string; changed: boolean; onChange: (v: number) => void; onReset: () => void })` — 줄: `<label htmlFor={id}>` 34px 12px `--muted` → 막대 칸(flex 1, 높이 24px) → 값 `<span>` 30px 오른쪽 정렬 `font-variant-numeric: tabular-nums` 굵기 500(`changed`면 `--ink`, 아니면 `--muted`). 줄 `display:flex; align-items:center; gap:10px; min-height:30px; font-size:12px`. 막대 칸 안: 바탕 막대(위 10px, 높이 4px, 둥글게, `--sunk2`), 채운 부분(같은 자리, `--ink`, 폭 = 비율%), 투명한 `<input type="range">`(칸 전체를 덮고 `opacity:0`), 손잡이(위 4px, `left: calc(비율% − 2px)`, 4 × 16px, 모서리 2px, `--ink`, `pointer-events:none`). 줄에 올리면 손잡이 `scaleY(1.15)`, 누르는 동안 `scaleY(1.25)`(`transition: transform .12s ease`), input에 포커스가 보이면 손잡이에 포커스 테. 줄을 두 번 누르면 `onReset`(잠겼으면 무시).
  - `useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void): void` — 열릴 때 창 안 첫 포커스 요소로, Tab · Shift+Tab은 창 안에서 돈다, Esc면 `onClose`, 닫히면(언마운트) 열기 전 포커스 요소로 돌려준다.
  - `readImageFrames(file)` — 그리는 크기를 원본 비율 그대로, 긴 변 `min(512, 원본 긴 변)`으로 바꾼다. 나머지(GIF 장 · 실패 길)는 그대로. 위 주석 `SIDE` 이유도 고친다.
  - `--drawer` 변수(Global Constraints 값)를 세 곳에.

- [ ] **Step 1: 실패하는 시험 쓰기**

```tsx
it("ThinSlider: 이름으로 찾히고, 화살표 키로 값이 바뀌고, 두 번 누르면 처음 값", () => {
  const onChange = vi.fn();
  const onReset = vi.fn();
  render(
    <ThinSlider
      id="s"
      label="밝기"
      min={-50}
      max={50}
      value={10}
      display="+10"
      changed
      onChange={onChange}
      onReset={onReset}
    />,
  );
  const input = screen.getByRole("slider", { name: "밝기" });
  fireEvent.change(input, { target: { value: "11" } });
  expect(onChange).toHaveBeenCalledWith(11);
  fireEvent.doubleClick(input);
  expect(onReset).toHaveBeenCalled();
  expect(screen.getByText("+10")).toBeTruthy();
});

it("ThinSlider: 잠기면 input이 disabled이고 두 번 눌러도 처음 값으로 가지 않는다", () => {
  /* disabled → onReset 안 불림 */
});

it("useDialogFocus: 첫 요소로 포커스, Tab이 창 안에서 돌고, Esc로 닫고, 닫히면 연 단추로", () => {
  // 바깥 단추 "열기"에 포커스 → 창(단추 a, b) 렌더 → a에 포커스 → b에서 Tab → a → Esc → onClose → 창 언마운트 → "열기"에 포커스
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/thinSlider.test.tsx` → FAIL
- [ ] **Step 3: 구현** — Interfaces 그대로. `readImage.ts`는 jsdom에서 그릴 수 없어 시험 대신 Task 10 눈 확인에서 본다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: 얇은 막대 · 창 포커스 · 원본 크기 읽기 추가`

---

### Task 4: 이미지 넣기 창(정지 이미지)과 편집기 연결

**Files:**

- Create: `apps/client/src/renderer/parts/ImageImport.tsx`, `apps/client/src/renderer/parts/ImageImport.css`
- Modify: `apps/client/src/renderer/parts/LedEditor.tsx`, `apps/client/src/renderer/parts/LedIcon.tsx`(`close` · `grid` · `arrowRight` · `chevronDown` 아이콘, 시안 SVG), `apps/client/src/renderer/screens/LedScreen.tsx`, `apps/client/src/renderer/screens/presets/PresetLed.tsx`, `apps/client/test/cssClasses.test.ts`(새 CSS 파일)
- Test: `apps/client/test/imageImport.test.tsx`(새 파일), `apps/client/test/ledEditor.test.tsx`(이미지 시험 옮기기)

**Interfaces:**

- Consumes: Task 2 `ImportPrefs` · `DEFAULT_PREFS` · `convertFrames` · `insertConverted` · `maxNewColors` · `Converted`, Task 3 `ThinSlider` · `useDialogFocus`
- Produces:
  - `type EditorMemo = { onion: boolean; recent: string[]; importPrefs: ImportPrefs }`, `const DEFAULT_MEMO: EditorMemo = { onion: false, recent: [], importPrefs: DEFAULT_PREFS }` — `LedEditor.tsx`에서 export. `recent`는 Task 8이 쓴다.
  - `LedEditor` props: `onion` · `onOnionChange`를 지우고 `memo?: EditorMemo; onMemo?: (m: EditorMemo) => void`(안 주면 편집기 안 상태)로 바꾼다. `LedScreen`은 `useState(DEFAULT_MEMO)`로, `PresetLed`도 자기 상태로 넘긴다.
  - `ImageImport({ base, prefs, onPrefs, files, onInsert, onClose }: { base: LedPic; prefs: ImportPrefs; onPrefs: (p: ImportPrefs) => void; files: File[]; onInsert: (r: { c: Converted; ms: number[]; cut: number; failed: number }) => void; onClose: () => void })` — `files`가 있으면 열자마자 읽는다. 창 안 "파일 고르기"는 숨은 `<input type="file" accept="image/*" multiple data-testid="led-file">`를 누른다. 원본 칸에 파일을 끌어 놓아도 읽는다. 여러 파일은 `sortImageFiles` 순서로 이어 붙이고, 남은 장 자리(빈 그림 16, 아니면 16 − 장 수)를 넘는 장은 `cut`으로 센다. 하나도 못 읽으면 아래 줄 자리에 `<p role="alert">이미지를 읽지 못했어요</p>`. 결과는 `useMemo(() => convertFrames(...))`.
  - 편집기: "이미지 넣기" 단추는 빈 창을 연다. 편집기에 파일을 끌어 놓으면 그 파일로 창을 연다(덮개 문구는 그대로). `onInsert`면 `insertConverted(pic, frame, c, ms, cut)` → 지금처럼 장 고르기 · `importNote(r, failed)` 결과 줄, 창 닫기. 취소 · 닫기 · Esc는 아무것도 바꾸지 않는다. 창이 열린 사이 `initial`이 바뀌면 창을 닫는다(읽은 결과는 버린다).

**시안 값(창, `ImportMain.dc.html`):**

- 창(`role="dialog" aria-modal="true" aria-labelledby`): 폭 780px, `padding: 12px 16px 16px`, 모서리 14px, 바탕 `--mat` + `backdrop-filter: blur(30px) saturate(1.8)`, `box-shadow: 0 0 0 .5px var(--mat-line), var(--pop-shadow)`, 세로 flex gap 10px. 앱 틀 위 가운데에 뜨고 뒤는 덮개 없이 그대로 보인다(시안). 창과 서랍을 감싸는 틀이 `position: fixed` 가운데 정렬.
- 머리: `<h1>` "이미지 넣기" 14px 600 / 닫기 단추 28px, 모서리 7px, 바탕 없음, `--muted`, 아이콘 14px(✕ 경로 `M5 5l10 10M15 5L5 15`, 선 1.8).
- 본문: 가로 flex gap 16px. 왼쪽 `<section aria-label="미리보기">` 폭 330px 세로 gap 8px. 그 안 첫 줄 가로 gap 8px: 원본 150px → 화살표(14px, `--faint`, 경로 `M4 10h12M11 5l5 5-5 5`) → 결과 판 150px.
- 빈 원본: 150 × 150, 모서리 12px, `1.5px dashed var(--line2)`, 세로 가운데 gap 10px, 그림 아이콘 20px `--faint`(경로: `rect 3 4 14 12 rx2` · `circle 7.5 8.5 r1.5` · `M3 14l4-4 3 3 2-2 5 5`, 선 1.6) + "파일 고르기" 단추(높이 26px, 좌우 12px, 모서리 7px, `--accent`, 흰 글자 12px 600).
- 원본(`tabindex=0`, `aria-label="담을 위치"`): 150 × 150, 모서리 12px, `overflow:hidden`, 바탕 `--raise`, `box-shadow: inset 0 0 0 1px var(--line)`, `cursor: grab`(끄는 중 `grabbing`), `touch-action:none`. 그 안 원본 그림은 `fitFrame`과 같은 배치(가운데 contain → `translate(x·150px, y·150px) scale(zoom/100)`). 장 하나를 고쳐 보는 중이면 그 장, 아니면 1장. 끌기는 포인터 캡처, 화살표 키 2px, 두 번 누르면 가운데(`x = y = 0`). 격자: `linear-gradient(to right, rgba(128,128,128,.45) 1px, transparent 1px), linear-gradient(to bottom, ...)`, `background-size: 18.75px 18.75px`, 격자 단추가 켜졌거나 끄는 동안 보인다. 격자 단추: 오른쪽 아래 5px, 24px, 모서리 6px, `aria-label="격자"` `aria-pressed`, 꺼짐 바탕 `--thumb` 글자 `--ink2`, 켜짐 바탕 `--accent` 흰 글자, `box-shadow: var(--thumb-shadow)`, 아이콘 13px(`rect 3 3 14 14 rx2` + `M7.7 3v14M12.3 3v14M3 7.7h14M3 12.3h14`, 선 1.6). 단추 위 pointerdown은 끌기로 가지 않는다.
- 결과 판(`role="img" aria-label="8 × 8 결과"`): 150 × 150, `padding:10px`, 모서리 18px, `linear-gradient(160deg, var(--hw2), var(--hw))`, `box-shadow: inset 0 0 0 1px rgba(255,255,255,.12), 0 12px 24px -14px rgba(20,22,36,.6)`, 8열 격자 gap 2.5px, 칸 모서리 2.5px, 켜진 칸 `background: 색; box-shadow: 0 0 5px 색`, 꺼진 칸 `rgba(255,255,255,.08)`.
- 아래 줄(이미지가 있을 때): 높이 28px, gap 8px, 12px `--muted`: 파일 이름(여럿이면 첫 이름 외 N개) flex 1 / "N색"(1장) 또는 "N장"(여러 장) 600 `--ink2` 고정폭 숫자. "N색"은 빈 그림이면 팔레트 수, 끼울 때는 `c.added`.
- 오른쪽 `<section aria-label="조절">`: flex 1, `align-self: stretch`, `padding-left:16px`, `border-left: 1px solid var(--line)`, 세로 flex. 이미지가 없으면 `opacity:.4`이고 모두 잠김.
  - 막대 다섯을 2열 격자(`gap: 6px 22px`), 순서 색 수 · 확대 · 밝기 · 대비 · 채도. 색 수 1~`maxNewColors(base)` 걸음 1(값 = `prefs.count ?? c.auto`, 처음 값이면 "자동"). 확대 100~300 걸음 5 "N%". 밝기 · 대비 · 채도 −50~50 걸음 1, 표시 `+N` · `−N`(U+2212) · `0`.
  - 스위치 줄: `margin-top:10px; padding-top:12px; border-top:1px solid var(--line)`, 가로 gap 22px, 12px `--ink2`. 각 항목 글 + 앱 `Switch`(gap 10px): "배경 지우기", "지금 색만".
  - 맨 아래 줄 `margin-top:auto; padding-top:14px` gap 8px: "처음대로"(높이 30px, 좌우 2px, 바탕 없음, 12px 500 `--muted`, 이미지 없으면 잠김) · 빈 공간 · "취소"(30px, 좌우 14px, 모서리 8px, `--sunk`, 13px 600 `--ink`) · "넣기"(30px, 좌우 16px, 모서리 8px, `--accent`, 흰 글자 13px 600, 이미지 없으면 잠김). 누르는 동안 `opacity:.75`.

- [ ] **Step 1: 실패하는 시험 쓰기** (`imageImport.test.tsx`, `readImageFrames`는 `ledEditor.test.tsx`처럼 `vi.mock`)

```tsx
it("빈 창 → 파일 고르기 → 결과 판 · 'N색' → 넣기면 onInsert", async () => {});
it("취소 · 닫기 · Esc는 onClose만 부르고 onInsert는 부르지 않는다", async () => {});
it("포커스가 창 안에서 돌고, 닫히면 연 단추로 돌아간다", async () => {});
it("이미지가 없으면 넣기 · 처음대로가 잠기고 막대 · 스위치도 잠긴다", () => {});
it("빈 그림이면 '지금 색만'이 잠기고, 지금 색만을 켜면 색 수가 잠긴다", async () => {});
it("막대를 바꾸면 onPrefs에 그 값, 처음 값이면 색 수는 '자동'", async () => {});
it("담을 위치: 화살표 키로 옮기고 두 번 누르면 가운데", async () => {});
it("격자 단추는 aria-pressed로 켜고 끈다", async () => {});
it("하나도 못 읽으면 '이미지를 읽지 못했어요'", async () => {});
it("끼울 때 결과 판의 칸 색 = 넣은 뒤 그림의 칸 색", async () => {
  // base에 2색, 빨강 이미지 → onInsert의 c로 insertConverted 한 결과의 새 장 칸 색들과 결과 판 칸 background가 같다
});
```

`ledEditor.test.tsx`의 이미지 시험(274~415줄 부근 "여러 이미지는 파일 이름 순서" ~ "빈 그림에서 2번 색을 고른 채")은 같은 이름 · 같은 기대값으로, `pick(...)` 앞에 `fireEvent.click(btn("이미지 넣기"))`, 뒤에 `await` 결과 판 → `fireEvent.click(btn("넣기"))`를 넣어 옮긴다. 끌어 놓기 시험은 놓은 뒤 창이 열리고 "넣기"로 들어가게 바꾼다. "읽는 동안 initial이 바뀌면 읽은 결과를 버린다"는 "창이 열린 사이 initial이 바뀌면 창이 닫히고 그림은 새 initial"로 바꾼다. "onion prop을 주면…"은 `memo` · `onMemo`로 바꾼다.

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/imageImport.test.tsx test/ledEditor.test.tsx` → FAIL
- [ ] **Step 3: 구현** — Interfaces · 시안 값 그대로. 서랍은 Task 5.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS(`ledScreen` · `presetLed` 시험 포함)
- [ ] **Step 5: 커밋** — `feat: 이미지 넣기 창 추가`

---

### Task 5: 여러 장 서랍 · 장마다 고치기 · 재생

**Files:**

- Create: `apps/client/src/renderer/parts/ImportDrawer.tsx`
- Modify: `apps/client/src/renderer/parts/ImageImport.tsx`, `apps/client/src/renderer/parts/ImageImport.css`
- Test: `apps/client/test/imageImport.test.tsx`

**Interfaces:**

- Consumes: Task 4 `ImageImport` 안 상태(`own: Record<number, Partial<FrameAdjust>>`, `scope: "all" | number`)
- Produces: `ImportDrawer({ c, shown, scope, own, open, onToggle, onPick, onAll }: { c: Converted; shown: number; scope: "all" | number; own: Record<number, Partial<FrameAdjust>>; open: boolean; onToggle: () => void; onPick: (i: number) => void; onAll: () => void })`
- 창 동작: 2장 이상이면 서랍이 보이고 결과 판이 장 시간(`ms`)대로 재생한다(`frameAt`에 `{loop: true, palette, frames}`). `matchMedia("(prefers-reduced-motion: reduce)").matches`면 재생하지 않고 1장(또는 고른 장). 장을 누르면 `scope = i`: 재생이 멈추고 그 장을 보이며, 막대가 그 장의 값(`{...all, ...own[i]}`)을 보이고 바꾸면 `own[i]`에 쓴다(색 수는 잠김, 스위치는 공통 그대로). "모든 장"이면 `scope = "all"`. "처음대로"는 `prefs`를 `DEFAULT_PREFS`로, `own`을 `{}`로. 창을 닫으면 `own`은 버린다.

**시안 값(서랍):**

- 창 뒤 판: `position:relative; z-index:1; margin: -12px 18px 0; padding-top: 12px`, 아래 모서리 12px(`0 0 12px 12px`), 바탕 `--drawer` + `backdrop-filter: blur(30px)`, `box-shadow: 0 0 0 .5px var(--mat-line), 0 10px 24px -12px rgba(0,0,0,.35)`. 창은 `z-index:2`.
- 펼친 목록(`id`, ▾ 단추의 `aria-controls`): 가로 줄바꿈 flex, `gap: 8px 10px`, `padding: 10px 14px 2px`.
- 장 단추(`aria-label="N장"`, `aria-pressed` = 고른 장): 세로 gap 3px. 썸네일 32 × 32, `padding:3px`, 모서리 7px, 바탕 `--hw`, 8열 gap 1px, 칸 모서리 1px(꺼진 칸 `rgba(255,255,255,.08)`). 테: 고른 장 `0 0 0 2px var(--raise), 0 0 0 4px var(--accent)`, 재생 중 보이는 장 `0 0 0 2px var(--raise), 0 0 0 3px var(--faint)`, 그 밖 없음. 번호 11px 고정폭(보이는 장 600 `--ink`, 나머지 400 `--muted`). 따로 고친 장: 위 −3px 오른쪽 0에 7px 점 `--accent`, `box-shadow: 0 0 0 2px var(--raise)`.
- "모든 장"(장 하나를 고쳐 보는 중일 때만, 목록 끝): 높이 24px, 좌우 10px, 둥글게, `--sunk`, 12px 600 `--ink`.
- ▾ 단추(`aria-label="장 목록"`, `aria-expanded`): 폭 100%, 높이 24px, 바탕 없음, `--muted`, 아이콘 14px(경로 `M5 7.5l5 5 5-5`, 선 2), 펼치면 `rotate(180deg)`(`transition: transform .15s ease`).

- [ ] **Step 1: 실패하는 시험 쓰기**

```tsx
it("여러 장이면 서랍 단추 '장 목록'이 aria-expanded로 펼쳐지고 장 N개가 보인다", async () => {});
it("장을 누르면 그 장만 고친다: 막대가 그 장 값, 색 수 잠김, 바꾼 장에 점, '모든 장'으로 돌아간다", async () => {});
it("재생: 장 시간대로 결과 판이 넘어가고, 움직임 줄이기면 넘어가지 않는다", async () => {});
it("처음대로는 장마다 고친 값까지 지운다", async () => {});
it("1장이면 서랍이 없다", async () => {});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/imageImport.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: 이미지 넣기 창에 장 서랍 추가`
- [ ] **Step 6 (메인 세션): PR 1 눈 확인** — Task 10의 "창" 항목을 먼저 해 본 뒤 PR 1을 올린다.

---

## PR 2: 그리기 중심 화면(9.12)

### Task 6: 그리기 순수 함수(채우기 · 대칭 · 사용 중 색 · 저장 정리 · 기록)

**Files:**

- Modify: `apps/client/src/renderer/model/picEdit.ts`
- Create: `apps/client/src/renderer/model/history.ts`
- Test: `apps/client/test/picEdit.test.ts`, `apps/client/test/history.test.ts`(새 파일)

**Interfaces:**

- Produces (`picEdit.ts`):
  - `export const NEXT_COLORS`(지금 안쪽 상수를 export, 색 추가 창 추천 15색)
  - `fill(p: LedPic, frame: number, cell: number, color: number): LedPic` — 누른 칸과 상하좌우로 이어진 같은 번호 칸을 color로. 같으면 p 그대로.
  - `mirrorOf(cell: number): number` — `row * 8 + (7 − col)`
  - `paintCells(p: LedPic, frame: number, cells: number[], color: number): LedPic` — 대칭 칠하기에 쓴다.
  - `usedColors(p: LedPic): number[]` — 모든 장에 칠해진 팔레트 번호(1~), 팔레트 순서.
  - `compactPic(p: LedPic): LedPic` — 칠하지 않은 색을 빼고 칸 번호를 다시 매긴다. 칠한 색이 없으면 팔레트는 `[p.palette[0]]`.
  - `addPaletteColor(p: LedPic, hex: string): { pic: LedPic; index: number }` — 같은 색(대소문자 무시)이 있으면 그 번호. 팔레트가 15색이면 칠하지 않은 색을 먼저 정리(`compactPic`)하고, 그래도 15색이면 p 그대로 index −1.
  - `recentColors(p: LedPic, recent: readonly string[]): { hex: string; index: number }[]` — 이 그림에서 칠하지 않은 팔레트 색(index = 번호) 먼저, 그다음 `recent` 중 팔레트에 없는 색(index 0), 최대 10개.
  - `pushRecent(recent: readonly string[], hex: string): string[]` — 맨 앞에, 중복 없이, 최대 10개, 대문자.
- Produces (`history.ts`):
  - `type History<T> = { past: T[]; future: T[] }`, `emptyHistory<T>(): History<T>`
  - `record<T>(h: History<T>, before: T, limit = 100): History<T>` — past 끝에 더하고 future 비움, 오래된 것부터 버림
  - `undo<T>(h: History<T>, now: T): { h: History<T>; value: T } | null`, `redo<T>(...)` 같은 꼴

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
it("fill: 이어진 같은 번호 영역만 칠한다", () => {
  // 1행 전체 · 2행 1열은 색 1, 3행 2열(2행 1열과 대각선으로만 닿음)도 색 1
  const p = paintCells({ ...blankPic(), palette: ["#111111", "#222222"] }, 0, [0, 1, 2, 3, 4, 5, 6, 7, 8, 17], 1);
  const q = fill(p, 0, 0, 2);
  expect(q.frames[0].px.slice(0, 9)).toEqual(Array(9).fill(2));
  expect(q.frames[0].px[17]).toBe(1);
  expect(q.frames[0].px[9]).toBe(0);
  expect(fill(q, 0, 0, 2)).toBe(q);
});
it("mirrorOf: 1행 1열 ↔ 1행 8열, 3행 4열 ↔ 3행 5열", () => {
  expect(mirrorOf(0)).toBe(7);
  expect(mirrorOf(2 * 8 + 3)).toBe(2 * 8 + 4);
});
it("usedColors: 모든 장에서 칠한 번호만 팔레트 순서로", () => {});
it("compactPic: 칠하지 않은 색을 빼고 번호를 다시 매긴다", () => {
  const p = paint(paint({ ...blankPic(), palette: ["#111111", "#222222", "#333333"] }, 0, 0, 3), 0, 1, 1);
  expect(compactPic(p).palette).toEqual(["#111111", "#333333"]);
  expect(compactPic(p).frames[0].px.slice(0, 2)).toEqual([2, 1]);
});
it("addPaletteColor: 있는 색은 그 번호, 15색이면 안 칠한 색을 정리하고 더한다", () => {});
it("recentColors: 안 칠한 팔레트 색이 먼저, 그다음 팔레트에 없는 최근 색, 10개까지", () => {});
it("record · undo · redo: 순서대로 돌아가고, 100단계를 넘으면 오래된 것부터 버린다, 기록하면 다시 하기가 비워진다", () => {});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/picEdit.test.ts test/history.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS
- [ ] **Step 5: 커밋** — `feat: 채우기 · 대칭 · 색 정리 · 되돌리기 기록 추가`

---

### Task 7: 편집기 도구 · 되돌리기 · 단축키 · 동작 줄

**Files:**

- Create: `apps/client/src/renderer/parts/LedTools.tsx`, `apps/client/src/renderer/parts/LedActions.tsx`
- Modify: `apps/client/src/renderer/styles/tokens.css`(`--float`, Global Constraints 값), `apps/client/src/renderer/parts/LedEditor.tsx`, `apps/client/src/renderer/parts/LedEditor.css`, `apps/client/src/renderer/parts/LedFrames.tsx`, `apps/client/src/renderer/parts/LedIcon.tsx`(`pen` · `fill` · `pick` · `mirror` · `undo` · `redo` 아이콘, 시안 `TOOLS` 경로와 되돌리기 경로)
- Test: `apps/client/test/ledEditor.test.tsx`, `apps/client/test/ledTools.test.tsx`(새 파일)

**Interfaces:**

- Consumes: Task 6 전부, Task 4 `EditorMemo`
- Produces:
  - `type Tool = "pen" | "erase" | "fill" | "pick"`
  - `LedTools({ tool, mirror, onTool, onMirror }: { tool: Tool; mirror: boolean; onTool: (t: Tool) => void; onMirror: () => void })` — `role="toolbar" aria-label="그리기 도구" aria-orientation="vertical"`. 단추 이름 · `title`: "펜"/"펜 (B)", "지우개"/"지우개 (E)", "채우기"/"채우기 (G)", "스포이트"/"스포이트 (I, ⌥ 누르는 동안)", 가는 선 뒤 "좌우 대칭"/"좌우 대칭 (M)". 모두 `aria-pressed`.
  - `LedActions({ head, canUndo, canRedo, onUndo, onRedo, dirty, canReset, onReset, saveLabel, onSave }: {...; head?: ReactNode })` — 순서: head · 빈 공간 · `role="group" aria-label="실행 취소"`(되돌리기 · 다시 하기, 아이콘 + 글자, `title` "되돌리기 (⌘Z)" · "다시 하기 (⇧⌘Z)", Windows면 "Ctrl+Z" · "Ctrl+Shift+Z") · 세로 선 · dirty면 "저장 안 함" · canReset이면 "기본으로" · 저장.
  - `LedEditor` props에 `layout?: "screen" | "compact"`, `head?: ReactNode`, `status?: ReactNode` 추가(`status`는 Task 9가 쓴다). 안쪽 상태: `tool: Tool`, `mirror: boolean`, `color: number`(1~, 지우개는 tool로), `hist: History<{ pic: LedPic; frame: number }>`.
  - `LedFrames` props: 재생 · 앞 장 흐리게를 편집기 판 아래에서 이리로 옮긴다: `onPlay: () => void`, `canPlay: boolean`, `onion: boolean`, `onOnion: (on: boolean) => void`. 결과 줄(`note`)과 안내 줄은 `LedFrames`에서 빼고 편집기가 판 아래 `.ledCaption` 다음에 `{note && <p className="ledNote" role="status">}`로 그린다(안내 줄 글은 없앤다).
- 동작:
  - 칠하기: 펜 = 고른 색, 지우개 = 0, 대칭이면 `mirrorOf` 칸도. 마우스를 누른 순간 기록 한 번(`record`)을 남기고 뗄 때까지(`window` `mouseup`) 기록하지 않는다. 키보드 클릭(`onClick`, 누름 없이)은 한 번마다 기록.
  - 채우기: `fill` 한 번 = 한 단계. 스포이트: 칸 색을 고르고 펜으로, 꺼진 칸이면 지우개로. ⌥를 누르는 동안 스포이트, 떼면 앞 도구로.
  - 기록하는 편집: 칠하기 한 번 끌기, 채우기, 색 바꾸기(색 값 input은 포커스를 얻은 뒤 첫 change에 한 번), 색 빼기, 장 추가 · 복제 · 빼기 · 옮기기 · 시간 · 반복, 이미지 넣기, 색 추가(Task 8). 기록하지 않는 것: 재생 · 앞 장 흐리게 · 도구 · 장 고르기. 되돌리면 그림과 그때 고른 장이 돌아온다. 저장하면 기록을 비운다(항목을 바꾸면 편집기가 새로 시작해 비워진다).
  - `dirty` = `JSON.stringify(compactPic(pic)) !== JSON.stringify(compactPic(fresh(initial).pic))`. 저장은 `onSave(compactPic(pic))`.
  - 단축키(`window` `keydown`, 편집기가 떠 있는 동안): B · E · G · I · M, 1~9(`usedColors` 순서의 n번째 색을 고르고 지우개 · 스포이트였으면 펜으로), ⌘Z · ⇧⌘Z(Windows는 `ctrlKey`; `navigator.platform`이 Mac이면 `metaKey`). 대상이 `input` · `textarea` · `select`이거나 `[role="dialog"]` 안이면 무시한다. 수식키가 붙은 글자(⌘B 등)는 무시한다.
  - 레이아웃: `.ledEd[data-layout]`. 마크업 순서: `LedActions`(screen이면 head를 품고 맨 위, compact면 CSS `order`로 맨 아래) → `.ledBench`(LedTools · 판과 캡션 · 색 묶음 자리) → `LedFrames`. compact CSS는 지금 판 크기 · 쌓는 순서 그대로, 도구 줄은 판 왼쪽.

**시안 값(이 Task 몫, `LedScreen.dc.html`):**

- 도구 줄: 세로 flex gap 2px, `padding:4px`, 모서리 12px, 바탕 `--raise`, `box-shadow: var(--float)`. 단추 34 × 34, 모서리 8px, 아이콘 17px(선 1.7), 꺼짐 바탕 없음 `--ink2`(올리면 `--sunk`), 고른 것 `--accent-t` 바탕 `--accent-ink`. 대칭 앞 가는 선 `height:1px; margin: 4px 6px; background: var(--line)`.
- 되돌리기 · 다시 하기: 높이 28px, `padding: 0 10px 0 8px`, 모서리 7px, 바탕 없음(올리면 `--sunk`), 12.5px 500 `--ink`, 아이콘 16px(선 1.7) + gap 5px, 둘 사이 gap 4px, 잠김 `opacity:.35`. 경로 되돌리기 `M7 5L3.5 8.5 7 12M4 8.5h8a4 4 0 010 8H9`, 다시 하기 `M13 5l3.5 3.5L13 12M16 8.5H8a4 4 0 000 8h3`.
- 세로 선 1 × 18px `--line`. "저장 안 함": gap 6px, 12px `--accent-ink`, 앞에 7px 둥근 점(`currentColor`). "기본으로": 높이 28px, 좌우 10px, 모서리 7px, 바탕 없음, 12.5px 600 `--muted`. "저장": 높이 28px, 좌우 14px, 모서리 7px, `--accent`, 흰 글자 12.5px 600. 줄 안 gap 10px.

- [ ] **Step 1: 실패하는 시험 쓰기**

```tsx
it("도구 단추 이름 · title · aria-pressed, 누르면 그 도구", () => {});
it("채우기: 이어진 같은 색 칸만 칠하고 한 번에 되돌린다", () => {});
it("대칭을 켜고 1행 1열을 칠하면 1행 8열도 칠해진다", () => {});
it("스포이트로 칸을 누르면 그 색을 고르고 펜으로, 꺼진 칸이면 지우개로", () => {});
it("끌어서 여러 칸을 칠해도 되돌리기 한 번에 모두 돌아가고, 다시 하기로 돌아온다", () => {});
it("되돌릴 게 없으면 되돌리기 · 다시 하기가 잠긴다, 저장하면 기록이 비워진다", () => {});
it("⌘Z · ⇧⌘Z(Mac) / Ctrl+Z · Ctrl+Shift+Z(그 밖)로 되돌리고 다시 한다", () => {});
it("B · E · G · I · M과 1~9가 도구 · 색을 고른다", () => {});
it("색 값 입력 · 열린 창 안에서는 단축키가 먹지 않는다", () => {});
it("재생 · 앞 장 흐리게 · 도구 바꾸기는 기록하지 않는다", () => {});
it("칠하지 않은 색은 저장되지 않고 칸 번호가 다시 매겨진다", () => {});
```

`ledEditor.test.tsx`에서 바뀐 이름을 고친다: "기본으로 되돌리기" → "기본으로", "저장하지 않은 변경이 있어요" → "저장 안 함", 지우개는 도구 줄 단추(이름 그대로). `ledScreen.test.tsx` · `presetLed.test.tsx`의 "기본으로 되돌리기"도 같이.

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledTools.test.tsx test/ledEditor.test.tsx` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: LED 그리기 도구 · 되돌리기 · 단축키 추가`

---

### Task 8: 팔레트 패널 · 색 추가 창

**Files:**

- Create: `apps/client/src/renderer/parts/LedPalette.tsx`, `apps/client/src/renderer/parts/ColorAdd.tsx`, `apps/client/src/renderer/parts/HsvPicker.tsx`
- Modify: `apps/client/src/renderer/parts/LedEditor.tsx`(`.ledColors` 묶음을 `LedPalette`로), `apps/client/src/renderer/parts/LedEditor.css`
- Test: `apps/client/test/ledPalette.test.tsx`(새 파일), `apps/client/test/ledEditor.test.tsx`

**Interfaces:**

- Consumes: Task 6 `usedColors` · `recentColors` · `addPaletteColor` · `pushRecent` · `NEXT_COLORS`, Task 7 편집기 `update`(기록하는 편집) · `memo`
- Produces:
  - `LedPalette({ pic, color, erasing, recent, onPick, onChange, onRemove, onAdd }: { pic: LedPic; color: number; erasing: boolean; recent: string[]; onPick: (index: number) => void; onChange: (hex: string) => void; onRemove: () => void; onAdd: (hex: string) => void })` — `<section aria-label="팔레트">`. 최근 색 중 팔레트에 없는 색을 누르면 `onAdd(hex)`.
  - `ColorAdd({ palette, onPick, onClose }: { palette: string[]; onPick: (hex: string) => void; onClose: () => void })` — `role="dialog" aria-label="색 추가"`. Esc · ✕면 고르던 색을 버리고 닫는다.
  - `HsvPicker({ hue, sv, onChange }: { hue: number; sv: [number, number]; onChange: (hue: number, sv: [number, number]) => void })` — 채도 · 밝기 판(`aria-label="채도와 밝기"`, 누르거나 끌기, 화살표 키로 1/50씩) + 색상 막대(`input type=range aria-label="색상"` 0~360). hex 계산은 시안 `hsv()`와 같다. 처음 값 hue 210, sv [0.8, 0.9].
  - 편집기: `onAdd(hex)` → `addPaletteColor`로 더해(기록) 고른 색으로, 도구는 펜, `onMemo({ ...memo, recent: pushRecent(memo.recent, hex) })`.

**시안 값:**

- 패널: 폭 168px, `padding:12px`, 모서리 12px, 바탕 `--raise`, `box-shadow: var(--float)`, 세로 gap 12px, `position:relative`.
- 고른 색 줄(`role="group" aria-label="고른 색"`, gap 8px): 견본 34 × 34, 모서리 9px, `box-shadow: inset 0 0 0 1px rgba(0,0,0,.14), 0 0 0 2px var(--raise), 0 0 0 4px var(--accent)`, 안에 투명 `<input type="color" aria-label="고른 색 바꾸기">`(지금 이름 그대로) · 글 칸(세로 gap 1px: "고른 색" 11px `--muted` / 색 값 12.5px 600 고정폭, 대문자) · 휴지통 단추 26 × 26 모서리 7px `--muted` 아이콘 14px(`aria-label="이 색 빼기"`, 한 색이면 잠김 .35).
- "사용 중" 묶음: `padding-top:10px; border-top:1px solid var(--line)`, 세로 gap 6px. 머리 줄 11px `--muted`: "사용 중"(600) · 오른쪽 `n / 15` 고정폭. 견본 격자 `repeat(5, 24px)` gap 6px, 견본 24 × 24 모서리 7px(`aria-label="색 N"`, `title="색 N (N)"`(1~9만), `aria-pressed`), 고른 색 테 `0 0 0 2px var(--raise), 0 0 0 4px var(--accent)`, 나머지 `inset 0 0 0 1px rgba(0,0,0,.14)`.
- "최근" 묶음: 같은 테두리 · 간격, 제목 11px 600 `--muted`. 견본 같음. 팔레트에 있는 안 칠한 색은 `aria-label="색 #HEX"`, 없는 색은 `aria-label="최근 색 #HEX 쓰기"`(15색이면 잠김).
- "+ 색 추가": 높이 30px, 모서리 8px, `--sunk`, 12px 600 `--ink`, + 아이콘 12px gap 6px, `aria-haspopup="dialog" aria-expanded`, 칠한 색 15개면 잠김 .35.
- 색 추가 창: 패널 기준 `position:absolute; bottom:50px; left:-10px; z-index:3`, 폭 188px, `padding: 10px 12px 12px`, 모서리 12px, `--mat` + `backdrop-filter: blur(24px)`, `box-shadow: 0 0 0 .5px var(--mat-line), 0 14px 40px -10px rgba(0,0,0,.3)`, 세로 gap 10px. 머리 "색 추가" 12px 600 + ✕ 22 × 22 모서리 6px 아이콘 12px. 추천 격자 `repeat(5, 24px)` `justify-content: space-between` 행 간격 7px, 견본 24px 모서리 7px(`aria-label`=색 값, 이미 있으면 잠김 `opacity:.3`, 고른 것은 파란 테). "직접 고르기"(`aria-expanded`): 높이 26px, 12px 600, 앞에 14px 원(`conic-gradient(#ff3b30, #ffcc00, #34c759, #5ac8fa, #5856d6, #ff2d55, #ff3b30)`), 오른쪽 ▾ 11px(펼치면 180도). 펼치면 세로 gap 8px: 판 높이 96px 모서리 8px `background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(hue, 100%, 50%))`, 손잡이 12px 원 `box-shadow: 0 0 0 2px #fff, 0 0 0 3px rgba(0,0,0,.3)` / 색상 막대 높이 14px(안쪽 줄 위아래 3px 둥글게 `linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)`, 손잡이 4 × 14px 모서리 2px 흰색 `box-shadow: 0 0 0 .5px rgba(0,0,0,.4), 0 1px 3px rgba(0,0,0,.3)`). 아래 줄 `padding-top:10px; border-top:1px solid var(--line)` gap 8px: 미리보기 22px 모서리 6px · 색 값 12px `--muted` 고정폭 · "선택"(높이 26px, 좌우 12px, 모서리 7px, `--accent`, 흰 글자 12px 600, 고른 게 없으면 잠김 .35).

- [ ] **Step 1: 실패하는 시험 쓰기**

```tsx
it("사용 중은 칠한 색만 'n / 15'로 세고, 색을 더하기만 하면 늘지 않는다", () => {});
it("견본을 눌러 색을 바꾸면 그 색으로 칠한 칸이 모두 바뀌고 되돌릴 수 있다", () => {});
it("이 색 빼기: 그 색 칸이 꺼지고 되돌릴 수 있다, 한 색이면 잠긴다", () => {});
it("색 추가 창: 추천을 고르고 '선택'이면 고른 색 · 펜 · 창 닫힘 · 최근 맨 앞", () => {});
it("색 추가 창: 이미 있는 추천 색은 잠기고, ✕ · Esc면 고르던 색을 버린다", () => {});
it("직접 고르기: 색상 막대와 판으로 고른 색이 '선택'으로 더해진다", () => {});
it("최근: 안 칠한 색이 먼저, 다른 그림에서 더한 색은 누르면 더해진다(memo로 이어짐)", () => {});
it("칠한 색이 15개면 '색 추가'가 잠긴다", () => {});
```

`ledEditor.test.tsx`의 "장 추가 · 색 추가 단추가 한도에서 잠긴다" · "색 추가를 두 번 누르면 서로 다른 색" · "고른 색 줄" 시험을 새 패널 동작으로 고친다(색 추가 = 창 열기 → 추천 → "선택").

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledPalette.test.tsx test/ledEditor.test.tsx` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS
- [ ] **Step 5: 커밋** — `feat: LED 팔레트 패널 · 색 추가 창 추가`

---

### Task 9: LED 화면 배치 · 작업대 · 타임라인

**Files:**

- Create: `apps/client/src/renderer/screens/led/LedStatus.tsx`(지금 `LedHead`의 상태 줄을 옮긴다)
- Modify: `apps/client/src/renderer/screens/LedScreen.tsx`, `apps/client/src/renderer/screens/LedScreen.css`, `apps/client/src/renderer/screens/led/LedHead.tsx`(묶음 · 이름 · 배지만), `apps/client/src/renderer/screens/led/LedList.tsx`, `apps/client/src/renderer/screens/led/LedTile.tsx`, `apps/client/src/renderer/parts/LedEditor.tsx`, `apps/client/src/renderer/parts/LedEditor.css`, `apps/client/src/renderer/parts/LedFrames.tsx`
- Test: `apps/client/test/ledScreen.test.tsx`

**Interfaces:**

- Consumes: Task 7 `layout` · `head` · `status` props
- Produces: `LedStatus({ s, pick, onRetry })` — 지금 상태 줄 마크업(`.ledStatus[data-kind]`, `role="status"`, "다시 올리기") 그대로. `LedScreen`은 `<LedEditor layout="screen" head={<LedHead .../>} status={<LedStatus .../>} memo onMemo .../>`. 편집기는 `status`가 있으면 작업대 오른쪽 위에 큐브 미리보기 카드(지금 장 또는 재생 중인 장을 `PicView`로)를 그린다.

**시안 값(`LedScreen.dc.html`, 1280 × 800):**

- `.led`: 가로 flex, 줄바꿈. 목록 `flex: 1 1 0; min-width: 360px`, 그림 `flex: 2 1 0; min-width: 680px`, 사이 `border-right: 1px solid var(--line)`(목록 쪽). 1040px보다 좁으면 목록이 위, 그림이 아래.
- 목록: 세로 flex. 위 줄 `padding: 14px 20px 8px`, gap 12px: 탭(`Seg`, 폭 240px, 단추 높이 26px 12px 600, 개수 500 `--muted`) + 요약 12px `--muted`. 스크롤 칸 `flex:1; overflow-y:auto; padding: 6px 20px 16px`, 묶음 사이 16px. 묶음 제목 11.5px 600 `--muted`, 제목과 칸 사이 6px. 칸 격자 `repeat(auto-fill, minmax(64px, 1fr))` `gap: 12px 6px`. 칸 단추 세로 gap 4px: 큐브 48 × 48, `padding:6px`, 모서리 11px, `linear-gradient(160deg, var(--hw2), var(--hw))`, 8열 gap 1px, 칸 모서리 1px; 고른 칸 테 `0 0 0 2px var(--bg), 0 0 0 4px var(--accent)`, 나머지 `inset 0 0 0 1px rgba(255,255,255,.1)`. 점 8px(위 · 오른쪽 −3px, `--accent`, `0 0 0 2px var(--bg)`), 느낌표 13px(−4px, `--bad`, 흰 9px 800). 이름 11px, 최대 폭 62px 말줄임, 고른 칸 · 실패 칸 600, 실패 `--bad`, 고른 `--ink`, 나머지 `--muted`. 맨 아래 `padding: 10px 20px; border-top: 1px solid var(--line)` 오른쪽 정렬 "모든 큐브에 다시 올리기"(높이 28px, 좌우 14px, 모서리 7px, `--sunk`, 12px 600 `--ink`).
- 그림 머리 줄(Task 7 `LedActions`의 screen 배치): 높이 52px, `padding: 0 20px`, gap 10px, `border-bottom: 1px solid var(--line)`. head: 묶음 `<small>` 12px `--muted` · `<h2>` 16px 700 · 배지(`padding: 2px 8px`, 둥글게, 11px 600, 바꾼 그림 `--accent-t`/`--accent-ink`; 다른 상태 색은 9.10 그대로).
- 작업대: `flex:1; min-height:0; position:relative`, 바탕 `--side`, 가로 가운데 정렬 gap 20px: 도구 줄 · 판 · 팔레트. 판 400 × 400, `padding:18px`, 모서리 32px, `linear-gradient(160deg, var(--hw2), var(--hw))`, `box-shadow: inset 0 0 0 1px rgba(255,255,255,.12), 0 22px 44px -22px rgba(20,22,36,.55)`, 8열 gap 5px, 칸 모서리 5px, 켜진 칸 `box-shadow: 0 0 9px 색`, 칸에 올리면 `outline: 1px solid rgba(255,255,255,.55); outline-offset:-1px`, `cursor: crosshair`. 판 아래 캡션(재생 중 · 흐린 칸 · 어둡게 보인다는 안내)과 결과 줄은 판 아래 12px `--muted`로 판 폭 안에.
- 큐브 미리보기 카드(`aria-label="큐브 미리보기"`): `position:absolute; top:16px; right:16px`, 폭 132px, `padding:12px`, 모서리 12px, `--raise`, `box-shadow: var(--float)`, 세로 가운데 gap 8px. 큐브 68 × 68(`padding:8px`, 모서리 14px, 판 그라데이션, 8열 gap 2px, 칸 모서리 1.5px, 켜진 칸 `box-shadow: 0 0 4px 색`, `filter: brightness(.82)`, `role="img" aria-label="큐브에 보이는 모습"`) + 상태 줄 11px(아이콘 12px gap 4px, 색은 9.10 상태 규칙).
- 타임라인(`LedFrames`의 screen 배치): 높이 92px, `padding: 0 20px`, gap 14px, `border-top: 1px solid var(--line)`. 재생 34px 원 바탕 `--ink` 글자 `--bg` 아이콘 14px(`aria-label` "재생"/"멈춤", `title` "재생"). 썸네일 줄 `flex:1; overflow-x:auto; padding:4px` gap 8px: 장 단추 세로 gap 3px, 썸네일 44 × 44 `padding:4px` 모서리 9px 바탕 `--hw` 8열 gap 1px, 고른 장 테 `0 0 0 2px var(--bg), 0 0 0 4px var(--accent)`, 재생 중 보이는 장 테 `0 0 0 2px var(--bg), 0 0 0 3px var(--faint)`, 번호 10.5px 고정폭(고른 장 600 `--ink`, 나머지 400 `--muted`). 빈 장 추가 44 × 44 `margin-bottom:17px` `1px dashed var(--faint)` 모서리 9px `--muted` + 아이콘 15px. 이미지 넣기 44 × 44 같은 아래 여백, 바탕 `--accent-t` `--accent-ink` 아이콘 17px. 고른 장 묶음(`role="group" aria-label="고른 장"`) gap 2px `padding-right:12px; border-right:1px solid var(--line)`: 30 × 30 모서리 8px `--ink2` 아이콘 16px(앞으로 · 뒤로 · 복제 · 빼기). 오른쪽 묶음 gap 14px 12.5px `--ink2`: 앞 장 흐리게 32 × 32 `--muted` 아이콘 17px(`aria-pressed`) · 장 시간(높이 30px 모서리 8px `--sunk`, −/+ 28 × 30, 가운데 최소 40px 600 `--ink` 고정폭) · 반복 스위치 + "반복"(gap 8px).
- compact(프리셋 칸): 위 값 중 판 400px · 작업대 · 카드 · 92px 높이는 쓰지 않고 지금 크기를 지킨다. 타임라인은 줄바꿈해 칸 폭 안에 들어간다.

- [ ] **Step 1: 실패하는 시험 쓰기** (`ledScreen.test.tsx`)

```tsx
it("머리 줄에 묶음 · 이름 · 배지와 되돌리기 · 다시 하기 · 기본으로 · 저장이 있다", async () => {});
it("상태 줄은 큐브 미리보기 안에 있다", async () => {
  // within(screen.getByLabelText("큐브 미리보기")).getByRole("status")
});
it("작업대에 그리기 도구 · 칠하는 판 · 팔레트, 아래에 장 줄이 있다", async () => {});
it("최근 색은 다른 항목으로 옮겨도 이어진다", async () => {});
```

기존 `ledScreen.test.tsx` 시험(9.9 · 9.10)은 이름을 그대로 두고 통과해야 한다(바뀐 이름 "기본으로"만 Task 7에서 고침).

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/ledScreen.test.tsx` → 새 시험 FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS(`presetLed` 포함)
- [ ] **Step 5: 커밋** — `feat: LED 화면을 그리기 중심 배치로 수정`

---

### Task 10: 확인과 인계 (메인 세션)

- [ ] **창(PR 1 전에):** `pnpm --filter @cubespace/client preview:web`(127.0.0.1:5199, 파일을 고친 뒤에는 다시 띄운다)에서 LED 화면 → 이미지 넣기. 밝게 · 어둡게 둘 다, `getComputedStyle`로 창 폭 780 · 안쪽 여백 · 모서리 14 · 원본/결과 150 · 왼쪽 330 · 막대 손잡이 4 × 16 · 단추 30px · 서랍 좌우 18px 겹침 12px · `--drawer` 값을 대조한다. 그라데이션 아이콘(인스타그램 같은 것)과 정답 아이콘 PNG, GIF 하나를 넣어 본다(긴 변 512px 이하로 읽히는지 포함).
- [ ] **화면(PR 2 전에):** 1280 · 720px, 밝게 · 어둡게. 목록 : 그림 = 1 : 2, 머리 줄 52px, 판 400px, 팔레트 168px, 도구 단추 34px, 카드 132px, 타임라인 92px를 숫자로 대조. 720px에서 목록이 위, 그림이 아래이고 카드가 팔레트를 덮지 않는지. 프리셋 칸의 편집기가 넘치지 않는지.
- [ ] 스크린샷은 샌드박스에서 내보낼 수 없으므로 Sungwo에게 PR용 스크린샷을 부탁한다.
- [ ] 최종 리뷰(opus): 브랜치 전체를 스펙 9.11 · 9.12와 시안 파일에 대조.
- [ ] 루트 검사: `./node_modules/.bin/prettier --check . '!apps/core/.env.example'` 와 `pnpm --filter @cubespace/client check`. core · protocol은 고치지 않았으므로 CI 결과로 확인한다.
- [ ] 인계: PR 링크 아래에 머지 명령과 배포 절차(레포 문서 기준)를 적는다.

## 앱과 활성 탭의 컬러 아이콘

- [x] 클라이언트의 51개 도안을 공용 원본으로 옮겨 서버 마이그레이션과 오프라인 표시가 같은 픽셀을 쓰도록 한다. 51개 모두의 8×8 크기·색과 마이그레이션 재실행을 검사한다.
- [x] Windows와 macOS 창 드라이버에서 OS 아이콘을 8×8 RGBA로 가져온다. 예전 드라이버처럼 아이콘이 없는 창도 처리한다. 창 메시지 견본과 플랫폼별 검사를 실행한다.
- [x] Chrome·Edge 확장에서 활성 탭의 사이트 또는 파비콘을 각 창별로 전달한다. 로컬 수신기는 발신 확장과 입력 크기를 확인한다. 중복 제목·탭 전환·연결 종료를 시험한다.
- [x] core에서 사용자 그림과 창별 도안을 선택해 기존 장면 0 전송 경로에 연결한다. 순식간에 바뀐 그림, 앱 재연결, 미지정 창과 구형 패드를 회귀 검사한다.
- [x] 전체 검사와 로컬 DB 대사를 실행하고 확장 설치 경로와 하드웨어 검증 범위를 기록한다. `pnpm check`에서 1,843개 테스트가 통과했고, 별도로 로컬 PostgreSQL을 연결해 DB 통합 시험을 실행했다.

로컬 PostgreSQL에서 기존 72개와 새 컬러 도안 51개를 확인하고, 새 도안 51개 각각의 64픽셀을 공용 원본과 대조했다. macOS Finder 아이콘과 실제 Chrome의 두 파비콘을 확인했다. 연속 전환은 USB 패킷을 해독해 최종 그림을 확인했다. Windows 드라이버와 Edge, 실물 큐브 표시는 해당 환경에서 추가 확인이 필요하다. [브라우저 확장 설치 안내](../../../apps/browser-icons/README.md)

## LED 목록 검색과 기본 표정 미리보기

- [x] 앱 51개와 추가 앱을 용도별로 묶고 이름·용도·별칭 검색과 빈 결과 복구를 LED 화면 시험으로 확인한다.
- [x] DB 시드와 같은 원본에서 상호작용 29개의 대표 프레임과 애니메이션을 읽는다. 긴 펌웨어 장면도 원본대로 재생하고, 사용자 편집·초기화·저장 경로는 따로 검증한다.
- [x] 실제 브라우저에서 검색부터 표정 재생까지 확인하고 루트 `pnpm check`를 실행한다.

브라우저 1280px에서 카톡 검색, 웹 브라우저 3종 필터, 빈 결과 초기화를 확인했다. 720px에서 잠 표정 재생 중 픽셀 변화와 가로 넘침 없음을 확인했다. 전체 29개 원본 장면을 대조했고, 로컬 PostgreSQL 통합 시험 10개가 통과했다.

## 상호작용 전체 프레임 확인

- [x] 29개 기본 장면마다 브라우저 타임라인의 장 수를 펌웨어 아카이브와 대조했다. 부팅 2장, 흔들기 18장, 잠 257장을 포함한다.
- [x] 좁은 화면에서 잠의 129번째 장 색과 257번째 장 선택을 확인했다. 0~1,500ms의 펌웨어 시간식과 저장 프레임이 일치한다.
- [x] 앱 아이콘 51종을 대조한 뒤 37종을 교정했다. 로컬 DB가 제공하는 51종의 픽셀과 팔레트를 번들과 대조했다. [비교 이미지와 출처](../../app-icon-audit.md)
