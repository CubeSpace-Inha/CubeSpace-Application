# 스킬 상세 창과 분류 아이콘 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 라이브러리 스킬 163개에 사용자용 기능 · 장점 · 한계를 채워 앱 상세 창(배치 A)에 보이고, 분류 32개에 각자 아이콘을 준다.

**Architecture:** 글의 원천은 선정표(`docs/skill-archive-selection.json`, 156개)와 번들 파일(`apps/server/library/library.json` · `apps/core/src/skills/list.json`, 선정표에 없는 7개). 공개 도구의 새 `text` 명령이 선정표 글을 공개 명세 · 번들로 옮기고 판을 올린다. 프로토콜 → core → 클라이언트로 세 칸이 흐르고, 클라이언트 `SkillDetails`가 배치 A로 그린다.

**Tech Stack:** TypeScript, React, Vitest, esbuild(공개 도구), pnpm 워크스페이스.

**Spec:** `docs/superpowers/specs/skill-details.md`

## Global Constraints

- 칸 이름: `features` · `strengths` · `limitations` (모두 `string[]`, 선택).
- 줄 수: 기능 1~3, 장점 1~2, 한계 1~2. 한 줄 1~60자(`[...s].length`), 줄바꿈 없음, 한글 포함.
- 문체: 한다체 — 각 줄은 `다.`로 끝난다.
- 금지 표현(대소문자 무시): `SKILL.md` · `패키지` · `배포 단위` · `배포본` · `본문에` · `고정 커밋` · `부속 파일` · `파일 경로` · `검증 대상`.
- 원문에 근거 없는 문장 금지. 하는 일(`purpose`) 문장 반복 금지.
- 내용이 바뀐 공개 · 번들 항목은 판 +1, `published.json` 이력에 `{ version, hash: itemHash(항목) }` 추가.
- UI 문구: 하는 일(라벨 없음), "이럴 때 써요", "할 수 있는 일", "좋은 점", "알아둘 점", "원문 보기 ↗".
- 받은 원본은 저장소 밖 임시 폴더(`$TMPDIR`)에만 둔다. 실행하지 않는다.
- 커밋은 자기 경로만: `git commit --only -- <paths>`. Claude 공동 작성자 줄을 넣지 않는다.

## Review Focus

1. **내 PC 스킬(세 칸 없음)** — 새 구역 셋이 모두 숨고, `desc`는 출처 줄 위에 그대로 보인다. → Task 5 시험.
2. **옛 앱이 새 라이브러리를 받음** — 모르는 칸은 버려지고 스킬이 거부되지 않는다(`parseSkill`이 새 칸만 검사). → Task 1 시험(배열이 아니면 거부, 없으면 통과).
3. **세 칸 중 일부만 있음** — 빈 구역만 숨고 나머지는 보인다. → Task 5 시험.
4. **저장된 상태 파일에 새 칸이 있음/없음** — core 저장본 검사(`persist.ts`)가 둘 다 받아들인다. → Task 1 시험.
5. **모르는 분류 · 빈 분류** — 폴더 · 전체 그림으로 떨어진다(지금 동작 유지). → Task 4 시험.

---

### Task 1: 세 칸을 프로토콜 · core에 통과시키기 (model: sonnet)

**Files:**

- Modify: `packages/protocol/src/library.ts` (`LibSkill` 360행대, `parseSkill`의 `options` 처리 옆)
- Modify: `packages/protocol/src/snapshot.ts` (`Skill` 204행대)
- Modify: `apps/core/src/skills/catalog.ts` (`catalogSkill`)
- Modify: `apps/core/src/persist.ts` (스킬 모양 검사 100행대)
- Test: `packages/protocol/test/library.test.ts`, `apps/core/test/skills.test.ts`, `apps/core/test/core.test.ts`(저장본 검사가 있는 곳; 없으면 `persist` 시험 파일)

**Interfaces:**

- Produces: `LibSkill.features?: string[]`, `LibSkill.strengths?: string[]`, `LibSkill.limitations?: string[]`; `Skill`에 같은 세 칸. `catalogSkill`이 그대로 복사.

- [ ] **Step 1: 실패하는 시험 작성**
  - `parseSkill`: 세 칸이 문자열 배열이면 결과에 그대로 있다. 하나라도 배열이 아니거나 문자열 아닌 원소가 있으면 `parseLibrary`가 `null`. 칸이 없으면 결과에 키가 없다.
  - `catalogSkill`: `features: ["a다."]`를 준 항목이 `Skill.features`로 나온다.
  - 저장본 검사: `features`가 있는 스킬과 없는 스킬 모두 통과, `features: "x"`(문자열)는 거부.
