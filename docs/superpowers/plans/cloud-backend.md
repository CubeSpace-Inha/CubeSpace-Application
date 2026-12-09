# 클라우드 백엔드 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 서버가 틀 · 과정 지시문 · 스킬 목록(라이브러리)을 내려주고, 프리셋 초안을 만들고, 작업 뒤 스킬 평가를 기록한다. 서버는 배포할 수 있는 한 파일(`apps/server/dist/server.cjs`)로 빌드된다.

**Architecture:** 틀을 코드(`FRAMES` · `USAGE_SAMPLES`)에서 데이터(`Library`)로 바꾸고, core가 받은 것 > `library.json` > 앱 기본본 차례로 쓴다. 새 패키지 `apps/server`는 fetch 표준 `Request → Response` 처리 함수 + Node 어댑터 + Postgres + Claude API다. core의 `cloud.ts` 하나만 서버와 말하고, 화면은 지금처럼 core에만 말한다.

**Tech Stack:** TypeScript 6.0.3, Node 22, Vitest 5.0.3, esbuild 0.28.2, `pg`, `@anthropic-ai/sdk`(`client.messages.parse` + `output_config.format: jsonSchemaOutputFormat(schema)` → `parsed_output`, `@anthropic-ai/sdk/helpers/json-schema`. context7 `/anthropics/anthropic-sdk-typescript`로 2026-12-07 확인), React 19.

**Spec:** `docs/superpowers/specs/cloud-backend.md`(2026-12-07 승인). 실행자는 이 계획과 함께 읽는다.

## Global Constraints

- 메시지 · 요청 형식은 `packages/protocol/src`에만 둔다. 서버 HTTP 형식은 `packages/protocol/src/cloud.ts`.
- `CubeSpaceApi`를 바꾸면 `packages/protocol/src/api.ts` · `apps/core/src/api.ts` · `apps/client/src/renderer/dev/fakeApi.ts`(CLAUDE.md의 `test/fakeApi.ts`는 지금 이 자리다) · `apps/client/src/preload/index.ts`의 `METHODS`를 같은 커밋에서 고친다. 가짜 API는 core와 같은 규칙으로 거절한다.
- 서버로 가는 것은 둘뿐이다. 초안 요청 `{ purpose, size, log, consent }`, 평가 `{ id, planId?, promptVersion?, edited?, frame, frameVersion, items }`. 할 일 글 · 작업 흐름 · 작업 폴더 · 파일 경로 · 코드는 보내지 않는다.
- 서버 `drafts` 저장: `log` false면 행을 만들지 않고 `usage` 횟수 · 토큰만 더한다. `log` true면 메타데이터만. `log`와 `consent`가 모두 true일 때만 용도 글과 초안 본문을 남긴다.
- LLM 키는 서버 환경 변수(`apps/server/.env`)에만. 설치 키는 core의 `install.json`에만 두고 snapshot · renderer · 로그에 넣지 않는다. 서버는 키의 SHA-256만 저장한다.
- 서버 로그는 `[server] <메서드> <길 이름> <상태> <오류 종류>`만. 길 이름은 정해 둔 넷(`installs` · `library` · `drafts` · `feedback`) 중 하나이고, 없는 길은 `notFound`로만 적는다(요청 경로 원문을 찍지 않는다). 요청 · 응답 본문, `Authorization`, LLM SDK 원본 오류 메시지도 찍지 않는다. core 로그에도 키 · 서버 주소를 찍지 않는다.
- 서버는 받은 본문을 저장할 때 아는 칸만 하나씩 새로 담는다(평가 `items[]` 안까지). 글 칸은 정해진 값(라이브러리 id · 프롬프트 판 · uuid)만 받아 자유 글이 남을 길을 만들지 않는다. 예외는 동의한 용도 글 · 초안 본문뿐이다.
- 클라우드 실패가 패드 · 창 · 저장된 프리셋 실행을 막지 않는다. 라이브러리 차례: 이번에 받은 것 > `library.json` > 기본본.
- 한 번 낸 틀의 id · 크기 · 과정 목록(개수 · 차례 · key · 권한)과 스킬 id는 바꾸지 않는다. 빼지 않고 `hidden`(틀 · 스킬) · `revoked`(스킬)로 바꾼다. 틀 · 스킬의 `version`은 줄지 않는다.
- 의존성은 정확한 버전으로 고정한다(`pnpm add -E`). `pnpm-lock.yaml`은 같은 커밋에 넣는다.
- 주석은 한국어 한두 줄, 이유만. 컴포넌트 파일 하나에 컴포넌트 하나. 결과를 안 쓰는 Promise 앞에 `void`. 화면 테스트는 역할과 이름으로 찾는다.
- 커밋은 CONTRIBUTING 규칙(`접두사: 명사형 제목`, 50자 이내, 꼬리 줄 없음). 브랜치 `feat/cloud-backend`. push하지 않는다. `git add`는 경로를 적어서 한다(`-A` · `commit -a` 금지: sandbox가 `apps/core/.env.example`을 지운 파일로 보이게 한다).
- 태스크마다 끝에 바뀐 패키지마다 `pnpm --filter @cubespace/<pkg> check`와 `./node_modules/.bin/prettier --check . '!apps/core/.env.example'`를 통과시킨다. sandbox에서 `listen EPERM`으로만 실패하는 시험(소켓을 여는 것)은 "sandbox 미확인"으로 적고 통과라고 쓰지 않는다. 루트 `pnpm check`는 Task 15에서 Sungwo가 sandbox 밖에서 돌린다.

## Review Focus

1. 서버 주소는 있는데 서버가 한 번도 닿지 않는 새 설치: 앱을 켜고, 초안을 만들고, 작업 뒤 평가를 보내도 오류 없이 돈다. 초안은 견본 + 까닭, 평가는 `outbox.json`에 남는다. → Task 10 · Task 11 시험
2. 서버 DB를 비워 저장된 키가 401을 받으면 새 키를 받아 한 번만 다시 하고, 두 번째 401이면 거기서 멈춘다(키 요청이 끝없이 돌지 않는다). → Task 10 시험
3. 작업이 도는 중에 새 라이브러리가 와도 그 작업은 시작 때 지시문으로 끝까지 가고, 다음 작업부터 새 지시문을 쓴다. → Task 1 시험
4. 서버가 과정 권한 · 차례를 바꾸거나 틀 · 스킬을 뺀 라이브러리를 보내면 core가 버리고 쓰던 것을 그대로 쓴다. → Task 3 시험
5. 서버가 답하지 않으면 core가 90초에 견본으로 돌아가고, 화면은 120초 호출 한도 오류를 보지 않는다. → Task 10 · Task 11 시험

## 실행 전 준비(Sungwo)

- 이 계획과 스펙은 `feat/cloud-backend` 브랜치의 첫 커밋으로 넣는다(main에 바로 커밋하지 않는다).
- sandbox가 npm 레지스트리를 막고, 세션 밖 워크트리 만들기도 막을 수 있다. 막히면 아래를 Sungwo가 `! <명령>`으로 실행한다.
  - `git worktree add .worktrees/cloud-backend -b feat/cloud-backend` 뒤 그 폴더에서 `pnpm install`
  - Task 6: `pnpm install`(새 패키지 연결), Task 9: `pnpm --filter @cubespace/server add -E pg @anthropic-ai/sdk` · `pnpm --filter @cubespace/server add -D -E @types/pg`
- Task 15에는 로컬 PostgreSQL과 Anthropic API 키가 필요하다(키는 Sungwo가 `apps/server/.env`에 직접 넣는다).

---

### Task 1: 틀을 코드에서 데이터로 (모델: opus, 여러 패키지 리팩터)

동작은 그대로 두고 틀 · 지시문을 `LibFrame[]` 데이터로 옮긴다. 저장된 프리셋의 `md` · `sha256`을 빼고, 실행할 때 지금 틀의 지시문으로 `md`를 만든다.

**Files:**

- Create: `packages/protocol/src/library.ts`, `packages/protocol/test/library.test.ts`, `apps/core/src/frames.ts`, `apps/core/test/frames.test.ts`
- Modify: `packages/protocol/src/{usage.ts,snapshot.ts,ai.ts,api.ts,index.ts}`, `packages/protocol/test/{usage.test.ts,ai.test.ts}`
- Modify: `apps/core/src/{api.ts,persist.ts,seed.ts,draft.ts,aiExec.ts,picker.ts,store.ts,index.ts}`, 그 시험(`usage` · `led` · `ledPersist` · `draft` · `aiExec` · `picker` · `ai`)
- Modify: `apps/client/src/renderer/model/{presets.ts,aiWindow.ts,dragDrop.ts,draft.ts}`, `screens/PickerScreen.tsx`, `screens/presets/{Talk.tsx,DraftMsg.tsx,Sheet.tsx,PresetLed.tsx}`, `dev/{fakeApi.ts,fixtures.ts}`, 그 시험(`fixtures.test.ts` · `pickerScreen.test.tsx` 등)

**Interfaces:**

- Produces (`packages/protocol/src/library.ts`):

```ts
export type Access = "read" | "write";
export type LibStage = {
  key: string;
  title: string;
  access: Access;
  role: string;
  dont: string[];
  result: [heading: string, guide: string][];
};
export type LibFrame = { id: string; name: string; size: WorkSize; version: number; hidden?: true; stages: LibStage[] };
export type FrameInfo = {
  id: string;
  name: string;
  size: WorkSize;
  version: number;
  hidden: boolean;
  stages: { key: string; title: string; access: Access }[];
}; // snapshot용(지시문 본문 없음)
export type FrameLike = {
  id: string;
  name: string;
  size: WorkSize;
  version: number;
  hidden?: boolean;
  stages: { key: string; title: string; access: Access }[];
}; // LibFrame · FrameInfo 둘 다 받는 도우미 인자
export const DEFAULT_FRAMES: LibFrame[]; // dev · lecture · quick, version 1. 과정은 지금 FRAMES, role · dont · result는 지금 USAGE_SAMPLES의 같은 과정
export const frameInfos: (frames: LibFrame[]) => FrameInfo[];
export const isSmall: (frames: FrameLike[], id: string) => boolean; // 모르는 틀은 false
export const stageAccess: (frames: FrameLike[], frame: string, key: string) => Access | null;
export const stagesMatchFrame: (frames: FrameLike[], d: { frame: string; stages: { key: string }[] }) => boolean; // 모르는 틀은 false
export function stagesOf(frames: FrameLike[], d: UsageDraft): UsageStage[]; // buildStages 대신. 권한은 틀 것, provider는 providerOf
export function runMd(frame: LibFrame, stage: { key: string; tasks: string[] }): string | null; // stageMd(frame.id, 틀 과정 title · access · role · dont · result + 할 일). 틀에 없는 key면 null
export function draftFromSample(frames: FrameLike[], purpose: string, size: WorkSize): UsageDraft; // usage.ts에서 옮김. 아래 규칙
```

