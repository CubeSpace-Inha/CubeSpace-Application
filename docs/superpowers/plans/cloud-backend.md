# 클라우드 백엔드 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 스킬 · 프롬프트 라이브러리를 백엔드에서 내려받고, 우리 API로 계획을 만들고, 스킬별 만족 · 버그 · 충돌을 기록한다.

**Architecture:** 새 패키지 `apps/server`(Node 22 TS, fetch 표준 `Request → Response` 처리 함수 + Node 어댑터, Postgres, Claude API)를 둔다. core에 `cloudLink`(HTTPS)와 로컬 파일 저장을 더하고, 화면은 지금처럼 core에만 말한다. 계획 결과는 `snapshot.plan`으로 돌아온다.

**Tech Stack:** TypeScript 6, Node 22, Vitest 5, esbuild, `pg`(node-postgres), `@anthropic-ai/sdk`(`messages.parse` + `jsonSchemaOutputFormat`), React 19(화면).

**Spec:** `docs/superpowers/specs/cloud-backend.md`(승인됨). 실행자는 이 계획과 함께 읽는다.

## Global Constraints

- 메시지 · 요청 형식은 `packages/protocol/src`에만 정의한다. 서버 HTTP 형식은 `packages/protocol/src/cloud.ts`.
- `CubeSpaceApi`를 바꾸면 `packages/protocol/src/api.ts` · `apps/core/src/api.ts` · `apps/client/test/fakeApi.ts` · `apps/client/src/preload/index.ts`의 `METHODS`를 같은 커밋에서 고친다.
- 의존성은 정확한 버전으로 고정한다(`pnpm add -E`). 레포의 다른 `package.json`처럼 `^`를 쓰지 않는다.
- 서버로 가는 계획 입력은 `goal` · `effort` · `agents`(provider · role) · `consent`뿐이다. 프로젝트 경로 · 이름, 작업 대화, 코드는 보내지 않는다.
- `consent`가 false면 서버는 `goal` · `brief` · `steps`를 저장하지 않는다(null).
- LLM 키 · 설치 키는 화면(renderer)과 snapshot에 넣지 않는다. LLM 키는 `apps/server/.env`에만 두고 로그 · 오류 메시지에 값을 찍지 않는다.
- 서버 로그에는 요청 · 응답 본문, `Authorization` 헤더, LLM SDK의 원본 오류 메시지를 남기지 않는다. 경로 · 상태 코드 · 오류 종류(`CloudErrorCode`)만 남긴다. 동의하지 않은 요청문이 로그로 새지 않게 하기 위해서다.
- 주석은 한국어 한두 줄, 이유만. 컴포넌트 파일 하나에 컴포넌트 하나. 결과를 안 쓰는 Promise 앞에는 `void`. 화면 테스트는 역할과 이름으로 찾는다.
- 커밋 메시지는 CONTRIBUTING 규칙(`feat: 명사형 제목`, 50자 이내, 꼬리 줄 없음). 브랜치 `feat/cloud-backend`, push하지 않는다.
- 태스크마다 끝에 루트 `pnpm check`가 통과해야 한다.

## Review Focus

1. 백엔드가 꺼져 있거나 닿지 않을 때 앱을 켜도 창 배치는 그대로 돌고, 라이브러리는 저장본으로 보이고, 계획 요청은 "클라우드에 연결할 수 없어요"로 끝나야 한다. → Task 5 테스트
2. 서버 DB가 초기화돼 저장된 설치 키가 401을 받으면, 새 키를 받아 한 번만 다시 시도해야 한다. → Task 5 테스트
3. 계획을 받은 뒤 맡길 일을 고치면 이전 계획(작업 구체화 · 단계 · 추천)을 쓰지 않아야 한다. → Task 7 테스트
4. 라이브러리 업데이트로 큐브에 배정된 항목이 빠져도 오류 없이 지나가고, 로컬 프로젝트 · 에이전트는 남아야 한다. → Task 5 테스트
5. "계획 만들기"를 만드는 중에 또 누르면 두 번째 요청은 보내지 않아야 한다. → Task 5 · Task 7 테스트

## 실행 전 준비(Sungwo)

- 이 세션의 sandbox는 `pnpm install` · `pnpm add`와 `git worktree add`를 막는다. 해당 단계는 Sungwo가 `! <명령>`으로 실행한다.
- Task 10에는 LLM 키(`apps/server/.env`)와 접속할 Postgres 주소가 필요하다.

---

### Task 1: 화면 API에 계획 · 피드백 · 동의 추가 (모델: sonnet)

**Files:**

- Create: `packages/protocol/src/cloud.ts`
- Modify: `packages/protocol/src/api.ts`, `packages/protocol/src/snapshot.ts`, `packages/protocol/src/index.ts`
- Modify: `apps/core/src/api.ts`, `apps/core/src/store.ts`(`emptySnapshot`), `apps/core/src/index.ts`
- Create: `apps/core/src/cloudLink.ts`(이 태스크에서는 `offlineCloud`만)
- Modify: `apps/client/test/fakeApi.ts`, `apps/client/src/preload/index.ts`, `apps/client/src/renderer/dev/fixtures.ts`, `apps/client/src/renderer/model/ai.ts`
- Modify: `apps/core/test/core.test.ts`, `apps/core/test/server.test.ts`(Side 대역에 새 필드)
- Test: `apps/core/test/plan.test.ts`

**Interfaces:**

- Produces (`packages/protocol`):