- [ ] **Step 2:** `pnpm --filter @cubespace/protocol test` · `pnpm --filter @cubespace/core test` → 새 시험 FAIL.
- [ ] **Step 3:** 타입 · `parseSkill`(`options`와 같은 `isStrs` 방식, `for` 루프로 세 칸) · `catalogSkill` · 저장본 검사 구현.
- [ ] **Step 4:** 위 두 명령 PASS, `pnpm --filter @cubespace/client typecheck` PASS.
- [ ] **Step 5:** `git commit --only -- <위 파일들> -m "feat: 스킬 기능 · 장점 · 한계 칸 추가"`

### Task 2: 글 검사기와 `text` 명령 (model: sonnet)

**Files:**

- Create: `apps/server/scripts/skillRelease/text.ts`
- Modify: `apps/server/scripts/skillRelease/cli.ts` (명령 분기 364행대, `runPublish` 옆에 `runText`)
- Modify: `apps/server/package.json` (`"skills:text"` 스크립트, 기존 `skills:publish`와 같은 esbuild 줄에서 마지막 인자만 `text`)
- Test: `apps/server/test/skillRelease/text.test.ts`

**Interfaces:**

- Consumes: Task 1의 `LibSkill` 세 칸, `itemHash`(`apps/server/src/library.ts`), `loadLibrary`.
- Produces:
  - `checkSkillText(t: { purpose?: string; features?: string[]; strengths?: string[]; limitations?: string[] }): string[]` — 위반 설명 목록(빈 배열이면 통과). Global Constraints의 줄 수 · 글자 수 · `다.` 끝 · 금지 표현 · `purpose`와 같은 줄 금지를 검사.
  - `syncText(input: { selection, releases: LibSkill[], bundled: LibSkill[], list: Omit<LibSkill,"version">[], published }): { releases, bundled, list, published, changed: string[] }` — 선정표에 id가 있는 공개 · 번들 항목에 세 칸을 복사하고, 번들 항목의 세 칸을 같은 id의 `list.json` 항목에 복사(`list.json`은 판이 없다). 그다음 모든 공개 · 번들 항목에 대해 `itemHash(판을 올리기 전 항목)`이 이력 마지막 줄 해시와 다르면 `version + 1`, 이력에 `{ version, hash: itemHash(새 항목) }` 추가. 이 규칙이 선정표에 없어 번들 파일에 직접 글을 넣은 7개의 판도 올린다. 같으면 아무것도 바꾸지 않는다(두 번 돌려도 같은 결과).
  - `runText(paths: Paths): string[]` — 파일 읽기 → `syncText` → `runPublish`처럼 `.tmp`에 쓴 뒤 rename. 바뀐 id 목록 반환.

- [ ] **Step 1: 실패하는 시험 작성**
  - `checkSkillText`: 통과 견본 1개; 각 규칙 위반 견본(기능 0줄, 기능 4줄, 61자, `다.`로 안 끝남, `SKILL.md` 포함, `본문에` 포함, purpose와 같은 줄)이 각각 위반 1개 이상.
  - `syncText`: 판 2인 공개 항목에 새 글 → 판 3, 이력 마지막 줄이 `{ version: 3, hash: itemHash(새 항목) }`; 같은 입력으로 두 번째 호출 → `changed`가 빈 배열이고 결과가 같다; 선정표에 없고 글도 그대로인 번들 항목은 판이 그대로다; 선정표에 없지만 번들 파일에서 글이 바뀐 항목은 판이 오르고 `list.json`의 같은 id에도 세 칸이 복사된다.
- [ ] **Step 2:** `pnpm --filter @cubespace/server test -- text` → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 같은 명령 PASS, `pnpm --filter @cubespace/server typecheck` PASS.
- [ ] **Step 5:** commit `"feat: 스킬 글 검사기와 text 명령"`.

### Task 3: 163개 글 쓰기 (model: sonnet 작성 · opus 대조)

**Files:**

- Modify: `docs/skill-archive-selection.json` (공개 147개 + 번들 9개의 세 칸)
- Modify: `apps/server/library/library.json`, `apps/core/src/skills/list.json` (선정표에 없는 번들 7개의 세 칸, 두 파일 같은 값)
- 중간 결과: `$TMPDIR/skill-text/<묶음>.json` (저장소에 넣지 않음)