`draftFromSample`: 지금 규칙으로 견본을 고른다. 그 틀이 모르거나 숨긴 것이면 크기가 맞고 틀을 쓸 수 있는 첫 견본으로 바꾼다. 그런 견본도 없으면 그 크기의 숨기지 않은 첫 틀로 만들고, 과정마다 할 일은 `[과정 제목]`, 스킬은 빈 목록이다(숨긴 틀이 견본으로 되살아나지 않게).

- Produces (`snapshot.ts`): `FrameId = string`. `UsageStage`에서 `md` · `sha256`을 뺀다. `Snapshot.frames: FrameInfo[]`. `AiRun.frame: string`, `AiRun.frameVersion: number`(시킬 때의 틀).
- Produces (`apps/core/src/frames.ts`): `applyFrames(s: Snapshot, frames: LibFrame[]): void` — `s.frames = frameInfos(frames)`, 아는 틀이고 과정이 맞는 프리셋은 과정 `title` · `access`를 틀 것으로 맞춘다. 나머지 프리셋은 그대로 둔다.
- Produces (`apps/core/src/aiExec.ts`): `createAiExec(o: { store; dataDir; open; frames: () => LibFrame[] })`.
- `usage.ts`에서 `FRAMES` · `USAGE_SAMPLES` · `UsageSample` · `buildStages` · `isSmall` · `stageAccess` · `stagesMatchFrame` · `draftFromSample`을 뺀다(뒤의 넷은 `library.ts`로). `stageMd` · `PRESET_SAMPLES` · `settingLabel` · `providerOf` 등은 남는다.
- core `draft.ts`의 `draftAsk` · `draftFrom`은 첫 인자로 `frames: FrameLike[]`를 받게만 바꾼다(Task 7에서 옮긴다). 크기의 틀 = `frames.filter((f) => f.size === size && !f.hidden)`.

- [ ] **Step 1: 실패하는 시험을 쓴다**

`packages/protocol/test/library.test.ts`:

```ts
test("DEFAULT_FRAMES는 옛 FRAMES와 과정이 같다", () => {
  const keys = Object.fromEntries(DEFAULT_FRAMES.map((f) => [f.id, f.stages.map((s) => s.key)]));
  expect(keys).toEqual({
    dev: ["plan", "design", "implement", "review"],
    lecture: ["plan", "research", "write", "review"],
    quick: ["do"],
  });
  expect(DEFAULT_FRAMES.map((f) => [f.id, f.size, f.version])).toEqual([
    ["dev", "big", 1],
    ["lecture", "big", 1],
    ["quick", "small", 1],
  ]);
  expect(DEFAULT_FRAMES[0]!.stages.filter((s) => s.access === "write").map((s) => s.key)).toEqual(["implement"]);
});
test("runMd는 틀의 지시문과 프리셋의 할 일로 만든다", () => {
  const md = runMd(DEFAULT_FRAMES[0]!, { key: "implement", tasks: ["A 하기"] })!;
  expect(md).toContain("access: write");
  expect(md).toContain("1. A 하기");
  expect(md).toContain(DEFAULT_FRAMES[0]!.stages[2]!.dont[0]!);
  expect(md).toContain("### 구현 단위");
  expect(runMd(DEFAULT_FRAMES[0]!, { key: "nope", tasks: [] })).toBeNull();
});
test("모르는 틀", () => {
  expect(isSmall(DEFAULT_FRAMES, "gone")).toBe(false);
  expect(stageAccess(DEFAULT_FRAMES, "gone", "plan")).toBeNull();
  expect(stagesMatchFrame(DEFAULT_FRAMES, { frame: "gone", stages: [] })).toBe(false);
});
test("draftFromSample은 숨긴 틀의 견본을 건너뛴다", () => {
  const frames = DEFAULT_FRAMES.map((f) => (f.id === "lecture" ? { ...f, hidden: true as const } : f));
  expect(draftFromSample(frames, "강의 슬라이드", "big").frame).toBe("dev");
});
test("쓸 수 있는 견본이 없으면 숨기지 않은 같은 크기 틀로 만든다", () => {
  const tiny: LibFrame = {
    ...DEFAULT_FRAMES[2]!,
    id: "tiny",
    stages: [{ ...DEFAULT_FRAMES[2]!.stages[0]!, title: "짧게" }],
  };
  const frames = [...DEFAULT_FRAMES.map((f) => (f.id === "quick" ? { ...f, hidden: true as const } : f)), tiny];
  const d = draftFromSample(frames, "오타", "small");
  expect(d.frame).toBe("tiny");
  expect(d.stages.map((s) => s.tasks)).toEqual([["짧게"]]);
});
```

옮긴 시험: `usage.test.ts`의 `stageAccess` · `buildStages` · `draftFromSample` 시험은 새 이름과 `DEFAULT_FRAMES` 인자로 `library.test.ts`에 옮긴다(`stagesOf는 초안의 access를 믿지 않는다` 포함).

`apps/core/test/frames.test.ts`: `applyFrames는 아는 틀의 과정 제목 · 권한을 틀 것으로 맞추고 모르는 틀은 그대로 둔다` — dev 프리셋의 plan 제목을 "옛 제목"으로, frame "gone" 프리셋을 하나 넣고 `applyFrames`를 부르면 앞의 것은 "기획", 뒤의 것은 그대로, `s.frames.map((f) => f.id)`는 `["dev", "lecture", "quick"]`.

core 시험(이미 있는 파일에 더한다):

- `usage.test.ts` `저장 파일의 모르는 틀 프리셋은 지우지 않는다`: `cubespace.json`에 frame `"gone"` 프리셋을 써 두고 `attachPersist` 뒤 `usages`에 남아 있다.
- `usage.test.ts` `모르는 틀 프리셋은 담거나 시킬 수 없다`: `addCubeSetting` · `startAi`가 `"틀을 찾을 수 없어요"`로 거절, `saveUsage`도 같은 말로 거절.
- `usage.test.ts` `과정이 틀과 다른 저장 프리셋은 남기되 담거나 시킬 수 없다`: 저장 파일의 dev 프리셋에서 design 과정을 빼 두면(남은 key는 모두 맞음) `attachPersist` 뒤에도 남고, 그 프리셋의 implement 줄로도 `startAi` · `addCubeSetting`이 `"프리셋의 과정이 틀과 달라요"`로 거절한다.
- `picker.test.ts` `모르는 틀이나 과정이 틀과 다른 프리셋은 고르기 목록에 없다`.
- `ai.test.ts`(protocol) `startAi는 틀 id와 틀 판을 남긴다`: `ai.frame === "dev"`, `ai.frameVersion === 1`.
- `aiExec.test.ts` `작업을 시작할 때 지금 틀의 지시문으로 md를 만든다`: 프리셋을 저장하고 큐브 줄을 `{ stage: "implement" }`로 담은 뒤, `frames()`가 dev implement의 role을 `"새 역할"`로 바꾼 틀을 돌려주게 하고 시키면, 첫 `thread/start`의 `developerInstructions`에 `"새 역할"`이 있다.
- client `pickerScreen.test.tsx` `모르는 틀의 프리셋도 기본 아이콘으로 그린다`: frame `"tiny"` 프리셋 줄을 고르는 중이어도 오류 없이 타일이 그려진다.
- `aiExec.test.ts` `도는 중에 틀이 바뀌어도 이번 작업의 다음 과정은 시작 때 지시문으로 간다`(Review Focus 3): 전체 과정 작업을 시작한 뒤 `frames()`를 바꾸고 다음 과정으로 넘기면 두 번째 `thread/start`의 지시문은 옛 role이다.

- [ ] **Step 2: 시험이 실패하는지 본다**

Run: `pnpm --filter @cubespace/protocol exec vitest run test/library.test.ts`
Expected: FAIL(`library` 모듈 없음)

- [ ] **Step 3: protocol을 구현한다**

`library.ts`에 위 Interfaces를 만들고 `usage.ts` · `snapshot.ts` · `ai.ts`를 바꾼다. `startAi`는 `s.frames`에서 틀을 찾고, 없으면 `"틀을 찾을 수 없어요"`로 던진다. 범위를 자르기 전에 프리셋 전체가 `stagesMatchFrame(s.frames, u)`가 아니면 `"프리셋의 과정이 틀과 달라요"`로 던진다(저장 파일 검사가 없어졌으므로 여기서 막는다). 과정 권한은 `stageAccess(s.frames, …)`로 정한다.

- [ ] **Step 4: core를 바꾼다**

- `store.ts` `emptySnapshot().frames = frameInfos(DEFAULT_FRAMES)`.
- `api.ts` `saveUsage`: 모르는 틀 → `"틀을 찾을 수 없어요"`, 과정이 다르면 지금처럼 `"과정이 틀과 달라요"`, 과정은 `stagesOf(s.frames, draft)`. `addCubeSetting`: 프리셋 틀이 `s.frames`에 없으면 `"틀을 찾을 수 없어요"`, 프리셋 과정이 틀과 다르면 `"프리셋의 과정이 틀과 달라요"`. 쓰지 않게 된 `sha256` 내보내기는 지운다.
- `persist.ts` `clean`: `FRAMES`를 쓰지 않는다. 모양이 맞는 프리셋은 틀과 상관없이 남기고, 과정은 `{ key, title, access, provider, tasks, skills }` 칸만 남긴다(옛 파일의 `md` · `sha256`을 버린다).
- `index.ts`: 저장 파일 · 견본을 넣은 뒤 `store.change((s) => applyFrames(s, DEFAULT_FRAMES))`(Task 3이 라이브러리로 바꾼다). `createAiExec`에 `frames: () => DEFAULT_FRAMES`.
- `aiExec.ts` `start`: 과정마다 `runMd(frame, 프리셋 과정)`으로 `md`를 만들어 쥔다. 틀이나 과정이 없으면 `"틀을 찾을 수 없어요"`로 실패한다.
- `picker.ts` `usageItems`: 프리셋 틀이 `s.frames`에 없거나 과정이 틀과 다른 줄은 뺀다.
- `seed.ts`: `DEFAULT_FRAMES`와 `stagesOf`로 만든다.

- [ ] **Step 5: client를 바꾼다**