```ts
// api.ts
export type Effort = "light" | "balanced" | "thorough";
// CubeSpaceApi에 추가
requestPlan(goal: string, effort: Effort): Promise<void>; // 결과는 snapshot.plan
sendFeedback(planId: string, items: FeedbackItem[]): Promise<void>;
setShare(on: boolean): Promise<void>; // 계획 개선에 요청 · 계획 보내기(동의)

// cloud.ts
export type LibraryItem = Profile & { kind: "prompt" | "skill" | "mcp"; version: number };
export type Library = { version: string; items: LibraryItem[] };
export type AgentInfo = { provider: string; role: "implement" | "plan" };
export type PlanReq = { goal: string; effort: Effort; agents: AgentInfo[]; consent: boolean };
export type PlanBrief = { scope: string; done: string; exclude: string };
export type Plan = { id: string; promptVersion: string; brief: PlanBrief; steps: [string, string][]; picks: string[] };
export type FeedbackKind = "good" | "bad" | "bug" | "conflict";
export type FeedbackItem = { profileId: string; version: number; kind: FeedbackKind; with?: string };
export type FeedbackReq = { id: string; planId: string; items: FeedbackItem[] }; // id: 제출 id(uuid), 다시 보내도 한 번만 저장
export type CloudErrorCode = "auth" | "limit" | "bad" | "llm" | "server";
export type CloudError = { code: CloudErrorCode; error: string };
// 엔드포인트: POST /installs → { key } · GET /library → Library · POST /plans → Plan · POST /feedback → 204

// snapshot.ts
Profile.version?: number; // 라이브러리 항목만
Settings.share: boolean;
export type PlanState =
  | { status: "making"; goal: string; effort: Effort }
  | { status: "ready"; goal: string; effort: Effort; plan: Plan }
  | { status: "failed"; goal: string; effort: Effort; reason: string };
Snapshot.plan: PlanState | null;
```

- Produces (core): `Side`에 `requestPlan(goal: string, effort: Effort): void` · `sendFeedback(planId: string, items: FeedbackItem[]): void` · `saveShare(on: boolean): void`(동의를 파일에 저장, 실패하면 던진다). `cloudLink.ts`의 `export type CloudSide = Pick<Side, "requestPlan" | "sendFeedback" | "saveShare">`, `export function offlineCloud(store: Store): CloudSide`(`saveShare`는 저장 없이 통과, 그래서 다음 시작 때 꺼짐으로 돌아간다).
- Produces (client): `createFakeApi()`가 `{ api, push, feedback }`를 돌려준다. `feedback: { planId: string; items: FeedbackItem[] }[]`는 `sendFeedback` 호출 기록이다.

- [ ] **Step 1: 실패하는 테스트 작성** `apps/core/test/plan.test.ts`

```ts
it("requestPlan: 빈 요청은 거절하고, 아니면 다듬어 side로 넘긴다", async () => {
  // createApi(createStore(), side) — side.requestPlan 호출을 calls에 쌓는다
  await expect(api.requestPlan("  ", "balanced")).rejects.toThrow("맡길 일이 비어 있음");
  await api.requestPlan("  로그인 고치기 ", "light");
  expect(calls).toEqual([["로그인 고치기", "light"]]);
});
it("sendFeedback: 항목이 없으면 거절", async () => {
  await expect(api.sendFeedback("p1", [])).rejects.toThrow("보낼 항목 없음");
});
it("setShare: 먼저 저장하고 settings.share를 바꾼다", async () => {
  await api.setShare(true);
  expect(saved).toEqual([true]);
  expect(store.get().settings.share).toBe(true);
});
it("setShare: 저장이 실패하면 거절하고 값은 그대로", async () => {
  // side.saveShare가 던지는 대역
  await expect(api.setShare(false)).rejects.toThrow("동의를 저장하지 못함");
  expect(store.get().settings.share).toBe(true);
});
it("offlineCloud: 계획 요청은 '클라우드 연결 없음'으로 실패한다", () => {
  offlineCloud(store).requestPlan("x", "light");
  expect(store.get().plan).toEqual({ status: "failed", goal: "x", effort: "light", reason: "클라우드 연결 없음" });
});
it("새 상태는 plan null · share false로 시작한다", () => {
  expect(emptySnapshot().plan).toBeNull();
  expect(emptySnapshot().settings.share).toBe(false);
});
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/plan.test.ts` → FAIL(타입 · 함수 없음)
- [ ] **Step 3: protocol 타입을 위 Interfaces대로 추가**하고 `index.ts`에서 `cloud`를 내보낸다. `cloud.ts` ↔ `snapshot.ts`는 `import type`으로만 서로 참조한다.
- [ ] **Step 4: core 구현** — `api.ts`에 세 메서드(오류 문구는 테스트 그대로, `setShare`는 `side.saveShare`가 성공한 뒤에만 store를 바꾼다), `emptySnapshot()`에 `plan: null` · `share: false`, `cloudLink.ts`에 `offlineCloud`(`sendFeedback` · `saveShare`는 아무것도 안 함), `index.ts`의 Side에 `offlineCloud(store)`를 잇는다. 기존 테스트의 Side 대역에 세 필드를 더한다.
- [ ] **Step 5: client 동기화** — `fakeApi`: `requestPlan`은 빈 요청 거절 후 `plan = { status: "making", goal: 다듬은 값, effort }`을 push, `sendFeedback`은 빈 항목 거절 후 `feedback`에 쌓기, `setShare`는 `settings.share` push. `preload` `METHODS`에 세 이름. `fixtures.ts`의 모든 Snapshot에 `plan: null`, `settings.share: false`, prompt · skill 항목(p4 · p6 · k1 · k2 · k3)에 `version: 1`. `model/ai.ts`의 `Effort`는 protocol 것을 가져와 다시 내보낸다(`export type { Effort }`).
- [ ] **Step 6: 확인** — 루트 `pnpm check` → 통과
- [ ] **Step 7: 커밋** — `git commit -m "feat: 계획 · 피드백 · 동의 화면 API 추가"`