**Interfaces:**

- Consumes: Task 2의 `checkSkillText`(작성자가 자기 결과를 검사하는 데 사용), 공개 도구의 고정 커밋 내려받기 방식(`codeload.github.com/<repo>/tar.gz/<commit>`, 네트워크 허용 도메인 `codeload.github.com`).

- [ ] **Step 1: 대상 목록 만들기** — 공개 147 id + 번들 16 id(중복 제거 163). 저장소 · 커밋별로 묶어 8개 안팎의 작성 묶음으로 나눈다(같은 묶음 파일을 한 번만 받게).
- [ ] **Step 2: 묶음별 작성(병렬 sonnet 에이전트, 각 읽기 전용 + 자기 `$TMPDIR` 결과 파일만 씀)** — 브리프: 스펙 "1. 글"의 규칙 전문, 스킬마다 `id · name · purpose · when`, 고정 커밋 원본 경로. 각 스킬의 `SKILL.md`(필요하면 같은 폴더 문서)를 읽고 `{id, features, strengths, limitations}`를 쓴다. 원본을 못 받으면 그 id를 `failed`로 적고 지어내지 않는다.
- [ ] **Step 3: 검사** — 모든 결과에 `checkSkillText` → 위반 0. `failed`가 있으면 멈추고 보고.
- [ ] **Step 4: 대조(opus 에이전트 1개)** — 무작위 20개를 원문과 대조해 근거 없는 문장을 찾는다. 2개 이상 나온 묶음은 그 묶음 전체를 다시 대조해 고친다(한 번까지). 남는 건 목록으로 창업자에게 보고.
- [ ] **Step 5: 원천 파일에 반영** — 결과를 선정표와 번들 두 파일에 넣는다. 다른 칸은 바꾸지 않는다.
- [ ] **Step 6: 시험 추가** — `apps/server/test/skillText.test.ts`: (a) 공개 147 + 번들 16 모두 `checkSkillText` 빈 배열, (b) 선정표와 `archive-releases.json` · `library.json` · `list.json`에서 같은 id의 세 칸이 같다(`skillWhen.test.ts`와 같은 모양; (b)는 Task 4 뒤에 통과).
- [ ] **Step 7:** `pnpm --filter @cubespace/server test -- skillText` → (a) PASS, (b) FAIL(아직 동기화 전).
- [ ] **Step 8:** commit `"content: 스킬 163개 기능 · 장점 · 한계 다시 쓰기"` (선정표 · 번들 두 파일 · 시험).

### Task 4: 공개 명세에 동기화 (model: haiku)

**Files:**

- Modify (명령이 씀): `apps/server/library/archive-releases.json`, `apps/server/library/library.json`, `apps/server/library/published.json`, `apps/core/src/skills/list.json`

- [ ] **Step 1:** `pnpm --filter @cubespace/server skills:text` → 바뀐 id 163개 출력. 163이 아니면 멈추고 빠진 id를 보고.
- [ ] **Step 2:** 다시 실행 → 바뀐 id 0개.
- [ ] **Step 3:** `pnpm --filter @cubespace/server test` 전체 PASS(`library.test.ts` 이력 규칙, `skillText.test.ts` (b) 포함).
- [ ] **Step 4:** commit `"feat: 스킬 글을 공개 명세에 반영"`.

### Task 5: 상세 창 배치 A (model: sonnet)

**Files:**

- Modify: `apps/client/src/renderer/screens/presets/SkillDetails.tsx`
- Modify: `apps/client/src/renderer/screens/presets/SkillPicker.css` (`.archiveDetails` 519행대부터)
- Test: `apps/client/test/skillDetails.test.tsx`

**Interfaces:**

- Consumes: Task 1의 `Skill.features/strengths/limitations`. 시안 값: 머리 아이콘 44px · 이름 22px · 분류 13px `--muted`; 하는 일 17px `--ink`; "이럴 때 써요" 상자 `--accent-t` 바탕 · 라벨 13px `--accent-ink`; 구역 제목 14px 굵게 + 20px 색 표식(할 수 있는 일 `--accent-ink`, 좋은 점 `--ok`, 알아둘 점 `--warn`), 목록 15px `--ink2`; 칩 12.5px 둥근 `--line` 계열 바탕; 출처 줄 13px `--muted`.