- `model/presets.ts`: `frameLabel(frames: FrameInfo[], id: string): string` — 작은 작업이면 이름만, 아니면 `"<이름> 틀"`, 모르는 틀이면 `"없는 틀"`. `presetGroups(s)`는 `s.frames`를 쓴다.
- `isSmall` · `stageAccess`를 쓰는 곳은 스냅샷의 `frames`를 넘긴다(필요한 컴포넌트에 `frames` prop을 더한다). `aiWindow.ts`의 작은 작업 판정은 작업이 있으면 `isSmall(s.frames, ai.frame)`, 없으면 `isSmall(s.frames, cur.frame)`.
- `screens/PickerScreen.tsx`: 세 틀만 아는 `FRAME_ICON[frame]`을 `FRAME_ICON[frame] ?? "frame"`처럼 모르는 틀은 기본 아이콘으로 그린다(`FrameId`가 문자열이 되므로 타입도 맞춘다).
- `dev/fixtures.ts`: `OK.frames = frameInfos(DEFAULT_FRAMES)`, 견본 프리셋은 `stagesOf`, 견본 `AiRun`에 `frame` · `frameVersion`.
- `dev/fakeApi.ts`: `draftUsage`는 `draftFromSample(current.frames, …)`, `saveUsage` · `addCubeSetting`은 core와 같은 말로 거절.

- [ ] **Step 6: 확인한다**

Run: `pnpm --filter @cubespace/protocol check && pnpm --filter @cubespace/core check && pnpm --filter @cubespace/client check`
Expected: PASS(소켓 시험의 `listen EPERM`만 sandbox 미확인)

- [ ] **Step 7: 커밋한다**

```bash
git add packages/protocol apps/core/src apps/core/test apps/client/src apps/client/test
git commit -m "refactor: 틀과 과정 지시문을 데이터로 분리"
```

---

### Task 2: 화면 API에 스킬 평가 · 동의 · 초안 출처 더하기 (모델: sonnet)

**Files:**

- Create: `packages/protocol/src/cloud.ts`, `packages/protocol/test/cloud.test.ts`, `apps/core/src/plan.ts`, `apps/core/test/feedback.test.ts`
- Modify: `packages/protocol/src/{api.ts,snapshot.ts,ai.ts,index.ts}`, `apps/core/src/{api.ts,store.ts,index.ts}`, `Side`를 직접 만드는 시험 넷(`apps/core/test/{rig.ts,usage.test.ts,led.test.ts,ledPersist.test.ts}`: `rig.ts`에 `noCloud`를 두고 셋도 그것을 쓴다. `setup()`은 `cloud?` 선택 인자를 받는다), `apps/client/src/renderer/dev/{fakeApi.ts,fixtures.ts}`, `apps/client/src/preload/index.ts`, `apps/client/src/main/callTimeout.ts`, `apps/client/test/{callTimeout.test.ts,fakeAiApi.test.ts}`

**Interfaces:**

- Produces (`cloud.ts`):

```ts
export const PURPOSE_MAX = 500; // 용도 글. core가 잘라 보내고 서버는 넘으면 400
export const FEEDBACK_MAX = 20;
export type FeedbackKind = "good" | "bad" | "bug" | "conflict"; // 만족 · 불만족 · 버그 · 충돌
export type FeedbackItem = { skill: string; kind: FeedbackKind; with?: string }; // 화면 → core. with = 충돌 상대(conflict일 때만)
export type FeedbackLine = FeedbackItem & { version: number }; // core → 서버. 읽은 사본의 판
export type FeedbackReq = {
  id: string;
  planId?: string;
  promptVersion?: string;
  edited?: boolean;
  frame: string;
  frameVersion: number;
  items: FeedbackLine[];
}; // id = 제출 uuid
export type DraftReq = { purpose: string; size: WorkSize; log: boolean; consent: boolean };
export type DraftRes = { planId: string; promptVersion: string; libraryVersion: string; draft: UsageDraft };
export type InstallRes = { key: string };
export type CloudErrorCode = "bad" | "auth" | "notFound" | "limit" | "llm" | "server";
export type SampleWhy = "off" | "down" | "limit" | "bad"; // 견본 초안의 까닭. 글은 화면이 붙인다
export function checkFeedback(ai: AiRun | undefined, items: FeedbackItem[]): string | null; // 거절 까닭 또는 null
```

- Produces (`api.ts`): `CubeSpaceApi`에 `sendFeedback(slot: Slot, items: FeedbackItem[]): Promise<void>`(끝났거나 실패한 작업에서 읽은 스킬만, 한 작업에 한 번), `setShare(on: boolean): Promise<void>`(사용 기록 모으기가 꺼져 있으면 켜기를 거절). `DraftPlan = { id: string; promptVersion: string; hash: string }`. `UsageDraft`에 `from?: "server" | "sample"`, `why?: SampleWhy`, `plan?: DraftPlan`.
- Produces (`snapshot.ts`): `Usage.plan?: DraftPlan`. `AiRun.read: { id: string; version: number }[]`(읽은 목록 스킬, Task 5가 채운다), `AiRun.rated?: true`. `Snapshot.cloud: { on: boolean; share: boolean }`.
- Produces (`apps/core/src/plan.ts`): `draftHash(d: { name: string; priorities: string[]; stages: { tasks: string[]; skills: string[] }[] }): string` — `[name, priorities, stages.map((s) => [s.tasks, s.skills])]`의 JSON을 SHA-256(16진수).
- Produces (core `Side`): `cloud: { on: boolean; feedback(req: FeedbackReq): void; setShare(on: boolean): void }`. 이 태스크의 `index.ts`는 꺼진 것(`on: false`, 나머지 아무 일도 안 함)을 넘긴다. `rig.ts`에 `noCloud`를 더한다.

`checkFeedback` 규칙(이 차례로 첫 까닭): 작업이 `done` · `fail`이 아님 → `"끝난 작업에만 평가를 보낼 수 있어요"`, `rated` → `"이미 평가를 보냈어요"`, 항목 0개 또는 `FEEDBACK_MAX` 초과 → `"평가할 스킬을 골라 주세요"`, 스킬이 `ai.read`에 없음 · 같은 스킬 두 번 · conflict인데 `with`가 없거나 읽은 다른 스킬이 아님 · conflict가 아닌데 `with`가 있음 → `"평가가 잘못됐어요"`.

core `sendFeedback(slot, items)`: `cloud.on`이 false면 `"서버를 쓰지 않는 설정이에요"`, `checkFeedback`이 까닭을 주면 그것으로 거절. 아니면 한 번의 `store.change` 안에서 `ai.rated = true`로 하고, 요청을 만들어 `side.cloud.feedback(req)`: `id = randomUUID()`, `frame` · `frameVersion`은 `ai`의 것, 항목 `version`은 `ai.read`의 것. 작업의 프리셋이 남아 있고 `plan`이 있으면 `planId` · `promptVersion` · `edited = draftHash(프리셋) !== plan.hash`.

core `setShare(on)`: `on && !prefs.usageLog`면 `"사용 기록 모으기를 먼저 켜 주세요"`, 아니면 `side.cloud.setShare(on)`.

core `saveUsage`: `plan`은 초안의 것이 모양(세 칸 모두 글)이 맞으면 그것, 아니면 고치는 프리셋의 옛 `plan`. `from` · `why`는 저장하지 않는다. `startAi`(protocol)는 `read: []`로 시작한다.

`callTimeout`: `draftUsage`는 `120_000`.

- [ ] **Step 1: 실패하는 시험을 쓴다**

- `cloud.test.ts` `checkFeedback`: 맞는 것 null, `run` 작업 · `rated` · 빈 목록 · 읽지 않은 스킬 · 같은 스킬 두 번 · `with` 없는 conflict · 자기와 conflict · `with`가 붙은 good이 각각 위의 까닭.
- `feedback.test.ts`(core, `setup()`과 `noCloud` 대신 요청을 모으는 가짜 cloud):
  - `sendFeedback는 읽은 스킬의 판과 틀 판, 계획 id와 고쳤음을 싣는다`: `plan`이 있는 프리셋을 저장 → 할 일을 고쳐 다시 저장 → 작업을 `done`으로, `read: [{ id: "s1", version: 2 }]` → `sendFeedback(slot, [{ skill: "s1", kind: "good" }])` → 받은 요청이 `{ frame: "dev", frameVersion: 1, planId, promptVersion, edited: true, items: [{ skill: "s1", kind: "good", version: 2 }] }`를 담고 `id`가 uuid, 작업에 `rated: true`.
  - `클라우드가 꺼져 있으면 거절한다` · `한 작업에 한 번만 보낸다`.
  - `setShare는 사용 기록 모으기가 꺼져 있으면 켜기를 거절한다` · 켜져 있으면 가짜 cloud에 `true`가 간다.
  - `plan은 다시 저장해도 남는다`: `plan` 없는 초안으로 다시 저장해도 옛 `plan` 그대로.
- `callTimeout.test.ts`에 `expect(callTimeout("draftUsage")).toBe(120_000)`.
- `fakeAiApi.test.ts`에 가짜 API가 같은 까닭으로 거절하고 `rated`를 붙이는 시험.

- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/protocol exec vitest run test/cloud.test.ts` / Expected: FAIL

- [ ] **Step 3: 위 Interfaces와 규칙대로 구현한다**(네 곳 함께: protocol `api.ts` · core `api.ts` · `fakeApi.ts` · preload `METHODS`). `fixtures.ts`의 `OK.cloud = { on: true, share: false }`, 견본 `AiRun`에 `read`.

- [ ] **Step 4: 확인한다** — Run: protocol · core · client `check` / Expected: PASS

- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 화면 API에 스킬 평가와 초안 동의 추가"`(바꾼 경로만 `git add`)

---

### Task 3: core 라이브러리 — 기본본 · 저장본 · 받은 것 (모델: sonnet)

**Files:**

- Modify: `packages/protocol/src/library.ts`, `packages/protocol/test/library.test.ts`
- Create: `apps/core/src/library.ts`, `apps/core/test/library.test.ts`
- Modify: `apps/core/src/{index.ts,skills.ts,aiExec.ts}`(`safeId`를 protocol에서 가져온다)

**Interfaces:**

- Produces (protocol `library.ts`):

```ts
export type LibSkill = {
  id: string;
  name: string;
  desc: string;
  repo: string;
  commit: string;
  dir: string;
  files: string[];
  sha256: string;
  access: Access;
  license: string;
  version: number;
  state?: "hidden" | "revoked";
};
export type Library = { version: string; frames: LibFrame[]; skills: LibSkill[] }; // version = 서버가 붙인 내용 해시. 앱 기본본은 "default"
export const safeId: (id: string) => boolean; // core skills.ts에서 옮김
export const safePath: (p: string) => boolean; // core skills.ts에서 옮김
export function parseLibrary(raw: unknown): Library | null; // 칸 하나라도 모양이 틀리면 null. 아래 규칙
export function compatible(prev: Library, next: Library): boolean;
// prev의 틀마다 next에 같은 id가 있고 size · 과정(개수 · 차례 · key · access)이 같고 version이 줄지 않았다.
// prev의 스킬 id가 next에 모두 있고 version이 줄지 않았고, 철회된 스킬이 되살아나지 않았다
```