---

### Task 2: 서버 골격 · 설치 키 · 라이브러리 (모델: opus — 인증)

**Files:**

- Create: `apps/server/package.json`, `apps/server/tsconfig.json`(`apps/core/tsconfig.json`과 같게)
- Create: `apps/server/src/repo.ts`, `apps/server/src/auth.ts`, `apps/server/src/limits.ts`, `apps/server/src/library.ts`, `apps/server/src/app.ts`
- Create: `apps/server/library/p4.json`, `p6.json`, `k1.json`, `k2.json`, `k3.json`
- Test: `apps/server/test/app.test.ts`, `apps/server/test/library.test.ts`, `apps/server/test/repo.test.ts`

**Interfaces:**

- Consumes: Task 1의 `Library` · `LibraryItem` · `CloudError` · `Effort` · `PlanBrief` · `FeedbackItem`
- Produces:

```ts
// repo.ts
export type UsageKind = "install-ip" | "plan-key" | "tokens";
export type PlanRecord = {
  id: string;
  installId: string;
  promptVersion: string;
  effort: Effort;
  picks: string[];
  goal: string | null;
  brief: PlanBrief | null;
  steps: [string, string][] | null;
  createdAt: Date;
};
export type FeedbackRecord = FeedbackItem & {
  submissionId: string;
  planId: string;
  installId: string;
  createdAt: Date;
};
export type Repo = {
  createInstall(keyHash: string): Promise<string>; // → installId(uuid)
  findInstall(keyHash: string): Promise<string | null>;
  usage(kind: UsageKind, subject: string, day: string): Promise<number>;
  addUsage(kind: UsageKind, subject: string, day: string, n: number): Promise<number>; // 더한 뒤 합계(한 번에 더하고 읽는다)
  savePlan(p: PlanRecord): Promise<void>;
  planOwner(planId: string): Promise<string | null>;
  saveFeedback(rows: FeedbackRecord[]): Promise<void>; // 같은 (submissionId, profileId)는 다시 저장하지 않는다
};
export function memoryRepo(): Repo & { plans: PlanRecord[]; feedback: FeedbackRecord[] };
// auth.ts
export function newKey(): string; // 32바이트 무작위, base64url
export function hashKey(key: string): string; // sha256 hex
export function bearer(req: Request): string | null;
// limits.ts
export type Limits = { installsPerIp: number; plansPerKey: number; tokensPerDay: number };
export function day(now: Date): string; // UTC "YYYY-MM-DD"
// library.ts
export function loadLibrary(dir: string): Library;
// app.ts (Task 3에서 deps가 늘어난다)
export type AppDeps = { repo: Repo; library: Library; limits: Limits; now?: () => Date };
export function createApp(d: AppDeps): (req: Request, ip: string) => Promise<Response>;
```

- [ ] **Step 1: 패키지 만들기** — `package.json`은 `apps/core/package.json`과 같은 모양(name `@cubespace/server`, `"type": "module"`, scripts `lint` · `typecheck` · `test` · `check`, 같은 devDependencies 버전, dependency `@cubespace/protocol: workspace:*`). Sungwo가 `! pnpm install` 실행.
- [ ] **Step 2: 실패하는 테스트 작성**

```ts
// app.test.ts — createApp({ repo: memoryRepo(), library: loadLibrary(<레포 library 폴더>), limits: { installsPerIp: 2, plansPerKey: 5, tokensPerDay: 1000 } })
it("설치 키를 받으면 그 키로 라이브러리를 받는다"); // POST /installs → 200 { key }(길이 > 20) · GET /library + Bearer → 200, ids에 "k1"
it("키가 없거나 틀리면 401 auth"); // body.code === "auth"
it("같은 IP는 하루 installsPerIp번까지만 키를 받는다"); // 같은 ip 3번째 → 429 code "limit", 다른 ip → 200
it("키 발급 응답은 저장되지 않게 cache-control: no-store");
it("모르는 경로는 404");
// library.test.ts
it("레포 library 폴더를 읽는다"); // items 5개, version은 12자리 hex
it("내용이 바뀌면 버전이 바뀐다"); // 임시 폴더 복사 후 한 파일 수정
it("id가 겹치거나 kind가 틀리면 파일 이름과 함께 던진다");
// repo.test.ts — repoContract(이름, 만들기 함수)를 memoryRepo로 돌린다(Task 4에서 pg도)
it("설치를 만들고 해시로 찾는다 · 없는 해시는 null");
it("사용량은 (종류, 대상, 날짜)마다 더해지고 addUsage는 더한 뒤 합계를 돌려준다");
it("같은 제출 id · 항목의 피드백은 한 번만 저장된다");
it("저장한 계획의 주인을 돌려준다 · 없는 계획은 null");
```