- [ ] **Step 1: 시험 고치기 · 추가**
  - 기존 "하는 일 · 언제 쓰나" 제목 시험을 새 구조로 바꾼다: 하는 일 문장이 보이고, `when`은 "이럴 때 써요" 아래 보인다. 판정문(`desc`)은 목록 스킬에서 숨는다(유지).
  - 세 칸이 있으면 제목 "할 수 있는 일" · "좋은 점" · "알아둘 점"과 각 줄이 목록 항목(`listitem`)으로 보인다.
  - `strengths`만 없으면 "좋은 점" 제목이 없고 나머지 둘은 있다.
  - 내 PC 스킬: 세 제목 모두 없고 `desc`가 보인다.
  - 파일 접근 · 설치 상태 · 라이선스 칩이 보이고, "상세 설명과 출처" 접이 요소(`group`/`details`)가 없다.
- [ ] **Step 2:** `pnpm --filter @cubespace/client test -- skillDetails` → FAIL.
- [ ] **Step 3:** 스펙 "3. 상세 창"의 1~7 순서로 구현. 요청 예시 · 세부 작업 · 내 지침 · 선택에 담기 동작은 그대로 옮긴다. 아이콘 크기는 `.archiveDetailHead .archiveMark`에서 44px.
- [ ] **Step 4:** 같은 명령 PASS, `pnpm --filter @cubespace/client check` PASS.
- [ ] **Step 5:** commit `"feat: 스킬 상세 창을 읽기 순서대로 재배치"`.

### Task 6: 분류 아이콘 32개 (model: sonnet)

**Files:**

- Modify: `apps/client/src/renderer/screens/presets/SkillCategoryIcon.tsx`
- Test: `apps/client/test/skillCategoryIcon.test.tsx` (새 파일)

**Interfaces:**

- Produces: `MARKS`에 새 분류 27개(`archive-releases.json`의 `category` 값 그대로). 그림은 20×20 선 `path` 하나, 색은 기존 토큰. 계열: 개발(개발·작업 관리, API·개발자 문서, 소프트웨어 테스트·QA, 성능 측정·최적화, 데이터베이스·SQL) `--z1`; 디자인(디자인·시각화, UI 모션·애니메이션, 디자인 토큰·컴포넌트 체계, 브랜드 가이드·제작물, 접근성 점검, 게임 설계·제작) `--z4`; 기획(기획·조사, 제품 로드맵·우선순위, 제품 요구사항·인수 기준, 고객 조사·인터뷰, 실험·측정, 업무 흐름·구조 도식화) `--z3`; 문서·소통(마케팅·문서, 출시·변경 공지, 이메일·뉴스레터 제작, 회의·협업 기록, 지식 관리·위키, 번역·현지화, 검색 유입·SEO) `--accent-ink`; 미디어(음성·자막 제작) `--z2`; 학습(교육·강의 설계, 취업·면접 준비) `--ok`.

- [ ] **Step 1: 실패하는 시험** — (a) `archive-releases.json`과 `list.json`의 모든 `category`가 `MARKS`에 있다(표를 내보내거나 렌더 결과의 `path`가 폴더 그림이 아님으로 확인), (b) 32개 `path`가 모두 다르다, (c) 모르는 분류는 폴더, 빈 분류는 전체 그림(지금 동작).
- [ ] **Step 2:** `pnpm --filter @cubespace/client test -- skillCategoryIcon` → FAIL.
- [ ] **Step 3:** 27개 그림 추가(각 분류를 떠올리게 하는 단순한 선: 예 SEO=돋보기+위 화살표, 번역=말풍선 둘, SQL=원통). 시험이 `MARKS`를 읽을 수 있게 필요하면 `export`.
- [ ] **Step 4:** PASS + `pnpm --filter @cubespace/client check` PASS.
- [ ] **Step 5:** 개발 앱에서 아카이브를 열어 카드 아이콘과 상세 창을 밝은 · 어두운 테마로 스크린샷 확인(`/run` 또는 `/browse`). 확인 결과를 PR 설명에 적는다.
- [ ] **Step 6:** commit `"feat: 스킬 분류 27개에 아이콘 추가"`.

### Task 7: 전체 검증

- [ ] `pnpm check` (루트) PASS.
- [ ] `superpowers:verification-before-completion` → `/codex review`.
- [ ] 시안 서버 종료, `.superpowers/brainstorm` 정리 제안.

## 순서와 병렬

Task 1 → (Task 2 ∥ Task 5 ∥ Task 6) → Task 3 → Task 4 → Task 7. Task 3의 글 작성은 Task 2의 검사기가 있어야 시작한다.