`parseLibrary`가 null을 주는 경우: 틀 · 과정 key · 스킬 id가 겹침, 1보다 작거나 정수가 아닌 `version`, 모르는 `access` · `size` · `state`, 작은 작업(`small`) 틀의 과정이 1개가 아님(화면이 작은 작업을 한 과정으로만 고친다), 크기마다 숨기지 않은 틀이 하나도 없음, 그리고 원격 스킬이 로컬 이름 칸을 건드리는 경우: 스킬 id가 `safeId`가 아니거나 `pc-` · `.`로 시작함(내 PC 스킬 · 받는 중 임시 폴더와 겹치지 않게), `repo`가 `^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$`가 아님, `commit`이 `^[0-9a-f]{40}$`가 아님, `sha256`이 `^[0-9a-f]{64}$`가 아님, `dir` · `files`가 `safePath`가 아님.

- Produces (`apps/core/src/library.ts`):

```ts
export const LIBRARY_FILE = "library.json";
export const DEFAULT_LIBRARY: Library; // { version: "default", frames: DEFAULT_FRAMES, skills: skills/list.json 항목 + version 1 }
export type LibraryLink = {
  current(): Library;
  offer(raw: unknown): boolean;
  onChange(fn: (lib: Library) => void): () => void;
};
export function createLibrary(o: { store: Store; dataDir?: string; log: (m: string) => void }): LibraryLink;
```

규칙:

- 켤 때 `library.json`이 `parseLibrary`를 지나고 `compatible(DEFAULT_LIBRARY, 그것)`이면 그것, 아니면 기본본. 바로 store에 반영한다.
- 반영: `applyFrames(s, lib.frames)`, 그리고 철회된 스킬 id를 과정에 단 프리셋에 `UsageFlag` `"revoked"`를 붙인다(이미 있으면 그대로).
- `offer(raw)`: 모양이 틀리면 false. `version`이 지금과 같으면 쓰지 않고 false. `compatible(지금, 새것)`이 아니면 `[core] 라이브러리 버림: 맞지 않음`을 찍고 false. 아니면 `library.json`에 임시 파일 + rename으로 쓰고(권한 0600), 반영하고, 구독자에게 알리고 true.
- `dataDir`가 없으면 파일 없이 기본본으로만 돈다.
- `index.ts`: 저장 파일 · 견본 다음, 스킬 앞에서 만든다. Task 1의 `applyFrames(s, DEFAULT_FRAMES)` 줄과 `frames: () => DEFAULT_FRAMES`를 `library.current().frames`로 바꾼다.

- [ ] **Step 1: 실패하는 시험을 쓴다**

`apps/core/test/library.test.ts`(임시 폴더):

- `저장본이 없으면 기본본이다` · `읽을 수 있는 저장본이면 그것을 쓴다` · `모양이 틀리거나 기본본과 맞지 않는 저장본은 버리고 기본본을 쓴다`.
- `판이 같으면 다시 쓰지 않는다`(파일 수정 시각 그대로, false).
- `과정 권한을 바꾼 라이브러리는 버린다`(Review Focus 4): dev implement의 access를 read로 바꾼 것 → false, `current()`와 `snapshot.frames` 그대로, 파일 그대로. 같은 꼴로 `틀을 뺀` · `과정 차례를 바꾼` · `스킬을 뺀` · `틀 판을 내린` · `크기를 바꾼` 경우도 false(`it.each`).
- `지시문 · 이름 · 과정 제목만 바꾼 라이브러리는 받아 저장하고 프리셋 과정 제목에 반영한다`: dev plan 제목 "계획 세우기" → true, `library.json`에 저장(POSIX에서 권한 0o600), 저장된 dev 프리셋의 plan 제목이 "계획 세우기".
- `새 틀과 숨긴 틀이 snapshot.frames에 보인다`.
- `철회된 스킬을 단 프리셋에 revoked 표시를 붙인다`.

`library.test.ts`(protocol)에 `parseLibrary`(`it.each`, 모두 null): 스킬 id `"../x"` · `"pc-x"` · `".tmp-x"`, 파일 `"../a"`, repo `"a/b/c"`, commit `"main"`, sha256 `"abc"`, access `"admin"`, version 0, 겹친 과정 key, 과정이 둘인 small 틀, quick을 숨겨 숨기지 않은 small 틀이 없음. 그리고 `DEFAULT_LIBRARY` 모양은 통과(core 시험).

- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/core exec vitest run test/library.test.ts` / Expected: FAIL

- [ ] **Step 3: 구현한다**

- [ ] **Step 4: 확인한다** — Run: protocol · core `check` / Expected: PASS

- [ ] **Step 5: 커밋한다** — `git commit -m "feat: core에 라이브러리 기본본과 저장본 추가"`

---

### Task 4: 스킬 목록을 라이브러리에서 · 판이 오르면 다시 받기 · 숨김 · 철회 (모델: sonnet)

**Files:**

- Modify: `packages/protocol/src/snapshot.ts`(`Skill`), `apps/core/src/{skills.ts,index.ts,aiExec.ts}`, `apps/core/test/{skills.test.ts,aiExec.test.ts}`
- Modify: `apps/client/src/renderer/screens/presets/StageDetail.tsx`, `apps/client/src/renderer/screens/ai/AiSkillMenu.tsx`(또는 그 목록을 넘기는 `AiInput.tsx`), `dev/fixtures.ts`, 그 시험

**Interfaces:**

- Consumes: Task 3 `LibraryLink`, `LibSkill`.
- Produces (`Skill`): `version: number`(내 PC 스킬은 0), `state?: "hidden" | "revoked"`.
- Produces (`skills.ts`): `LIST` · `ListItem`을 지우고

```ts
export const VERSIONS_FILE = ".versions.json"; // <data>/skills 안. { [스킬 id]: 받은 사본의 판 }. 기록이 없는 옛 사본은 1판
export function createSkills(o: {
  dataDir: string;
  home: string;
  fetchText: (url: string) => Promise<string>;
  store: Store;
  library: () => Library;
}): {
  refresh(): void;
  install(id: string): Promise<void>;
  importLocal(): number;
  update(): Promise<void>; // 철회된 사본을 지우고, 판이 오른 사본을 다시 받는다. 하나가 실패해도 나머지는 하고 던지지 않는다
  installedVersion(id: string): number | null; // 받아 둔 사본의 판. 없으면 null
};
```

규칙:

- `refresh`: 목록 스킬 = 라이브러리 스킬(`installed` = 폴더가 있고 철회되지 않음, `version`, `state`) + 내 PC 스킬.
- `install(id)`: 철회됐으면 `"철회된 스킬이에요"`로 거절. 받은 사본의 판이 라이브러리 판 이상이면 그대로 끝. 받기는 지금처럼(커밋 고정 주소 · 해시 대조 · `.tmp-<id>`). 받기를 마친 뒤 바꿔 넣기 직전에 지금 라이브러리에서 다시 보고, 그 사이 철회됐으면 임시 폴더를 지우고 `"철회된 스킬이에요"`로 거절한다. 이미 사본이 있으면 `.old-<id>`로 옮긴 뒤 새 것을 `<id>`로 옮기고 옛 것을 지운다. 받은 뒤 `.versions.json`에 판을 쓴다(임시 파일 + rename). 실패하면 옛 사본 · 판 기록이 그대로다.
- 실행 쪽(`aiExec.ts` `copySkills`)도 스냅샷에서 `state`가 `"revoked"`인 스킬은 복사하지 않는다. 이미 도는 과정에 복사된 사본은 그 과정이 끝날 때까지 남고, 다음 과정에서 임시 폴더를 비울 때 빠진다(턴을 끊지는 않는다).
- `index.ts`: 시작할 때와 `library.onChange` 때 `void skills.update()`.
- 화면: 스킬 넣기 목록(프리셋 과정 · AI 창)에서 `hidden` · `revoked`를 뺀다. 이미 단 스킬 칩은 철회됐으면 `"철회됨"`(warn)으로 보인다.

- [ ] **Step 1: 실패하는 시험을 쓴다** — `skills.test.ts`(가짜 `fetchText`, 가짜 라이브러리):
  - `목록 스킬은 라이브러리에서 오고 판 · 숨김이 실린다`.
  - `판이 오르면 받아 둔 사본을 새 판으로 바꾼다`(새 내용, `installedVersion` 2).
  - `다시 받기에 실패하면 옛 사본과 판이 그대로다`.
  - `철회되면 사본을 지우고 installed가 false, install은 거절한다`.
  - `받는 중에 철회되면 바꿔 넣지 않는다`: `fetchText`가 기다리는 동안 라이브러리를 철회로 바꾸면 거절되고 `<id>` 폴더가 생기지 않는다.
  - `기록이 없는 옛 사본은 1판으로 본다`.
  - `aiExec.test.ts` `철회된 스킬은 과정 임시 폴더에 복사하지 않는다`.
  - 화면 시험 `스킬 넣기 목록에 숨긴 · 철회된 스킬이 없다` · `철회된 스킬 칩에 철회됨이 보인다`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/core exec vitest run test/skills.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: protocol · core · client `check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 스킬 목록을 라이브러리 판에 맞춰 갱신"`

---

### Task 5: 작업에서 읽은 스킬과 그 판 모으기 (모델: sonnet)

**Files:** Modify `apps/core/src/{aiExec.ts,aiFlow.ts,index.ts}`, `apps/core/test/{aiExec.test.ts,aiFlow.test.ts}`

**Interfaces:**

- Consumes: Task 2 `AiRun.read`, Task 4 `installedVersion`.
- Produces (`aiFlow.ts`): `skillReads(item: unknown, skillFiles: ReadonlyMap<string, string>): string[]` — `commandExecution` 항목의 `commandActions` 중 `read`이면서 경로가 과정 임시 폴더의 `SKILL.md`인 것의 스킬 id를 모두(겹침 없이). 화면용 `flowOf`는 명령당 첫 스킬만 한 줄로 보이므로 평가 대상은 이것으로 모은다.
- Produces (`aiExec.ts`): `createAiExec(o: { …; skillVersion: (id: string) => number | null })`. `copySkills`가 복사할 때 그 사본의 판을 `skillVersion(id)`로 잡아 과정마다 쥔다(복사한 뒤 사본이 새 판으로 바뀌어도 Codex가 읽는 것은 복사본이다). `item/started` · `item/completed`마다 `skillReads`로 읽은 스킬을 찾아, 스냅샷에서 `source: "list"`인 것만 `ai.read`에 `{ id, version: 복사할 때 잡은 판 }`이 없을 때 더한다. 흐름 줄이 잘려도 `read`는 남는다.