- [ ] **Step 3: 실패 확인** — `pnpm --filter @cubespace/server test` → FAIL
- [ ] **Step 4: 구현** — 위 시그니처대로. 응답은 JSON(`content-type: application/json`), 오류 본문은 `CloudError`(400 bad · 401 auth · 404 bad · 429 limit · 500 server). 키 발급은 `addUsage("install-ip", ip, day, 1)`의 합계가 `installsPerIp`를 넘으면 429로, 먼저 더하고 확인한다(동시 요청에도 한도를 넘지 않게). 라이브러리 파일은 `fixtures.ts`의 p4 · p6 · k1 · k2 · k3와 같은 id · name · icon, `version: 1`. 스킬의 `detail`은 경로 대신 설명 한 줄(k1 "긴 글을 핵심만 요약한다", k2 "실패한 테스트의 원인 후보를 알려 준다", k3 "웹에서 최신 자료를 찾아 출처와 함께 정리한다"). 라이브러리 버전은 이름순 파일 내용을 이어 붙인 sha256의 앞 12자리.
- [ ] **Step 5: 확인** — `pnpm --filter @cubespace/server check` → 통과, 루트 `pnpm check` → 통과
- [ ] **Step 6: 커밋** — `git commit -m "feat: 서버 설치 키와 라이브러리 배포 추가"`

---

### Task 3: 서버 계획 만들기 · 피드백 기록 (모델: sonnet)

**Files:**

- Create: `apps/server/src/llm.ts`, `apps/server/src/prompt.ts`, `apps/server/src/plan.ts`, `apps/server/prompts/plan.v1.md`
- Modify: `apps/server/src/app.ts`
- Test: `apps/server/test/plan.test.ts`, `apps/server/test/app.test.ts`

**Interfaces:**

- Consumes: Task 2의 `Repo` · `memoryRepo` · `createApp` · `Limits` · `day`
- Produces:

```ts
// llm.ts
export type LlmResult = { output: unknown; tokens: number }; // tokens = 입력 + 출력
export type Llm = { complete(system: string, user: string, schema: Record<string, unknown>): Promise<LlmResult> };
// prompt.ts
export type PlanPrompt = { version: string; text: string }; // version "plan.vN"
export function loadPlanPrompt(dir: string): PlanPrompt; // plan.vN.md 중 N이 가장 큰 것, 없으면 던짐
// plan.ts
export const PLAN_SCHEMA: Record<string, unknown>; // { brief{scope,done,exclude}, steps[{name,who}] 1~8개, picks string[] }
export function parsePlanReq(body: unknown): PlanReq; // 틀리면 던짐
export function planInput(req: PlanReq, lib: Library): string; // LLM user 메시지(JSON)
export function parsePlan(output: unknown, libraryIds: Set<string>): Pick<Plan, "brief" | "steps" | "picks">;
// app.ts
AppDeps에 prompt: PlanPrompt · llm: Llm 추가
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// plan.test.ts
it("parsePlanReq: goal은 1~2000자, effort는 세 값, agents는 10개까지, consent는 boolean");
it("planInput: 키는 goal · effort · agents · library뿐이고 라이브러리는 id · kind · name · detail만");
it("parsePlan: steps {name, who}를 [이름, 담당]으로 바꾸고, 없는 · 겹친 picks를 뺀다"); // picks ["k1","zz","k1"] → ["k1"]
it("parsePlan: 모양이 틀리면 '계획 모양이 틀림'을 던진다");
// app.test.ts (가짜 llm: 받은 인자를 기록하고 정해진 output · tokens를 돌려준다)
it("동의 안 하면 요청문 · 계획 본문은 저장하지 않는다"); // repo.plans[0]: goal · brief · steps === null, picks · promptVersion "plan.v1" 저장
it("동의하면 요청문 · 계획을 저장한다");
it("LLM이 실패하거나 모양이 틀리면 502 llm, 쓴 토큰은 센다");
it("키당 하루 plansPerKey번, 전체 하루 tokensPerDay를 넘으면 429 limit");
it("남의 계획에 피드백하면 404, 충돌인데 with가 없으면 400");
it("라이브러리에 없는 항목 id · 충돌 상대, 지금보다 높은 버전은 400"); // 자유 글이 id 칸으로 들어오지 못하게
it("피드백은 제출 id · 계획 id · 항목 id · 버전 · 종류로 저장되고 204, 같은 제출 id를 다시 보내도 한 번만 저장");
it("서버 로그에 맡길 일 문장이 남지 않는다"); // 동의 false + LLM 실패, 기록한 로그에 goal 문자열 없음
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/server test` → FAIL
- [ ] **Step 3: 구현** — `AppDeps`에 `log?: (m: string) => void`를 더한다(테스트가 로그를 모은다). `POST /plans` 순서: 인증 → `parsePlanReq`(실패 400) → `addUsage("plan-key", installId, day, 1)` 합계가 `plansPerKey`를 넘으면 429 → `usage("tokens", "all", day)`가 `tokensPerDay` 이상이면 429 → `llm.complete(prompt.text, planInput(...), PLAN_SCHEMA)`(실패 502) → `addUsage("tokens", ...)` → `parsePlan`(실패 502) → `randomUUID()`로 id → `savePlan`(`consent === true`일 때만 `goal` · `brief` · `steps`를 채우고 아니면 셋 다 null) → 200 `Plan`. 토큰 상한은 호출 전에 보고 호출 뒤에 더하므로 동시 요청 수만큼 넘을 수 있다(MVP에서 받아들인다). `POST /feedback`: 인증 → 본문 검사(`id` uuid, items 1~20개, `profileId` · `with`는 지금 라이브러리에 있는 id, version은 1 이상이고 그 항목의 지금 버전 이하, `conflict`일 때만 `with` 필수) → `planOwner !== installId`면 404 → `saveFeedback` → 204.
- [ ] **Step 4: `prompts/plan.v1.md` 작성** — 지켜야 할 것: 한국어로 쓴다. `brief`는 칸마다 한 문장. `steps`는 2~5개이고, `who`는 받은 에이전트 provider 이름이나, 에이전트가 없으면 "구현 담당" · "계획 담당". `picks`는 받은 라이브러리 id에서만 0~3개. `light`면 단계를 줄이고 `thorough`면 계획 · 검토 단계를 넣는다. 코드 · 경로를 묻지 않는다.
- [ ] **Step 5: 확인** — `pnpm --filter @cubespace/server check` → 통과
- [ ] **Step 6: 커밋** — `git commit -m "feat: 서버 계획 만들기와 피드백 기록 추가"`