- [ ] **Step 1: 실패하는 시험을 쓴다**
  - `aiFlow.test.ts` `skillReads는 한 명령이 읽은 스킬을 모두 돌려준다`: 한 명령의 `commandActions`가 SKILL.md 둘을 읽으면 두 id.
  - `aiExec.test.ts` `Codex가 읽은 목록 스킬만 판과 함께 read에 한 번씩 남는다`: 목록 스킬 둘을 배정하고 하나만 두 번 읽게 하면 `read`는 `[{ id: 그것, version: 2 }]`. 내 PC 스킬을 읽어도 빠진다.
  - `aiExec.test.ts` `복사한 뒤 판이 올라도 복사할 때의 판이 남는다`: 복사 뒤 `skillVersion`이 3을 돌려주게 바꾸고 읽게 하면 `read`의 판은 2.
  - `aiExec.test.ts` `흐름이 FLOW_MAX를 넘어 잘려도 read는 남는다`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/core exec vitest run test/aiExec.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/core check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: AI 작업에서 읽은 스킬과 판 기록"`

---

### Task 6: 서버 골격 · 라이브러리 · 설치 키 (모델: opus, 인증)

**Files:**

- Create: `apps/server/{package.json,tsconfig.json}`(tsconfig는 core 것과 같다), `apps/server/library/{library.json,published.json}`, `apps/server/src/{handler.ts,config.ts,library.ts,repo.ts,installs.ts,http.ts}`, `apps/server/test/{helpers.ts,library.test.ts,installs.test.ts,repoContract.ts,memoryRepo.test.ts}`

`package.json`: 이름 `@cubespace/server`, `private`, `type: module`, 의존성 `@cubespace/protocol: workspace:*`, 개발 의존성은 core와 같은 판(`@types/node 24.19.1`, `esbuild 0.28.2`, `typescript 6.0.3`, `vitest 5.0.3`). 스크립트:

```json
"build": "esbuild src/main.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist/server.cjs --external:pg-native",
"start": "node dist/server.cjs",
"migrate": "node dist/server.cjs migrate",
"lint": "eslint .", "typecheck": "tsc --noEmit", "test": "vitest run",
"check": "pnpm lint && pnpm typecheck && pnpm test"
```

(`src/main.ts`는 Task 9가 만든다. 이 태스크의 `check`는 build를 부르지 않는다.) 만든 뒤 Sungwo가 `pnpm install`.

`library/library.json`: `{ frames: LibFrame[], skills: LibSkill[] }`, 처음 내용은 core `DEFAULT_LIBRARY`의 `frames` · `skills`와 같다(`$TMPDIR`의 일회용 스크립트를 esbuild로 묶어 출력하고 `pnpm format`). `library/published.json`: 낸 것의 기록(덧붙이기만 한다)

```ts
type Published = {
  frames: {
    id: string;
    size: WorkSize;
    stages: [key: string, access: Access][];
    history: { version: number; hash: string }[];
  }[];
  skills: { id: string; history: { version: number; hash: string }[] }[];
};
// hash = 항목에서 version · hidden · state를 뺀 나머지의 JSON SHA-256(16진수). 처음 내용은 위 파일에서 만들고 history는 [{ version: 1, hash }]
```

내용을 고치면 같은 PR에서 그 항목의 `version`을 올리고 `history`에 한 줄을 덧붙인다(Task 6 시험이 강제한다). 그래야 core가 판으로 스킬을 다시 받고, 평가의 판이 내용을 가리킨다.

**Interfaces:**

```ts
// handler.ts
export type Ctx = { ip: string; now: number };
export type Deps = { repo: Repo; library: ServerLibrary; limits: Limits; newId(): string; newKey(): string }; // Task 7이 llm · prompt를 더한다
export function createHandler(d: Deps): (req: Request, ctx: Ctx) => Promise<Response>;
// 길: POST /installs · GET /library(Task 7: POST /drafts, Task 8: POST /feedback). 그 밖은 404 { code: "notFound" }.
// JSON이 아닌 본문 400 { code: "bad" }. 처리 중 던지면 500 { code: "server" }. 로그는 Global Constraints의 한 줄만
// http.ts
export const json: (status: number, body: unknown) => Response;
export const fail: (status: number, code: CloudErrorCode) => Response;
export function installOf(req: Request, repo: Repo): Promise<string | null>; // Authorization: Bearer <키> → 설치 id. 없거나 모르면 null
export const keyHash: (key: string) => string; // SHA-256 16진수
export const dayOf: (now: number) => Day; // UTC "YYYY-MM-DD"
// library.ts
export type ServerLibrary = Library & { body: string }; // body = GET /library 응답(켤 때 한 번 만든다)
export function loadLibrary(raw: unknown): ServerLibrary; // parseLibrary가 null이면 던진다(서버가 켜지지 않는다). version = sha256(JSON.stringify({ frames, skills }))의 앞 16자
// repo.ts
export type Day = string;
export type UsageKind = "installIp" | "draftKey" | "llm";
export type DraftRow = {
  planId: string;
  installId: string;
  promptVersion: string;
  libraryVersion: string;
  size: WorkSize;
  frame: string;
  skills: string[];
  purpose: string | null;
  draft: UsageDraft | null;
  at: number;
};
export type FeedbackRow = {
  id: string;
  installId: string;
  planId: string | null;
  promptVersion: string | null;
  edited: boolean | null;
  frame: string;
  frameVersion: number;
  items: FeedbackLine[];
  at: number;
};
export type Repo = {
  addInstall(id: string, keyHash: string, at: number): Promise<void>;
  installOf(keyHash: string): Promise<string | null>;
  count(day: Day, kind: UsageKind, subject: string): Promise<{ n: number; tokens: number }>; // 없으면 0 · 0
  take(day: Day, kind: UsageKind, subject: string, limit: number): Promise<boolean>; // 횟수가 limit보다 작을 때만 1 올리고 true. 한 번에(동시에 불러도 limit을 넘지 않는다)
  bump(day: Day, kind: UsageKind, subject: string, n: number, tokens: number): Promise<void>;
  addDraft(row: DraftRow): Promise<void>;
  draftOwner(planId: string): Promise<string | null>;
  addFeedback(row: FeedbackRow): Promise<void>; // 같은 id는 두 번째부터 아무 일도 하지 않는다
};
export function memoryRepo(): Repo & { dump(): unknown }; // 시험용. dump = 저장한 모든 행
// config.ts
export type Limits = { installsPerIpDay: number; draftsPerKeyDay: number; llmTokensPerDay: number };
export const DEFAULT_LIMITS: Limits = { installsPerIpDay: 20, draftsPerKeyDay: 30, llmTokensPerDay: 2_000_000 }; // 스펙 7장의 열린 질문: Sungwo가 정할 때까지의 처음 값
```

`POST /installs`: IP 칸 = `sha256(day + ":" + ip)`(IP 원문을 남기지 않는다). `take(day, "installIp", IP 칸, 한도)`가 false면 429 `limit`. 아니면 `key = newKey()`(기본 `randomBytes(32).toString("base64url")`), `addInstall(newId(), keyHash(key), now)`, 201 `{ key }`.
`GET /library`: 키 없이 200, `content-type: application/json`, 본문 `library.body`.

- [ ] **Step 1: 실패하는 시험을 쓴다**

`helpers.ts`: `call(handler, method, path, { body?, key?, ip?, now? })` → `{ status, body }`.

`library.test.ts`(실제 `library/*.json`을 읽는다):

- `library.json은 parseLibrary를 지난다`.
- `낸 틀은 id · 크기 · 과정(개수 · 차례 · key · 권한)이 published.json과 같다`.
- `낸 스킬 id는 모두 library.json에 있다`.
- `library.json의 틀 · 스킬은 모두 published.json에 적혀 있다`(새로 내면 같은 PR에서 적는다는 규칙).
- `항목마다 history의 판은 늘기만 하고, 마지막 줄이 지금 version · 내용 해시와 같다`(내용을 고치고 판을 안 올리면 실패한다).
- `loadLibrary의 version은 같은 내용이면 같고 과정 제목만 바꿔도 달라진다`.

`installs.test.ts`:

- `POST /installs는 키를 주고 서버는 해시만 저장한다`: 201, `JSON.stringify(repo.dump())`에 키 원문이 없고 `keyHash(key)`가 있다.
- `IP당 하루 한도를 넘으면 429, 다음 날은 다시 된다`(한도 2).
- `GET /library는 키 없이 200이고 version이 실린다`.
- `없는 길 404, JSON이 아닌 본문 400`. 없는 길 `/비밀-경로`로 보낸 뒤 로그에 `비밀-경로`가 없고 `notFound`만 있다.
- `처리 중 던지면 500이고 로그에 본문 · Authorization이 없다`: `repo.addInstall`이 던지게 하고 본문에 `"비밀-표시"`, 헤더에 `Bearer 비밀키`를 실어 보낸 뒤, `console.log` · `console.error` 감시에 두 글이 없다.

`repoContract.ts`: `repoContract(make: () => Promise<Repo>)` — 설치 · 키 찾기, `bump`가 더해지고 날 · 종류 · 칸마다 따로, `take`를 한도 3으로 동시에 다섯 번 부르면(`Promise.all`) true가 정확히 셋, `draftOwner`, 같은 id 평가 한 번. `memoryRepo.test.ts`가 메모리 구현으로 부른다(Task 9의 Postgres도 같은 것을 부른다).

- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/server exec vitest run` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/server check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git add apps/server pnpm-lock.yaml && git commit -m "feat: 서버 골격과 라이브러리 · 설치 키 추가"`

---

### Task 7: 서버 초안 만들기 (모델: sonnet)

**Files:**

- Create: `packages/protocol/src/draft.ts`, `packages/protocol/test/draft.test.ts`(core `test/draft.test.ts`를 옮겨 고친다), `apps/server/prompts/draftV1.ts`, `apps/server/src/{llm.ts,drafts.ts}`, `apps/server/test/drafts.test.ts`
- Delete: `apps/core/src/draft.ts`, `apps/core/test/draft.test.ts`
- Modify: `packages/protocol/src/index.ts`, `apps/server/src/handler.ts`

**Interfaces:**