---

### Task 4: 서버 실행 — Postgres · Claude · Node 어댑터 (모델: sonnet)

**Files:**

- Create: `apps/server/sql/001_init.sql`, `apps/server/src/pgRepo.ts`, `apps/server/src/claude.ts`, `apps/server/src/node.ts`, `apps/server/src/env.ts`, `apps/server/src/main.ts`, `apps/server/.env.example`
- Modify: `apps/server/package.json`(scripts `build` · `start`, 의존성), `apps/server/test/repo.test.ts`, `CONTRIBUTING.md`(비밀 값 문단에 "서버 키는 `apps/server/.env`" 한 구절)
- Test: `apps/server/test/node.test.ts`, `apps/server/test/env.test.ts`

**Interfaces:**

- Consumes: Task 2 · 3의 `Repo` · `createApp` · `Llm` · `loadLibrary` · `loadPlanPrompt`
- Produces:

```ts
export function pgRepo(connectionString: string): Repo & { end(): Promise<void> };
export function claudeLlm(o: { apiKey: string; model: string }): Llm;
export function serve(
  handler: (req: Request, ip: string) => Promise<Response>,
  port: number,
): Promise<import("node:http").Server>;
export type ServerEnv = { port: number; databaseUrl: string; anthropicKey: string; model: string; limits: Limits };
export function readEnv(env: NodeJS.ProcessEnv): ServerEnv;
```

- [ ] **Step 1: 의존성** — Sungwo가 `! pnpm --filter @cubespace/server add -E pg @anthropic-ai/sdk` 실행. 그 뒤 `tsc`가 `pg`의 타입 선언을 못 찾으면 `! pnpm --filter @cubespace/server add -D -E @types/pg`.
- [ ] **Step 2: 실패하는 테스트 작성**

```ts
// env.test.ts
it("빠진 변수 이름을 알리고 값은 오류 메시지에 넣지 않는다"); // ANTHROPIC_API_KEY="sk-secret"만 있고 나머지 없음 → 메시지에 "DATABASE_URL", "sk-secret"는 없음
it("PORT 기본 8787, CLAUDE_MODEL 기본 'claude-opus-5-5', LIMIT_* 셋은 양의 정수 필수");
// node.test.ts — serve(createApp(memoryRepo · 가짜 llm), 0)
it("Node 서버로 설치 키를 받고 라이브러리를 받는다");
it("본문이 64KB를 넘으면 처리 함수를 부르지 않고 413");
// repo.test.ts
describe.skipIf(!process.env["TEST_DATABASE_URL"])("pgRepo", () => repoContract(...)); // 시작 전에 sql/001_init.sql 적용
```

- [ ] **Step 3: 실패 확인** — `pnpm --filter @cubespace/server test` → FAIL
- [ ] **Step 4: 구현**
  - `001_init.sql`: `installs(id uuid pk, key_hash text unique, created_at)`, `plans(id uuid pk, install_id fk, prompt_version, effort, picks jsonb, goal text null, brief jsonb null, steps jsonb null, created_at)`, `feedback(id bigserial pk, submission_id uuid, plan_id fk, install_id fk, profile_id, profile_version int, kind, with_id null, created_at, unique(submission_id, profile_id))`, `usage(day date, kind, subject, n bigint, pk(day, kind, subject))`. 모두 `create table if not exists`.
  - `pgRepo`: `import pg from "pg"; new pg.Pool({ connectionString })`. `addUsage`는 `on conflict (day, kind, subject) do update set n = usage.n + excluded.n returning n`. `saveFeedback`은 `on conflict (submission_id, profile_id) do nothing`.
  - `claudeLlm`: `client.messages.parse({ model, max_tokens: 2000, system, messages: [{ role: "user", content: user }], output_config: { format: jsonSchemaOutputFormat(schema) } })`(`@anthropic-ai/sdk/helpers/json-schema`). `output = parsed_output`, `tokens = usage.input_tokens + usage.output_tokens`.
  - `serve`: `node:http`로 받아 `Request`를 만들고(GET · HEAD 외에는 본문 포함), ip는 `req.socket.remoteAddress ?? ""`. 처리 중 예외는 500 `server`로 바꾸고 로그에는 오류 종류만 남긴다(Global Constraints).
  - `main.ts`: `readEnv(process.env)` → `pgRepo` · `loadLibrary(<패키지 루트>/library)` · `loadPlanPrompt(<패키지 루트>/prompts)` · `claudeLlm` → `serve` → `[server] 준비됨 :<port>` 로그.
  - scripts: `"build": "esbuild src/main.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist/server.cjs --external:pg-native"`, `"start": "node --env-file=.env dist/server.cjs"`.
  - `.env.example`: 이름만(`PORT=` `DATABASE_URL=` `ANTHROPIC_API_KEY=` `CLAUDE_MODEL=` `LIMIT_INSTALLS_PER_IP=` `LIMIT_PLANS_PER_KEY=` `LIMIT_TOKENS_PER_DAY=`). LIMIT 숫자는 Sungwo가 정한다는 주석 한 줄.
- [ ] **Step 5: 확인** — `pnpm --filter @cubespace/server check` → 통과(pg 테스트는 건너뜀 표시), `pnpm --filter @cubespace/server build` → `apps/server/dist/server.cjs` 생성, 루트 `pnpm check` → 통과
- [ ] **Step 6: 커밋** — `git commit -m "feat: 서버 Postgres · Claude · 실행 진입점 추가"`

---

### Task 5: core 클라우드 연결과 로컬 저장 (모델: opus — 키 · 재시도 상태)

**Files:**

- Create: `apps/core/src/localFiles.ts`
- Modify: `apps/core/src/cloudLink.ts`
- Test: `apps/core/test/localFiles.test.ts`, `apps/core/test/cloudLink.test.ts`

**Interfaces:**

- Consumes: Task 1의 `CloudSide` · `offlineCloud` · protocol 타입
- Produces:

```ts
// localFiles.ts
export type InstallFile = { url: string | null; key: string | null; share: boolean }; // key는 그 url의 서버에서 받은 것
export type LocalFiles = {
  readInstall(): InstallFile;
  writeInstall(v: InstallFile): void;
  readLibrary(): Library | null;
  writeLibrary(v: Library): void;
  readOutbox(): FeedbackReq[];
  writeOutbox(v: FeedbackReq[]): void;
};
export function createLocalFiles(dir: string): LocalFiles; // install.json · library.json · outbox.json, 파일 권한 0o600
// cloudLink.ts
export type CloudLink = CloudSide & { start(): Promise<void>; stop(): void };
export function createCloudLink(
  store: Store,
  o: {
    url: string;
    files: LocalFiles;
    fetch?: typeof fetch;
    log?: (m: string) => void;
    syncMs?: number; // 기본 3_600_000
    planTimeoutMs?: number; // 기본 120_000
  },
): CloudLink;
export function mergeLibrary(profiles: Profile[], items: LibraryItem[]): Profile[];
export function cloudUrlOk(url: string): boolean; // https, 또는 http://localhost · 127.0.0.1 · [::1](개발용)
```

- [ ] **Step 1: 실패하는 테스트 작성**(가짜 fetch는 `"METHOD /path"`별 응답을 정하고 받은 요청을 기록한다. 폴더는 `mkdtempSync`)

```ts
// localFiles.test.ts
it("없거나 깨진 파일은 기본값({ url: null, key: null, share: false } · null · [])");
it("쓴 값을 다시 읽는다");
// cloudLink.test.ts
it("처음 시작하면 키를 받아 저장하고 라이브러리를 profiles에 합친다"); // 로컬 p1(project) 남음, k1 version 1 있음, install.json key 저장
it("서버가 안 되면 저장해 둔 라이브러리로 돈다"); // fetch가 던져도 start()는 던지지 않음
it("계획: making → ready, 보내는 본문 키는 goal · effort · agents · consent뿐"); // agents = [{ provider, role }]
it(
  "계획: 429면 '요청이 많아요. 잠시 뒤 다시 해 주세요', 연결 실패면 '클라우드에 연결할 수 없어요', 그 밖은 '계획을 만들지 못했어요'",
);
it("만드는 중에 다시 요청하면 보내지 않는다");
it("저장된 키가 401이면 새 키를 받아 한 번 다시 한다");
it("저장된 url과 지금 url이 다르면 키를 버리고 동의는 꺼짐으로 시작한다"); // 다른 서버로 키가 가지 않게
it("cloudUrlOk: https와 루프백 http만 true"); // http://example.com → false
it("모든 요청은 리디렉션을 따라가지 않는다"); // 가짜 fetch가 받은 init.redirect === "error"
it(
  "피드백: 제출 id를 붙여 outbox에 쌓고, 연결 실패 · 429 · 5xx면 남겼다가 다음 sync에서 같은 id로 보내고, 400 · 404면 버린다",
);
it("saveShare: install.json에 바로 쓰고, 다음 start에서 settings.share로 돌아온다, 쓰기 실패면 던진다");
it("mergeLibrary: 로컬 항목은 남기고 라이브러리 항목만 바꾼다, 빠진 항목이 배정된 cube.ai는 그대로");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/cloudLink.test.ts test/localFiles.test.ts` → FAIL
- [ ] **Step 3: 구현** — `start()`: install 읽기(저장된 url이 지금 url과 다르면 `{ url, key: null, share: false }`로 바꿔 저장) → `settings.share` 반영 → 저장 라이브러리 합치기 → `sync()`(키 확보 → `GET /library` → 버전이 다르면 저장 · 합치기 → outbox 보내기, 오류는 로그만) → `setInterval(sync, syncMs)`. `saveShare(on)`은 `writeInstall`을 바로 부르고 실패를 그대로 던진다. `requestPlan`은 `plan.status`가 `making`이면 무시, 아니면 `{ status: "making", goal, effort }`. 모든 요청에 `Authorization: Bearer <키>`와 `redirect: "error"`. 계획 요청에는 `AbortSignal.timeout(planTimeoutMs)`. 파일 쓰기는 임시 파일(권한 0o600)에 쓴 뒤 rename. 로그에 키와 응답 본문을 찍지 않는다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: core 클라우드 연결과 로컬 저장 추가"`

---

### Task 6: core 시작 때 클라우드 켜기 · client가 저장 폴더 넘기기 (모델: sonnet)

**Files:**

- Modify: `apps/core/src/index.ts`, `apps/client/src/main/coreClient.ts`, `apps/client/src/main/index.ts`, `README.md`(알아 둘 것에 한 줄)
- Test: `apps/client/test/coreArgs.test.ts`

**Interfaces:**