```ts
// protocol draft.ts (core draftFrom을 옮긴다. 서버가 LLM 답을, core가 서버 초안을 같은 함수로 검사한다)
export const PRIORITY_MAX = 16,
  TASK_MAX = 60,
  PRIORITY_COUNT = 6,
  TASK_COUNT = 8,
  SKILL_COUNT = 5;
export function draftFrom(
  frames: FrameLike[],
  raw: unknown,
  purpose: string,
  size: WorkSize,
  skills: Set<string>,
): UsageDraft | null;
// 지금 규칙(글자 수 자르기, 틀 과정에 맞추기, 모르는 스킬 빼기, 과정마다 할 일 1개 이상) + 개수 자르기(우선순위 6, 과정마다 할 일 8 · 스킬 5) + 숨긴 틀 · 다른 크기 틀은 못 고름
// server llm.ts
export type DraftAsk = { system: string; user: string; schema: Record<string, unknown> };
export type Llm = { ask(a: DraftAsk): Promise<{ value: unknown; tokens: number }> }; // 실패는 LlmError
export class LlmError extends Error {} // 메시지는 늘 "llm"(SDK 원본 메시지를 싣지 않는다)
export type DraftPrompt = {
  version: string;
  ask(purpose: string, size: WorkSize, frames: LibFrame[], skills: LibSkill[]): DraftAsk;
};
// prompts/draftV1.ts
export const DRAFT_V1: DraftPrompt; // version "draft-v1". 본문은 core draftAsk 그대로, 틀 목록은 인자의 frames 중 그 크기의 숨기지 않은 것, 스킬은 hidden · revoked를 뺀 것
```

`Deps`에 `llm: Llm`, `prompt: DraftPrompt`를 더한다.

`POST /drafts` 차례:

1. 키 → 없거나 모르면 401 `auth`.
2. 본문 `DraftReq`: `purpose`를 trim한 길이 1~`PURPOSE_MAX`, `size` big · small, `log` · `consent` boolean. 아니면 400 `bad`.
3. 그날 `llm`(`"all"`) 토큰이 상한 이상이거나 `take(day, "draftKey", 설치 id, 한도)`가 false면 429 `limit`(LLM을 부르지 않는다). 토큰 상한은 부르기 전에 보고 끝난 뒤 더하는 무른 상한이라, 동시에 도는 요청만큼 넘을 수 있다(요청 하나는 `max_tokens` 4096 + 입력).
4. `llm.ask(prompt.ask(…))`. `LlmError`면 502 `llm`. 받은 토큰을 `llm` 칸에 더한다.
5. `draftFrom(frames, value, purpose, size, 쓸 수 있는 스킬 id)`가 null이면 502 `llm`.
6. `planId = newId()`. `log`면 `addDraft`(용도 글 · 초안 본문은 `log && consent`일 때만, 아니면 null).
7. 200 `DraftRes`.

- [ ] **Step 1: 실패하는 시험을 쓴다** — `drafts.test.ts`(답을 정해 둔 가짜 LLM, 부른 횟수 · 받은 `DraftAsk`를 쥔다):
  - `초안과 프롬프트 판 · 라이브러리 판을 돌려준다`.
  - `log가 꺼져 있으면 drafts에 아무것도 없고 usage 횟수 · 토큰만 오른다`.
  - `log만 켜져 있으면 용도 글 · 초안 본문이 남지 않는다`: `JSON.stringify(repo.dump())`에 용도 글이 없다.
  - `log와 consent가 모두 켜져 있으면 용도 글과 초안 본문을 남긴다`.
  - `키가 없거나 모르면 401`.
  - `키당 하루 한도를 넘으면 429이고 LLM을 부르지 않는다` · `하루 토큰 상한을 넘으면 429`.
  - `LLM이 던지면 502이고 로그에 원본 메시지가 없다`(가짜 LLM이 `"원본-오류"`를 품은 오류를 던진다).
  - `LLM 답이 틀과 맞지 않으면 502`.
  - `숨긴 틀 · 숨긴 스킬 · 철회된 스킬은 프롬프트에 없다`.
  - `용도 글이 비었거나 500자를 넘으면 400`.
  - protocol `draft.test.ts`: 옮긴 시험 + `개수를 자른다` + `숨긴 틀은 고를 수 없다`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/server exec vitest run test/drafts.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: protocol · core · server `check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 서버 초안 만들기 API 추가"`

---

### Task 8: 서버 스킬 평가 기록 (모델: sonnet)

**Files:** Create `apps/server/src/feedback.ts`, `apps/server/test/feedback.test.ts`. Modify `apps/server/src/handler.ts`.

`POST /feedback` 차례:

1. 키 → 401 `auth`.
2. 본문 검사(하나라도 틀리면 400 `bad`): `id`는 uuid 모양, `frame`은 라이브러리 틀 id, `frameVersion`은 1 이상 그 틀의 지금 판 이하 정수, `items` 1~`FEEDBACK_MAX`개, 항목마다 `skill`은 라이브러리 스킬 id, `version`은 1 이상 지금 판 이하 정수, `kind`는 넷 중 하나, `with`는 conflict일 때만 있고 라이브러리 스킬 id이고 `skill`과 다름. `planId`는 있으면 uuid 모양, `promptVersion`은 있으면 서버가 아는 프롬프트 판(`[DRAFT_V1.version]`) 중 하나, `edited`는 있으면 boolean.
3. `planId`가 있고 `draftOwner(planId)`가 이 설치가 아니면 `planId`를 null로 저장한다(거절하지 않는다).
4. `addFeedback` → 204. 행은 아는 칸만, `items`도 항목마다 `{ skill, version, kind, with? }`를 새로 만들어 담는다.

- [ ] **Step 1: 실패하는 시험을 쓴다** — `feedback.test.ts`:
  - `평가를 저장하고 204`.
  - `같은 제출 id를 두 번 보내도 한 번만 저장한다`.
  - `남의 planId · 기록 없는 planId는 비운 채 저장한다` · `계획 id 없는 평가도 받는다`.
  - `판이 0이거나 지금보다 크면 400` · `모르는 스킬 · 틀 400` · `with 없는 conflict 400` · `21개 400`.
  - `본문에 섞여 온 다른 칸은 저장하지 않는다`: 본문 맨 위와 `items[0]` 안에 `task: "비밀-할일"`, `workDir: "/비밀"`을 섞어도 `JSON.stringify(repo.dump())`에 없다.
  - `모르는 프롬프트 판 · uuid가 아닌 planId는 400`(자유 글이 남을 길을 막는다).
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/server exec vitest run test/feedback.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/server check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 서버 스킬 평가 기록 API 추가"`

---

### Task 9: 서버 실행 — Postgres · Claude · Node 어댑터 · 빌드 (모델: sonnet)

시작 전 Sungwo: `pnpm --filter @cubespace/server add -E pg @anthropic-ai/sdk`, `pnpm --filter @cubespace/server add -D -E @types/pg`.

**Files:**

- Create: `apps/server/src/{pgRepo.ts,claude.ts,node.ts,main.ts}`, `apps/server/test/{node.test.ts,pgRepo.test.ts,config.test.ts}`, `apps/server/README.md`
- Modify: `apps/server/src/config.ts`, 루트 `README.md`(구조에 `apps/server` 한 줄)

**Interfaces:**

```ts
// pgRepo.ts
export const MIGRATIONS: string[]; // 차례대로 한 번씩 적용하고 migrations(id integer primary key) 표에 적는다
export function migrate(pool: Pool): Promise<void>; // 여러 번 불러도 된다
export function pgRepo(pool: Pool): Repo;
// claude.ts
export function claudeLlm(o: { apiKey: string; model: string }): Llm;
// new Anthropic({ apiKey, timeout: 80_000, maxRetries: 0 }) — core의 90초 안에 끝나게.
// client.messages.parse({ model, max_tokens: 4096, system, messages: [{ role: "user", content: user }], output_config: { format: jsonSchemaOutputFormat(schema) } })
// → { value: parsed_output, tokens: usage.input_tokens + usage.output_tokens }. 어떤 오류든 LlmError
// node.ts
export function serve(
  handler: (req: Request, ctx: Ctx) => Promise<Response>,
  o: { port: number; host: string; trustProxy: boolean },
): Server;
// node:http. 본문이 64 KB를 넘으면 413 { code: "bad" }. ip = trustProxy면 X-Forwarded-For의 맨 오른쪽 값, 아니면 socket.remoteAddress
// config.ts
export type Config = {
  port: number;
  host: string;
  databaseUrl: string;
  anthropicKey: string;
  model: string;
  trustProxy: boolean;
  limits: Limits;
};
export function readConfig(env: Record<string, string | undefined>): Config;
// PORT(기본 8787) · HOST(기본 127.0.0.1: 앞에 둘 HTTPS 프록시만 붙게) · DATABASE_URL · ANTHROPIC_API_KEY · CLAUDE_MODEL(셋은 필수) ·
// TRUST_PROXY("1"이면 참) · INSTALLS_PER_IP_DAY · DRAFTS_PER_KEY_DAY · LLM_TOKENS_PER_DAY(없으면 DEFAULT_LIMITS).
// 필수 값이 없으면 빠진 이름만 적은 오류를 던진다(값은 싣지 않는다)
// main.ts: 인자가 "migrate"면 migrate 뒤 끝. 아니면 readConfig → pgRepo · claudeLlm · loadLibrary(library.json import) · DRAFT_V1 → serve
```

`MIGRATIONS[0]`:

```sql
create table installs (id text primary key, key_hash text not null unique, created_at timestamptz not null);
create table usage (day date not null, kind text not null, subject text not null, n integer not null default 0, tokens bigint not null default 0, primary key (day, kind, subject));
create table drafts (plan_id text primary key, install_id text not null references installs(id), prompt_version text not null, library_version text not null, size text not null, frame text not null, skills jsonb not null, purpose text, draft jsonb, created_at timestamptz not null);
create table feedback (id text primary key, install_id text not null references installs(id), plan_id text, prompt_version text, edited boolean, frame text not null, frame_version integer not null, items jsonb not null, created_at timestamptz not null);
```

`bump`는 `insert … on conflict (day, kind, subject) do update set n = usage.n + excluded.n, tokens = usage.tokens + excluded.tokens`, `take`는 `insert … values (…, 1, 0) on conflict (day, kind, subject) do update set n = usage.n + 1 where usage.n < $limit returning n`(행이 돌아오면 true, 한도가 0이면 넣지 않고 false), `addFeedback`은 `on conflict (id) do nothing`.

`apps/server/README.md`: 환경 변수 표(위 config), 로컬 실행(DB 만들기 → `apps/server/.env` → `pnpm --filter @cubespace/server build` → `node --env-file=apps/server/.env apps/server/dist/server.cjs migrate` → 같은 명령에서 `migrate`를 빼고 실행), Postgres 시험 명령, "배포(EC2 · HTTPS · 백업)는 배포 계획에서 정한다" 한 줄.

- [ ] **Step 1: 실패하는 시험을 쓴다**
  - `config.test.ts`: `필수 값이 없으면 빠진 이름만 알린다`(오류 글에 `DATABASE_URL`이 있고 다른 값의 내용은 없다), 기본값, 한도 덮어쓰기.
  - `node.test.ts`(127.0.0.1, 포트 0): `메서드 · 길 · 본문을 Request로 넘긴다`, `64 KB를 넘는 본문은 413`, `X-Forwarded-For는 trustProxy일 때만 ip가 된다`.
  - `pgRepo.test.ts`: `describe.skipIf(!process.env.CUBESPACE_PG_URL)` 안에서 `migrate`를 두 번 부르고 `repoContract`를 돌린다.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/server exec vitest run test/config.test.ts test/node.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다**
  - Run: `pnpm --filter @cubespace/server check` / Expected: PASS(`pgRepo.test.ts`는 skipped, `node.test.ts`가 sandbox에서 `listen EPERM`이면 미확인)
  - Run: `pnpm --filter @cubespace/server build && env -i PATH="$PATH" node apps/server/dist/server.cjs; echo "exit=$?"` / Expected: 빠진 이름(`DATABASE_URL` 등)만 찍고 `exit=1`
- [ ] **Step 5: 커밋한다** — `git add apps/server README.md pnpm-lock.yaml && git commit -m "feat: 서버 실행 어댑터와 Postgres · Claude 연결"`

---

### Task 10: core 클라우드 연결과 로컬 파일 (모델: opus, 키 · 재시도 상태)

**Files:** Create `apps/core/src/cloud.ts`, `apps/core/test/cloud.test.ts`

**Interfaces:**

- Consumes: Task 2 `DraftReq` · `DraftRes` · `FeedbackReq` · `InstallRes`, Task 3 `LibraryLink.offer`.

```ts
export const LIBRARY_EVERY_MS = 3_600_000;
export const DRAFT_MS = 90_000; // client의 draftUsage 한도(120초) 안에서 견본으로 돌아갈 여유
export const CALL_MS = 15_000; // 라이브러리 · 키 · 평가
export const INSTALL_FILE = "install.json"; // { url: string; key: string | null; share: boolean }
export const OUTBOX_FILE = "outbox.json"; // { url: string; items: FeedbackReq[] }, 200개를 넘으면 오래된 것부터 버린다
export const OUTBOX_MAX = 200;
export function cloudUrl(raw: string | undefined): string | null;
// https만. http는 호스트가 127.0.0.1 · localhost · [::1]일 때만. 계정 정보 · 물음 · # 이 있으면 null. 끝의 /를 뗀다
export class CloudFail extends Error { constructor(readonly why: SampleWhy) }
export type Cloud = {
  on: boolean;
  start(): void; // 라이브러리 받기 + outbox 보내기를 바로 한 번, 그 뒤 LIBRARY_EVERY_MS마다
  stop(): void;
  syncLibrary(until?: number): Promise<void>; // GET /library(키 없음) → library.offer. until(Date.now 기준 ms)이 있으면 그때까지만 기다린다. 실패해도 던지지 않는다
  draft(req: DraftReq, until: number): Promise<DraftRes>; // 키 받기 · 401 뒤 새 키 · 다시 보내기를 모두 until 안에서 한다(단계마다 남은 시간만 준다). 실패는 CloudFail
  feedback(req: FeedbackReq): void; // outbox에 넣고 flush
  flush(): Promise<void>; // 실패해도 던지지 않는다
  share(): boolean;
  setShare(on: boolean): void; // install.json에 쓰고 snapshot.cloud.share를 맞춘다
};
export function createCloud(o: { url: string | null; dataDir?: string; store: Store; library: Pick<LibraryLink, "offer">; fetch: typeof fetch; log: (m: string) => void; ms?: { draft: number; call: number } }): Cloud;
```

규칙:

- `url`이 null이거나 `dataDir`가 없으면 꺼짐: 요청을 하지 않고, `snapshot.cloud = { on: false, share: false }`, `draft`는 `CloudFail("off")`, `feedback`은 버린다.
- 켤 때 `install.json`의 `url`이 지금 주소와 다르면 키를 버리고 `share`를 false로 쓴다. `outbox.json`의 `url`이 지금 주소와 다르면 쌓인 평가도 버린다(옛 서버용 평가가 새 서버로 가지 않게). 파일은 임시 파일 + rename, 권한 0600.
- 요청은 `redirect: "error"`, `signal: AbortSignal.timeout(남은 시간)`. 라이브러리 · 키 · 평가는 `CALL_MS`, 초안은 `until`까지 남은 시간(키 받기 · 다시 보내기 포함)이고 남은 시간이 없으면 `CloudFail("down")`. `Authorization: Bearer <키>`는 초안 · 평가에만.
- 키는 첫 초안 · 평가 때 `POST /installs`로 받는다. 동시에 둘이 필요해도 요청은 하나다. 초안 · 평가가 401이면 키를 버리고 새 키로 한 번만 다시 한다. 다시 401이면 초안은 `CloudFail("down")`, 평가는 outbox에 남긴다.
- 상태 → 까닭: 429 → `limit`, 400 · 404 → `bad`, 그 밖의 오류 상태 · 연결 실패 · 시간 초과 → `down`, 응답 모양이 `DraftRes`가 아니면 `bad`.
- outbox: 앞에서부터 보낸다. 204면 지우고, 400 · 404면 버리고, 그 밖이면 거기서 멈추고 남긴다. 바뀌면 파일에 쓴다.
- 로그는 `[core] 클라우드 <길> <상태 또는 까닭>`만(키 · 주소 없음).

- [ ] **Step 1: 실패하는 시험을 쓴다** — `cloud.test.ts`(요청을 기록하는 가짜 `fetch`, 임시 폴더):
  - `cloudUrl` 표: `https://api.x/` → `https://api.x`, `http://127.0.0.1:8787` 통과, `http://example.com` · `https://u:p@x` · `https://x/?a=1` · `ftp://x` · `undefined` → null.
  - `주소가 없으면 꺼짐이다: 요청이 없고 snapshot.cloud.on이 false`.
  - `첫 초안 때 키를 받아 저장하고 다음 요청에 Bearer로 붙인다`(POSIX에서 `install.json` 권한 0o600).
  - `초안 요청 본문은 purpose · size · log · consent 네 칸뿐이다`.
  - `저장된 키가 401이면 새 키로 한 번만 다시 한다` · `두 번째도 401이면 down으로 끝나고 키 요청은 두 번뿐이다`(Review Focus 2).
  - `주소가 바뀌면 키를 버리고 동의를 끈다`.
  - `라이브러리는 Authorization 없이 받고 리디렉션을 따라가지 않는다`(가짜 fetch가 받은 `redirect: "error"`).
  - `초안 429는 limit, 500은 down, 모양이 틀리면 bad, 시간이 넘으면 down`(`until = Date.now() + 50`, signal을 따르는 가짜 fetch)(Review Focus 5).
  - `키 받기와 401 뒤 다시 보내기까지 합쳐도 until을 넘기지 않는다`: 키 받기가 30 ms, 초안이 401 뒤 다시 느리게 답하게 하고 `until = Date.now() + 80`이면 80 ms 언저리에 `down`으로 끝난다.
  - `주소가 바뀌면 옛 outbox를 버린다`.
  - `평가는 outbox에 남았다가 다음 flush에 같은 id로 다시 간다 · 400이면 버린다 · 204면 지운다`.
  - `서버가 한 번도 닿지 않아도 start · syncLibrary · flush가 던지지 않는다`(Review Focus 1).
  - `키 · 주소가 snapshot과 로그에 없다`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/core exec vitest run test/cloud.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/core check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: core 클라우드 연결과 설치 키 저장"`

---

### Task 11: core 이어 붙이기 — 초안 · 평가 · 동의 · 켜기 (모델: sonnet)

**Files:** Modify `apps/core/src/{api.ts,index.ts}`, `Side`를 직접 만드는 시험 넷(`apps/core/test/{rig.ts,usage.test.ts,led.test.ts,ledPersist.test.ts}`). Create `apps/core/test/cloudApi.test.ts`.

**Interfaces:**

- Consumes: Task 10 `Cloud` · `CloudFail` · `cloudUrl`, Task 7 `draftFrom`, Task 2 `draftHash`, Task 3 `LibraryLink`.
- Produces (`Side`): `cloud: Pick<Cloud, "on" | "draft" | "feedback" | "share" | "setShare" | "syncLibrary">`, `library: () => Library`.

`draftUsage(purpose, size)`:

1. `until = Date.now() + DRAFT_MS`(이 호출 전체의 한도. client 한도 120초 안). `p = purpose.trim().slice(0, PURPOSE_MAX)`. 견본 = `{ ...draftFromSample(s.frames, p, size), from: "sample", why }`.
2. `cloud.on`이 false면 견본(`off`).
3. `res = await cloud.draft({ purpose: p, size, log: prefs.usageLog, consent: prefs.usageLog && cloud.share() }, until)`. `CloudFail`이면 견본(그 까닭).
4. `res.libraryVersion !== side.library().version`이면 `await cloud.syncLibrary(until)`. 못 받았어도 지금 라이브러리로 검사한다(모르는 스킬은 빠지고, 모르는 틀이면 5에서 견본).
5. `d = draftFrom(지금 s.frames, res.draft, p, size, 숨김 · 철회가 아닌 라이브러리 스킬 id)`. null이면 견본(`bad`).
6. `{ ...d, from: "server", plan: { id: res.planId, promptVersion: res.promptVersion, hash: draftHash(d) } }`.

`index.ts`: `const cloud = createCloud({ url: cloudUrl(process.env.CUBESPACE_CLOUD_URL), dataDir: data, store, library, fetch, log })`, 하나만 도는 게 확인된 뒤 `cloud.start()`, 끝낼 때 `cloud.stop()`. Task 2의 꺼진 `cloud` 대역을 이것으로 바꾼다.

- [ ] **Step 1: 실패하는 시험을 쓴다** — `cloudApi.test.ts`(가짜 Cloud):
  - `클라우드가 꺼져 있으면 견본 초안과 off`.
  - `서버 초안은 from server와 plan(hash = draftHash)을 달고 온다`.
  - `서버가 실패하면 견본과 그 까닭이고 거절하지 않는다`(`down` · `limit` · `bad`)(Review Focus 1 · 5).
  - `라이브러리 판이 다르면 먼저 받고 검사한다`: 새 라이브러리에만 있는 스킬 id가 초안에 남는다.
  - `draftUsage는 cloud.draft와 syncLibrary에 같은 until(시작 + 90초)을 넘긴다`.
  - `서버 초안이 틀과 맞지 않으면 견본(bad)`.
  - `사용 기록 모으기가 꺼져 있으면 log · consent 모두 false, 켜고 share도 켜면 둘 다 true, share만 켜져 있고 사용 기록 모으기가 꺼지면 consent false`.
  - `sendFeedback는 cloud.feedback에 요청을 넘긴다`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/core exec vitest run test/cloudApi.test.ts` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/core check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 초안 만들기를 서버에 연결"`