- Consumes: Task 5의 `createCloudLink` · `createLocalFiles`, Task 1의 `offlineCloud`
- Produces: `export function coreArgs(appPath: string, source: Source, dataDir: string): string[]`, `createCoreClient(appPath: string, dataDir: string, getSource: () => Source, log?)`

- [ ] **Step 1: 실패하는 테스트 작성** — `// @vitest-environment node`, `it("core 인자에 --data <userData>가 들어간다")`: `coreArgs("/r/apps/client", "sw", "/u")`가 `["--data", "/u"]`를 연속으로 포함하고 `"--pad"`도 포함한다.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/coreArgs.test.ts` → FAIL
- [ ] **Step 3: 구현** — core: `--data` 인자와 `CUBESPACE_CLOUD_URL`이 둘 다 있으면 `createCloudLink(...)`를 하위 프로그램을 띄운 뒤 `start()`, 종료 때 `stop()`. 주소만 있고 `--data`가 없거나 `cloudUrlOk(주소)`가 false면 로그를 남기고 `offlineCloud`. client: main이 `app.getPath("userData")`를 넘긴다. README 한 줄: "클라우드 기능(계획 · 라이브러리)은 `CUBESPACE_CLOUD_URL`을 주고 띄울 때만 켜진다. 서버는 `apps/server`."
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: core 시작 때 클라우드 연결 켜기 추가"`

---

### Task 7: AI 화면에서 계획 만들기 (모델: sonnet)

**Files:**

- Create: `apps/client/src/renderer/model/plan.ts`
- Modify: `apps/client/src/renderer/screens/AiScreen.tsx`, `apps/client/src/renderer/screens/ai/useAiRun.ts`
- Test: `apps/client/test/plan.test.ts`, `apps/client/test/aiScreen.test.tsx`(`windowsScreen.test.tsx`처럼 화면을 띄운다)

**Interfaces:**

- Consumes: Task 1의 `PlanState` · `Plan` · `fakeApi`
- Produces:

```ts
// model/plan.ts
export function planFor(s: Snapshot, goal: string, effort: Effort): PlanState | null; // s.plan의 goal === goal.trim()이고 effort가 같을 때만
export function planText(p: PlanState | null): { kind: "busy" | "error"; text: string } | null; // making → "계획을 만드는 중이에요", failed → reason
export function pickedProfiles(s: Snapshot, plan: Plan): Profile[]; // picks 순서, profiles에 없는 id는 건너뜀
export function usedLibrary(s: Snapshot): { profileId: string; version: number }[]; // 연결된 큐브에 배정된(c.ai) 라이브러리 항목, 모드 · 패드 위 여부와 상관없이, 중복 없이
// useAiRun.ts
AiRun에 planId: string | null · used: { profileId: string; version: number }[] 추가
start(steps, names, planId, used)
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// plan.test.ts — 네 함수의 경계(다른 goal · 다른 effort면 null, 없는 pick 건너뜀, version 없는 항목 제외,
//   창 모드 큐브에 배정된 스킬도 usedLibrary에 들어감)
// aiScreen.test.tsx
it("계획 만들기를 누르면 다듬은 맡길 일로 요청한다"); // 버튼 "계획 만들기" → snapshot.plan { status: "making", goal, effort }
it("만드는 중에는 맡길 일을 바꿔도 계획 만들기 버튼이 잠긴다"); // core가 두 번째 요청을 무시하므로
it("꼼꼼함을 바꾸면 이전 계획은 쓰지 않는다");
it("계획이 오면 작업 구체화 칸이 채워지고 추천 구성이 보인다"); // push ready → 고급 설정 → 범위 칸 값 === plan.brief.scope, 버튼 "추천 summarize"
it("맡길 일을 바꾸면 이전 계획은 쓰지 않는다"); // goal 수정 → 범위 칸 비어 있음, 추천 버튼 없음
it("시작하면 계획 단계를 쓴다"); // 진행 카드에 plan.steps[0][0]
it("실패하면 이유를 보여 준다"); // role status에 reason
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/plan.test.ts test/aiScreen.test.tsx` → FAIL
- [ ] **Step 3: 구현** — 버튼 "계획 만들기"(조건: 맡길 일 있음, 실행 중 아님, `s.plan?.status !== "making"`) → `void api.requestPlan(goal.trim(), effort)`. 결과 선택은 `planFor(s, goal, effort)`. 작업 구체화: 사용자가 이 goal로 이미 쓴 내용이 있으면 그대로, 없고 계획이 준비됐으면 `{ source: goal.trim(), ...plan.brief, confirmed: false }`. 추천 구성은 `pickedProfiles`를 버튼으로 보여 주고 누르면 기존 `setTarget`(배정 대화상자). 시작은 계획이 준비됐으면 `plan.steps`와 `plan.id`, 아니면 `pipeline(l)`과 `null`, `used = usedLibrary(s)`(시작 순간의 배정). 지금 규칙상 스킬을 배정해도 큐브가 AI 모드로 바뀌지 않아 `candProfiles`에 안 잡히므로, `used`는 `l`이 아니라 큐브 배정에서 뽑는다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: AI 화면에 계획 만들기 추가"`

---

### Task 8: 작업 후 스킬 평가 보내기 (모델: sonnet)

**Files:**

- Create: `apps/client/src/renderer/screens/ai/FeedbackForm.tsx`
- Modify: `apps/client/src/renderer/screens/ai/RunCard.tsx`, `apps/client/src/renderer/screens/AiScreen.tsx`
- Test: `apps/client/test/feedbackForm.test.tsx`

**Interfaces:**

- Consumes: Task 7의 `AiRun.planId` · `AiRun.used`, Task 1의 `FeedbackItem` · `fakeApi().feedback`
- Produces: `FeedbackForm({ items, profiles, onSend }: { items: { profileId: string; version: number }[]; profiles: Profile[]; onSend: (items: FeedbackItem[]) => void })`. `RunCard` props에 `profiles: Profile[]` · `onFeedback: (items: FeedbackItem[]) => void`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
it("작업이 끝나면 쓴 라이브러리 항목마다 평가를 고른다"); // 선택 상자 "summarize 평가": 만족 · 불만족 · 버그 · 충돌
it("충돌은 상대를 골라야 보낼 수 있다"); // "평가 보내기" 잠김 → "summarize 충돌 상대" 고르면 풀림
it("보내면 계획 id · 항목 버전과 함께 간다"); // fakeApi.feedback[0] = { planId, items: [{ profileId: "k1", version: 1, kind: "bug" }] }
it("고른 항목만 보내고, 계획 없이 시작한 작업에는 평가 칸이 없다");
```

- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/feedbackForm.test.tsx` → FAIL
- [ ] **Step 3: 구현** — `RunCard`는 `done && run.planId && run.used.length > 0`일 때만 `FeedbackForm`을 그린다. 자유 입력 칸은 두지 않는다. 보내면 `void api.sendFeedback(run.planId, items)`, 토스트 "평가를 보냈어요", 폼은 잠긴다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: 작업 후 스킬 평가 보내기 추가"`

---

### Task 9: 설정에 계획 개선 동의 스위치 (모델: haiku)

**Files:**

- Create: `apps/client/src/renderer/screens/settings/ShareCard.tsx`
- Modify: `apps/client/src/renderer/screens/SettingsScreen.tsx`
- Test: `apps/client/test/shareCard.test.tsx`

**Interfaces:**

- Consumes: Task 1의 `setShare` · `settings.share`
- Produces: `ShareCard({ s, api, toast }: { s: Snapshot; api: CubeSpaceApi; toast: (t: string) => void })`(`DeviceCard`와 같은 모양)

- [ ] **Step 1: 실패하는 테스트 작성** — `it("기본은 꺼짐, 켜면 setShare(true)")`: `Switch`가 그리는 역할(`Switch.tsx` 확인)과 이름 "계획 개선에 내 요청과 계획 보내기"로 찾고, 누른 뒤 snapshot `settings.share === true`. `it("저장에 실패하면 '동의를 저장하지 못했어요'를 알린다")`: `setShare`가 거절하는 대역.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/shareCard.test.tsx` → FAIL
- [ ] **Step 3: 구현** — Card 제목 "계획 개선", `Switch` label "계획 개선에 내 요청과 계획 보내기", hint "켜면 맡길 일 문장과 만든 계획이 CUBE SPACE 서버에 저장돼요. 꺼도 계획을 만들 때 맡길 일 문장은 AI 회사(Anthropic)로 전달되고, 서버에는 남지 않아요." → `api.setShare(v)`가 거절되면 `toast("동의를 저장하지 못했어요")`. `SettingsScreen`의 `DeviceCard` 아래에 둔다.
- [ ] **Step 4: 확인** — 위 명령 → PASS, 루트 `pnpm check` → 통과
- [ ] **Step 5: 커밋** — `git commit -m "feat: 설정에 계획 개선 동의 스위치 추가"`

---

### Task 10: 실제 서버로 끝까지 확인 (Sungwo와 함께, 코드 변경 없음)

필요: Sungwo가 채운 `apps/server/.env`(LLM 키 · `DATABASE_URL` · LIMIT 셋), 접속할 Postgres.

- [ ] **Step 1:** `psql "$DATABASE_URL" -f apps/server/sql/001_init.sql` → 오류 없음
- [ ] **Step 2:** `TEST_DATABASE_URL=$DATABASE_URL pnpm --filter @cubespace/server test` → pgRepo 계약 테스트까지 PASS
- [ ] **Step 3:** `pnpm --filter @cubespace/server build && pnpm --filter @cubespace/server start` → `[server] 준비됨 :8787`
- [ ] **Step 4:** 트레이 "종료"로 core까지 끈 뒤 `CUBESPACE_CLOUD_URL=http://localhost:8787 pnpm dev` → AI 화면 구성 목록에 라이브러리 5개
- [ ] **Step 5:** 맡길 일 입력 → 계획 만들기 → 작업 구체화 · 추천 · 단계가 채워짐(걸린 시간 기록) → 추천 항목 하나를 큐브에 배정 → 시작 → 끝난 뒤 평가 칸이 보이는지 확인 → 평가 보내기
- [ ] **Step 6:** 동의 꺼짐 → 켬 → 다시 끔으로 계획을 하나씩 만들고 `psql "$DATABASE_URL" -c "select id, goal is null, brief is null, steps is null, prompt_version from plans order by created_at desc limit 3"` → 세 필드가 꺼짐일 때 모두 t, 켬일 때 모두 f. `select submission_id, profile_id, profile_version, kind from feedback` → 보낸 평가가 한 번씩 있음. 서버 로그에 맡길 일 문장이 없음
- [ ] **Step 7:** 서버를 끄고 앱을 다시 켬 → 라이브러리는 그대로 보이고, 계획 요청은 "클라우드에 연결할 수 없어요", 창 배치는 정상
- [ ] **Step 8:** 위 결과(스크린샷 · 쿼리 출력)를 PR 설명에 붙인다. Windows `pnpm check:win`은 이 작업과 무관(C# 변경 없음)