---

### Task 12: 화면 — 견본 초안 알림과 계획 id 보존 (모델: sonnet)

**Files:** Modify `apps/client/src/renderer/model/draft.ts`, `screens/presets/DraftMsg.tsx`, `dev/fakeApi.ts`, `apps/client/test/{presetDraft.test.tsx,draft.test.ts}`

- `model/draft.ts`: `SAMPLE_WHY: Record<SampleWhy, string>` = `off` "서버를 쓰지 않는 설정이에요", `down` "서버에 연결할 수 없어요", `limit` "요청이 많아요. 잠시 뒤 다시 만들어 보세요", `bad` "서버가 준 초안을 쓸 수 없었어요". `toDraft(u)`는 `u.plan`을 옮기고, `toUsageDraft(d)`는 `plan`을 남기고 `from` · `why`는 뺀다.
- `DraftMsg`: 초안의 `from`이 `"sample"`이면 만든 과정 아래에 `<p className="note">서버 없이 만든 초안이에요. {SAMPLE_WHY[why]}</p>`.
- 가짜 API `draftUsage`: `from: "sample"`, `why`는 `current.cloud.on`이면 `"down"`, 아니면 `"off"`(core와 같은 결과 모양).

- [ ] **Step 1: 실패하는 시험을 쓴다**
  - `견본 초안이면 서버 없이 만든 초안이라는 말과 까닭이 보인다`(`getByText("서버 없이 만든 초안이에요. 서버에 연결할 수 없어요")`).
  - `서버 초안이면 그 말이 없다`(`draftUsage`를 `from: "server"` 초안을 주는 `vi.fn`으로 바꾼다).
  - `저장한 프리셋을 고쳐 다시 저장해도 plan이 넘어간다`(`saveUsage`가 받은 초안의 `plan`).
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/client exec vitest run test/presetDraft.test.tsx` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/client check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 견본 초안 알림과 계획 id 보존"`

---

### Task 13: 화면 — 작업 뒤 스킬 평가 (모델: sonnet)

**Files:** Create `apps/client/src/renderer/screens/ai/AiRate.tsx`, `apps/client/test/aiRate.test.tsx`. Modify `apps/client/src/renderer/screens/AiScreen.tsx`, `AiScreen.css`.

`AiRate({ api, slot, ai, skills })`, 보이는 조건은 `AiScreen`이 정한다: 상태가 `done` · `fail`이고, `snapshot.cloud.on`이고, `ai.read`가 하나 이상이고, `ai.rated`가 아닐 때. `ai.rated`이면 대신 `<p className="note">평가를 보냈어요.</p>`.

- 머리 `<h4>이번에 쓴 스킬은 어땠나요?</h4>`, 그 아래 `<small>고른 스킬만 보내요. 할 일 글과 작업 내용은 보내지 않아요.</small>`.
- 읽은 스킬마다 `role="radiogroup"`, 이름 `"<스킬 이름> 평가"`(이름은 `skills`에서, 없으면 id), 선택지 `만족` · `불만족` · `버그` · `충돌`. 읽은 스킬이 하나면 `충돌`은 `disabled`.
- `충돌`을 고르면 `<select aria-label="<스킬 이름>와 충돌한 스킬">`에 읽은 다른 스킬이 나온다.
- 버튼 `평가 보내기`: 하나 이상 골랐고 충돌마다 상대가 있을 때만 누를 수 있다. 고른 줄만 `void api.sendFeedback(slot, items)`로 보내고, 실패하면 `role="alert"`에 오류 글.

- [ ] **Step 1: 실패하는 시험을 쓴다** — `aiRate.test.tsx`(`createFakeApi(견본)`):
  - `끝난 작업에서 읽은 스킬마다 평가 줄이 보인다`.
  - `도는 중 · 클라우드 꺼짐 · 읽은 스킬 없음이면 안 보인다`.
  - `만족을 골라 보내면 sendFeedback(slot, [{ skill, kind: "good" }])`.
  - `충돌은 다른 읽은 스킬을 골라야 보낼 수 있다 · 스킬이 하나면 충돌을 고를 수 없다`.
  - `보낸 뒤 평가를 보냈어요가 보인다`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/client exec vitest run test/aiRate.test.tsx` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/client check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: AI 창에 작업 뒤 스킬 평가 추가"`

---

### Task 14: 화면 — 동의 스위치와 고지 문구 (모델: haiku)

**Files:** Modify `apps/client/src/renderer/screens/settings/AppGroup.tsx`, `apps/client/src/renderer/parts/Switch.tsx`(`disabled?: boolean` 더하기), `apps/client/test/settingsScreen.test.tsx`

`기록` 묶음, `사용 기록 모으기` 줄은 그대로 두고 `s.cloud.on`일 때만 아래를 더한다.

- 줄 제목 `초안 개선에 내 용도 글과 초안 보내기`. 설명은 사용 기록 모으기가 켜져 있으면 `우리 서버에 남겨 초안을 고치는 데 써요`, 꺼져 있으면 `사용 기록 모으기를 켜야 고를 수 있어요`.
- 스위치: `checked = prefs.usageLog && s.cloud.share`, `disabled = !prefs.usageLog`, 바꾸면 `void api.setShare(v).catch(fail)`.
- 그 아래 `<p className="note">초안을 만들 때 용도 글은 AI 회사(Anthropic)로 보내져요. 위 스위치를 꺼 두면 우리 서버에는 남지 않아요.</p>`

- [ ] **Step 1: 실패하는 시험을 쓴다**
  - `클라우드가 켜져 있을 때만 동의 줄과 고지 문구가 보인다`.
  - `사용 기록 모으기가 꺼져 있으면 동의 스위치가 꺼져 있고 누를 수 없다`(`getByRole("switch", { name: "초안 개선에 내 용도 글과 초안 보내기" })`가 `disabled`).
  - `켜면 setShare(true)`.
- [ ] **Step 2: 실패를 본다** — Run: `pnpm --filter @cubespace/client exec vitest run test/settingsScreen.test.tsx` / Expected: FAIL
- [ ] **Step 3: 구현한다**
- [ ] **Step 4: 확인한다** — Run: `pnpm --filter @cubespace/client check` / Expected: PASS
- [ ] **Step 5: 커밋한다** — `git commit -m "feat: 설정에 초안 개선 동의 스위치 추가"`

---

### Task 15: 로컬에서 끝까지 확인 (Sungwo와 함께, 코드 변경 없음)

- [ ] **Step 1:** Sungwo가 로컬 PostgreSQL에 DB를 만들고 `apps/server/.env`에 `DATABASE_URL` · `ANTHROPIC_API_KEY` · `CLAUDE_MODEL`을 넣는다.
- [ ] **Step 2:** `pnpm --filter @cubespace/server build && node --env-file=apps/server/.env apps/server/dist/server.cjs migrate`를 두 번 실행한다. Expected: 두 번 모두 `exit 0`.
- [ ] **Step 3:** 서버를 띄우고 `curl -s http://127.0.0.1:8787/library | head -c 120`. Expected: `{"version":"…","frames":[…`
- [ ] **Step 4:** `CUBESPACE_PG_URL=<DB 주소> pnpm --filter @cubespace/server exec vitest run test/pgRepo.test.ts`. Expected: PASS(skipped 아님)
- [ ] **Step 5:** 트레이 "종료"로 core까지 끄고 `CUBESPACE_CLOUD_URL=http://127.0.0.1:8787 pnpm dev`. 프리셋 화면에서 초안을 만든다. Expected: "서버 없이 만든 초안" 문구가 없다, 저장된다, 데이터 폴더에 `install.json`(권한 0600) · `library.json`이 생긴다.
- [ ] **Step 6:** 서버를 끄고 다시 초안을 만든다. Expected: "서버 없이 만든 초안이에요. 서버에 연결할 수 없어요", 패드 · 창 배치는 그대로.
- [ ] **Step 7:** 목록 스킬을 단 프리셋으로 작업을 끝내고 평가를 보낸다. Expected: 서버가 켜져 있으면 `feedback` 표에 한 줄, 꺼져 있으면 `outbox.json`에 남았다가 서버를 켜고 core를 다시 띄우면 표에 들어간다.
- [ ] **Step 8:** 사용 기록 모으기를 끈 채 초안을 만든 뒤 `select count(*) from drafts`. Expected: 늘지 않는다.
- [ ] **Step 9:** sandbox 밖에서 루트 `pnpm check`. Expected: PASS.

그 뒤 `/codex review` → PR. 배포(EC2 인스턴스 종류 · HTTPS 프록시와 인증서 · DB 백업 · `CUBESPACE_CLOUD_URL` 설치본 값)는 공식 문서를 확인하는 별도 배포 계획에서 정한다.

## 5.11 첨삭 · 검토 서버 이전

1. 메모리 저장소와 가짜 LLM으로 인증, 본문 검사, 첨삭 · 검토 공용 횟수 한도, 초안과 공유하는 토큰 한도, 본문 미저장을 검증한다.
2. core의 가짜 fetch로 전송 목적지와 필드, 401 재시도와 오류 문구를 검증한다. 검토 영수증은 검토한 최신본에만 발급하고 확정 단계에서는 로컬에서 확인한다.
3. 서버 주소가 꺼진 상태에서 견본을 만들고 대화 안내와 검토 단추를 확인한다. 로컬 서버와 Electron에서 ChatGPT 미연결 상태로 첨삭부터 확정까지 확인한다.
4. 루트에서 `pnpm check`를 실행한다. 서버를 먼저 배포한 뒤 앱을 배포한다.

### 선정 목록 연결 검증

1. 서버 라이브러리 테스트에서 선정, 해시 불일치, 미선정, 철회, 아카이브 미구성 사례를 확인한다.
2. 고정 커밋에서 실행 검증한 두 배포본을 공개 이력에 추가한다. 시작 시 선정 목록을 읽어 공개 상태를 계산하고 기존 초안·라이브러리 경로에 전달한다.
3. 실제 아카이브에 읽기 전용으로 연결해 공개 건수와 초안 후보를 대조한다. 설치와 실행 경로의 회귀 테스트 및 루트 `pnpm check`를 실행한다.
