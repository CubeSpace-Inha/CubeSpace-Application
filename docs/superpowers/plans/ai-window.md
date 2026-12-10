# AI 작업 창 개편 · 묶음 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AI 창을 이어지는 대화 · 대화 목록(검색 · 삭제) · 다음 할 일 추천 · 대기열 · `/btw` · 새 승인 카드 · 파일 칩과 마크다운 미리보기를 갖춘 작업 창으로 바꾼다.

**Architecture:** 대화 = 같은 `conversation` 번호를 가진 작업 기록 묶음(방식 A1). 기록 저장소(`createRunArchive`, protocol)가 대화 단위 목록 · 읽기 · 검색 · 삭제 · 앞 내용 요약을 맡고 core와 화면 가짜 API가 같이 쓴다. core는 큐브마다 보는 대화 · 대기열을 스냅샷에 두고, 작업이 `done`이 되면 대기열을 시작하거나 읽기 전용 Codex 호출로 추천을 받는다(방식 B1). 화면은 스냅샷과 대화 API만 본다.

**Tech Stack:** TypeScript, React 19, Electron(main · preload), Vitest 5 + jsdom, Codex app-server JSON-RPC. 새 의존성 없음(마크다운은 직접 구현).

**Spec:** `docs/superpowers/specs/ai-window.md` (승인됨). 시안: [AI 작업 창 현재 시안](https://claude.ai/artifact/Pu1iBTDA4z4ynVYLXriHxV) 캔버스, 묶음 1 보드 `B1Done` · `B1Run` · `B1Old` · `B1Tall` · `B1TallList` · `B1Ask` · `B1Md` · `B1Stage` · `B1Queue`. 보드 HTML은 claude-artifacts `read_file`(slug `b96c2a03-706e-456c-9356-9c392c85ea4a`, 경로 `project/<보드>.dc.html`)로 읽는다. 실행을 맡은 쪽이 읽어 구현 · 검토 에이전트에게 파일로 넘긴다. 최종 시각 값은 스펙 "화면 (시안 값)" 절이 정본이다.

## Global Constraints

- 화면 API를 바꾸면 `packages/protocol/src/api.ts` · `apps/core/src/api.ts` · `apps/client/src/renderer/dev/fakeApi.ts` · `apps/client/src/preload/index.ts`의 `METHODS` 네 곳을 같은 커밋에서 고친다.
- 상태는 core만 쓴다. 화면은 `useSnapshot`과 API 응답만 본다.
- 기록 파일: `ai-history/<id>.json`, 권한 0600, 임시 파일 → rename. 옛 기록(새 필드 없음)도 읽힌다. 새 필드 모양이 틀리면 그 필드만 버린다.
- 추천 · `/btw`는 읽기 전용 Codex 호출(`sandbox: "read-only"`, `ephemeral: true`, `approvalPolicy: "never"`).
- 앞 내용: 최근 작업 3개 = 요청 + 마지막 단계 결과(각 4,000자), 그보다 오래된 것 = 요청 첫 줄, 합계 12,000자 넘으면 오래된 것부터 뺀다. 첫 단계 입력에만 "앞서 이 대화에서 한 일"로 붙인다.
- 추천: 2~3개, 각 60자 이내, `done`에서만, 대기열이 있으면 만들지 않음, 20초 제한, 모델 = 그 작업 `runSettings.model`, effort `low`. 실패 · 형식 오류 · 계정 꺼짐이면 숨김.
- 대기열: 최대 5개, `done`에서만 자동 시작, `halt` · `fail` · 시작 거절이면 남기고 "지금 보내기". 디스크에 저장하지 않는다.
- 목록: 대화 단위 20개씩, 모든 큐브, 검색은 요청 · 단계 결과(작업당 최대 8,000자) 대소문자 무시 부분 일치.
- 링크는 `http:` · `https:`만 외부 브라우저로. 파일 열기 · 미리보기는 작업 폴더 안(실경로 기준)만. 미리보기는 `.md` · `.markdown`, 1MB 이하, HTML · 이미지 그리지 않음.
- 배치는 창 너비로만: 640px 이상 = 232px 서랍(접으면 44px 막대), 640px 미만 = 머리 목록 단추 + `min(320px, 85%)` 겹침 서랍.
- 큐브 손짓은 바꾸지 않는다. 철칙 예외: 기록 관리 · 미리보기는 창 UI.
- 주석은 한국어 한두 줄. 결과를 버리는 Promise에는 `void`. 컴포넌트 파일 하나에 컴포넌트 하나, 파일 이름 = export 이름. 아이콘만 있는 단추에는 `aria-label`.
- 커밋 메시지는 CONTRIBUTING.md 규칙(접두사 · 50자 · 명사형 · 꼬리 줄 없음). 커밋 전 diff에 키 · 토큰이 없는지 본다.
- 끝내기 전 루트 `pnpm check` 통과.

## Review Focus

1. 옛 기록 파일(대화 번호 · `flow` 없음)과 새 필드 하나가 깨진 파일 → 둘 다 목록에 나온다(Task 1 테스트).
2. 삭제 직전에 그 대화가 다른 큐브에서 시작됨 → core가 삭제를 거절하고 파일이 남는다(Task 1 · 2 테스트).
3. 추천이 늦게 와서 그 사이 다음 작업이 시작됨 → 늦은 추천을 새 작업에 붙이지 않는다(Task 4 테스트).
4. 파일 칩 경로가 `../` · 절대 경로 · 작업 폴더 밖을 가리키는 링크이거나, renderer가 다른 폴더를 주장 → core가 기록의 폴더로만 검사해 열지 않고 이유를 돌려준다(Task 5 테스트).
5. 대기열이 있는 채로 승인에 "아니오" → 대기열을 보내지 않고 남긴다(Task 4 테스트).

---

## 파일 구조

| 파일                                                                     | 맡는 일                                                                                                                    |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `packages/protocol/src/aiHistory.ts` (수정)                              | 기록 · 대화 타입, 대화 단위 목록 · 검색 · 읽기 · 삭제 · 앞 내용 요약                                                       |
| `packages/protocol/src/snapshot.ts` (수정)                               | `AiRun` · `Cube` · `AiFlow` 새 필드                                                                                        |
| `packages/protocol/src/ai.ts` (수정)                                     | `startAi`의 대화 연결, 대기열 규칙                                                                                         |
| `packages/protocol/src/api.ts` (수정)                                    | 새 API 메서드 타입                                                                                                         |
| `apps/core/src/aiArchive.ts` (수정)                                      | 디스크 삭제, 새 필드 검증                                                                                                  |
| `apps/core/src/aiFlow.ts` (수정)                                         | `fileChange`의 모든 경로                                                                                                   |
| `apps/core/src/aiExec.ts` (수정)                                         | 첫 단계에 앞 내용 붙이기, 고친 파일 모으기                                                                                 |
| `apps/core/src/aiFollow.ts` (새)                                         | `done` 뒤 대기열 시작 · 추천 요청, 재시작 뒤 보는 대화                                                                     |
| `apps/core/src/suggestCodex.ts` (새)                                     | 추천용 읽기 전용 Codex 호출 · 응답 검사                                                                                    |
| `apps/core/src/api.ts` · `index.ts` (수정)                               | 새 메서드, 연결                                                                                                            |
| `apps/client/src/shell.ts` · `main/shell.ts` · `preload/index.ts` (수정) | 링크 · 작업 파일 열기 · 미리보기 읽기                                                                                      |
| `apps/client/src/renderer/model/markdown.ts` (새)                        | 마크다운 → 블록 · 인라인                                                                                                   |
| `apps/client/src/renderer/model/conversation.ts` (새)                    | 대화 기록 + 지금 작업 → 화면 차례                                                                                          |
| `apps/client/src/renderer/screens/ai/*` (새 · 수정)                      | `Markdown` · `AiTurn` · `AiConvList` · `AiQueue` · `AiSuggest` · `AiSlashMenu` · `AiAsk` · `AiFileChips` · `AiFilePreview` |
| `apps/client/src/renderer/screens/AiScreen.tsx` · `.css` (수정)          | 조립, 배치, 시각 값                                                                                                        |

---

### Task 1: 기록 저장소를 대화 단위로 (모델: opus — 기록 삭제)

**Files:**

- Modify: `packages/protocol/src/aiHistory.ts`, `packages/protocol/src/snapshot.ts`, `apps/core/src/aiArchive.ts`
- Test: `apps/core/test/aiArchive.test.ts`

**Interfaces:**

- Produces (`aiHistory.ts`):
  - `AiHistoryRecord`에 `conversation: string`(옛 기록은 읽을 때 `id`로 채움) · `workDir?: string` · `range?: string`(시킬 때의 범위 이름) · `flow?: AiFlow[]` · `files?: AiFileChange[]` · `suggestions?: string[]`. `type AiFileChange = { path: string; kind: "add" | "update" | "delete" | null }`.
  - `type AiConversationItem = { id: string; title: string; cube: string; mac4: string; updated: number; phase: AiHistoryItem["phase"]; runs: number }` (`title` = 첫 작업 요청 첫 줄, `updated` = 마지막 작업 `started`, `phase` · `cube` = 마지막 작업 것).
  - `type AiConversationPage = { items: AiConversationItem[]; more: boolean }`, `type AiConversation = { id: string; runs: AiHistoryRecord[] }`(시작 순).
  - 저장소 메서드: `conversations(query?: string, page?: number): AiConversationPage` · `conversation(id: string): AiConversation` · `removeConversation(id: string): void` · `contextFor(conversation: string): string` · `latest(mac4: string): string | null` · `suggest(runId: string, list: string[]): void`.
  - 디스크 대역 모양: `{ read(id): AiHistoryRecord; write(record): void; remove(id: string): void }`.
  - `snapshot.ts`: `AiRun`에 `conversation?: string` · `context?: string` · `suggestions?: string[] | "wait"` · `files?: AiFileChange[]`. `AiFlow`의 `act`에 `changes?: AiFileChange[]`.
- `capture`는 `ai.conversation ?? id` · `ai.workDir` · `ai.files`를 담고, `flow`는 **바꿔 쓰지 않고 쌓는다**: `prev`가 아닌 줄을 id로 합쳐(같은 id는 갱신, 새 id는 뒤에) 기록에 남기므로 실행기가 단계 전환 때 접거나 200줄 상한으로 버린 줄도 기록에는 남는다. 기록의 `flow` 상한은 1,000줄(넘으면 오래된 줄부터).

- [ ] **Step 1: 실패하는 테스트 작성** (`aiArchive.test.ts`에 `describe("대화")`)
  - `"같은 대화 번호의 작업은 한 대화로 묶이고 최근 대화가 위에 온다"`: 대화 c1에 작업 2개, c2에 1개 → `conversations().items.map(i => i.id)`가 `["c2", "c1"]`(c2가 나중), c1의 `runs === 2`, `title`은 첫 요청 첫 줄.
  - `"옛 기록은 작업 하나짜리 대화로 읽힌다"`: `conversation`이 없는 기록 restore → `conversation(r.id).runs.length === 1`.
  - `"새 필드가 틀린 기록은 그 필드만 버린다"`: `flow: "x"` · `suggestions: [1]`인 파일 → 목록에 나오고 `flow`/`suggestions`는 `undefined`.
  - `"검색은 요청과 단계 결과에서 대소문자 없이 찾는다"`: 결과에 `"Login"`이 있는 대화만 `conversations("login")`에 나온다. 결과 없으면 `items: []`.
  - `"20개 넘는 대화는 쪽으로 나뉜다"`: 대화 21개 → 0쪽 20개 `more: true`, 1쪽 1개.
  - `"두 단계 작업의 앞 단계 과정도 기록에 남는다"`: 1단계 줄 3개 → 단계 전환으로 화면 `flow`가 `prev`로 접혀도 기록 `flow`에 3개가 있다.
  - `"지우다 실패하면 남은 기록은 목록에 남고 다시 지울 수 있다"`: 디스크 `remove`가 두 번째에서 던지면 `removeConversation`이 `"일부 기록을 지우지 못했어요. 다시 지워 주세요"`로 던지고, 지운 첫 작업만 목록에서 빠지며, 다시 부르면 나머지가 지워진다.
  - `"대화를 지우면 그 작업 파일이 모두 지워진다"`: 디스크 대역의 `remove`가 작업 id마다 불리고 `conversation(id)`가 `"작업 기록을 찾을 수 없어요."`로 던진다. 진행 중(`run` · `ask`) 작업이 든 대화는 `"진행 중인 작업이 있는 대화는 지울 수 없어요"`로 던지고 `remove`가 불리지 않는다.
  - `"앞 내용은 최근 3개 결과와 오래된 요청 첫 줄을 12,000자 안에 담는다"`: 작업 5개 → 앞 2개는 요청 첫 줄만, 뒤 3개는 요청 + 마지막 단계 결과(4,000자에서 자름), 전체 길이 ≤ 12,000, 넘치면 가장 오래된 줄부터 빠진다.
  - `"latest는 그 큐브의 가장 최근 대화"`: mac4별로 맞는 대화 번호, 없으면 `null`.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/aiArchive.test.ts` → 새 테스트 FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces 그대로. 검색용으로 작업마다 요청 + 단계 결과(최대 8,000자) 글을 메모리 맵에 둔다. `aiArchive.ts`의 `valid`는 기존 필수 필드만 엄격히 보고, 새 필드는 모양이 틀리면 지운 뒤 통과시킨다. 디스크 `remove`는 `ai-history/<id>.json`만 지운다(id는 기존 정규식 `^[a-f0-9-]{36}$`로 검사). 삭제는 작업 하나씩 하고, 성공한 것만 메모리 목록에서 뺀다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `pnpm --filter @cubespace/core check` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 기록을 대화 단위로 묶기`

### Task 2: 대화 API · 대화 이어 시작 (모델: sonnet)

**Files:**

- Modify: `packages/protocol/src/ai.ts`, `packages/protocol/src/api.ts`, `apps/core/src/api.ts`, `apps/client/src/renderer/dev/fakeApi.ts`, `apps/client/src/preload/index.ts`
- Test: `apps/core/test/ai.test.ts`, `apps/client/test/fakeAiApi.test.ts`

**Interfaces:**

- Consumes: Task 1 저장소 메서드.
- Produces:
  - `Cube.conversation?: string | null`(보는 대화. 저장하지 않음; `null` = 새 대화).
  - `startAi(s, c, task, options?, files?, link?: { conversation: string; context: string })`: `link`를 `AiRun.conversation` · `context`에 넣는다.
  - API: `listAiConversations(query: string, page: number): Promise<AiConversationPage>` · `getAiConversation(id: string): Promise<AiConversation>` · `deleteAiConversation(id: string): Promise<void>` · `openAiConversation(slot: Slot, id: string | null): Promise<void>`. `listAiHistory` · `getAiHistory`는 Task 7에서 화면이 안 쓰게 되면 그 태스크에서 지운다.
  - core `startAi`: 보는 대화가 있으면 그 번호 + `archive.contextFor(번호)`, 없으면 새 작업 id가 대화 번호가 되고 `c.conversation`에 넣는다. 다른 큐브가 같은 대화를 `run` · `ask` 중이면 `"이 대화는 큐브 B가 진행 중이에요"`(B = 그 큐브 이름).
  - `deleteAiConversation`: 한 `store.change` 안에서 모든 큐브를 보고 진행 중이면 거절, 아니면 `removeConversation` 후 그 대화를 보던 큐브는 `conversation = null` · `ai` 삭제, 그 대화의 대기열 줄(Task 4 `AiQueued.conversation`)도 지운다.
  - `askAi(slot, runId, text, files?)`(`/btw`): `runId`가 지금 `c.ai.id`이거나, 그 큐브가 보는 대화(`c.conversation`)에 속한 기록이면 받는다. 기록 대상이면 단계 이름 · 맥락을 기록에서 만든다(`makeAiQuestion`에 기록을 넘길 수 있게 바꾼다). 둘 다 아니면 지금처럼 `"질문할 작업이 바뀌었어요."`.
  - `openAiConversation`: 그 큐브가 `run` · `ask` 중이면 보는 대화를 바꾸지 않고 거절하지도 않는다(화면이 읽기 전용으로 연다 — Task 7). 아니면 `c.conversation = id`, `id`가 다르면 끝난 `c.ai`를 지운다.

- [ ] **Step 1: 실패하는 테스트** — core `ai.test.ts`(기존 `rig()` 사용):
  - `"끝난 대화에서 다시 시키면 같은 대화 번호와 앞 내용으로 시작한다"`: 1차 `done` 뒤 `startAi` → 새 `c.ai.conversation === 1차.conversation`, `c.ai.context`에 1차 요청 포함, 1차 기록은 남는다.
  - `"새 대화에서 시키면 작업 id가 대화 번호가 된다"`.
  - `"다른 큐브가 진행 중인 대화는 시작을 거절한다"`.
  - `"진행 중인 대화 삭제는 거절하고 끝난 대화 삭제는 보던 큐브를 새 대화로 돌린다"`.
  - `"지난 대화를 열고 /btw로 물으면 그 대화의 마지막 작업 기록에 답이 붙는다"`(재시작으로 `c.ai`가 없는 상태 포함). `"다른 대화의 작업으로는 물을 수 없다"`.
  - fake `fakeAiApi.test.ts`에 같은 이름의 앞 두 테스트(가짜도 같은 규칙).
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/ai.test.ts` · `pnpm --filter @cubespace/client exec vitest run test/fakeAiApi.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 네 곳(protocol 타입 · core · fake · preload `METHODS`) 함께.
- [ ] **Step 4: 통과 확인** — 위 두 명령 PASS, `pnpm check` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 대화 목록 · 이어 시작 API 추가`

### Task 3: 실행기 — 앞 내용 · 고친 파일 모으기 (모델: sonnet)

**Files:**

- Modify: `apps/core/src/aiFlow.ts`, `apps/core/src/aiExec.ts`
- Test: `apps/core/test/aiExec.test.ts`

**Interfaces:**

- Consumes: `AiRun.context` · `AiFlow.act.paths` · `AiRun.files`(Task 1).
- Produces: `fileChange` 줄은 `text`(첫 경로 + " 외 n개", 지금과 같음)와 `changes`(모든 경로를 작업 폴더 기준 상대 경로로, `kind`는 이벤트의 `kind.type`이 `add` · `update` · `delete`면 그 값, 아니면 `null`; 최대 50개). 실행기는 `fileChange`가 **완료될 때마다** `job.files`(작업 전체 누적, 경로 기준 겹침 없음, 마지막 `kind`가 이김, 최대 50)에 더하고 곧바로 `a.files`에 쓴다. 그래서 단계 전환 · 줄 상한 · 중간 멈춤과 상관없이 남는다.

- [ ] **Step 1: 실패하는 테스트**
  - `"첫 단계 입력 맨 앞에 앞 내용을 붙이고 다음 단계에는 붙이지 않는다"`: `context: "앞서 이 대화에서 한 일:\n…"`인 작업 → 첫 `turn/start`의 text 입력이 `context`로 시작, 둘째 단계 입력에는 없다. `context`가 없으면 지금과 같다.
  - `"파일 변경은 모든 경로와 종류를 남긴다"`: `changes` 3개(`kind.type` update · add · 없음) → 줄 `changes`의 `kind`가 `update` · `add` · `null`.
  - `"고친 파일은 단계를 넘어도 · 중간에 멈춰도 남는다"`: 1단계에서 `a.ts` · `b.ts`, 2단계에서 `b.ts`(kind add) → `a.files`는 `a.ts` · `b.ts` 2개이고 `b.ts`의 `kind`는 `add`. 1단계에서 고친 뒤 `stopAi` → `a.files`가 남는다.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/aiExec.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 입력 조립은 `aiExec.ts`의 `text` 계산 자리(`at === 0` 갈래)에서 `context + "\n\n" + job.task`.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS.
- [ ] **Step 5: 커밋** — `feat: AI 작업에 앞 대화 내용과 고친 파일 연결`

### Task 4: 대기열 · 다음 할 일 추천 · 재시작 뒤 보는 대화 (모델: sonnet)

**Files:**

- Create: `apps/core/src/aiFollow.ts`, `apps/core/src/suggestCodex.ts`
- Modify: `packages/protocol/src/ai.ts`, `packages/protocol/src/api.ts`, `apps/core/src/api.ts`, `apps/core/src/index.ts`, `apps/client/src/renderer/dev/fakeApi.ts`, `apps/client/src/preload/index.ts`
- Test: `apps/core/test/aiFollow.test.ts`(새), `apps/core/test/suggestCodex.test.ts`(새), `apps/client/test/fakeAiApi.test.ts`

**Interfaces:**

- Produces:
  - `type AiQueued = { id: string; conversation: string; text: string; files?: AiAttachment[]; note?: string }`, `Cube.queue?: AiQueued[]`(저장하지 않음). `note` = 자동 시작 거절 이유. 줄은 넣을 때의 보는 대화에 묶인다: 화면은 지금 보는 대화의 줄만 보이고, 자동 시작은 끝난 작업과 같은 대화의 줄만 쓴다(다른 대화를 열어도 줄은 원래 대화에 남는다).
  - protocol `queueAi(c, text, files?)`: 빈 글 거절, 5개 넘으면 `"기다리는 요청은 5개까지예요"`. `unqueueAi(c, id)`: 그 줄을 빼서 돌려준다.
  - API: `queueAi(slot, text, files?) : Promise<void>` · `unqueueAi(slot, id): Promise<void>` · `sendQueuedAi(slot, id): Promise<void>`(그 줄로 `startAi`를 부르고 성공하면 뺀다).
  - `createAiFollow(o: { store; archive; start(slot: Slot, item: AiQueued) => Promise<void>; suggest?: (ai: AiRun, earlier: string[]) => Promise<string[]> })`: store를 구독해(구독 콜백 안에서 바로 `change`하지 않고 `queueMicrotask`로 미룬 뒤 작업 id · 단계를 다시 확인한다. 같은 작업 id의 `done`은 한 번만 처리한다)
    - 작업이 `done`으로 바뀐 순간: 같은 대화의 대기열 첫 줄로 `await start(...)`. 성공하면 그 줄을 빼고, 거절되면 그 줄 `note`에 이유를 남긴다(자동 재시도 없음). `sendQueuedAi`와 겹치면 먼저 시작한 쪽만 성공한다(시작 규칙 "이미 일하는 중이에요"). 대기열이 없고 `suggest`가 있고 계정 `on`이면 `ai.suggestions = "wait"` 후 요청, 답이 오면 그 작업 id가 아직 그 큐브의 `c.ai.id`일 때만 `ai.suggestions = list` + `archive.suggest(id, list)`; 실패면 `suggestions` 삭제.
    - `halt` · `fail`은 아무것도 시작하지 않는다.
    - 큐브의 `conversation`이 `undefined`이면 `archive.latest(mac4) ?? null`로 채운다(재시작 · 새 큐브).
  - `suggestCodex(open, ai, earlier, timeoutMs = 20_000): Promise<string[]>`: `askCodex.ts`와 같은 읽기 전용 대화, effort `"low"`, 모델 `ai.runSettings?.model`. 입력 = 요청 · 마지막 단계 결과 · `earlier`(앞 요청 첫 줄, 최대 5개). 답은 JSON 문자열 배열이어야 하고, 각 줄을 다듬어 60자 넘는 것 · 빈 것을 빼고 2~3개만 받는다. 2개 미만이면 던진다.
  - fake: `suggest`로 고정 견본 `["테스트 더 쓰기", "바뀐 파일 검토하기"]`를 바로 돌려준다.

- [ ] **Step 1: 실패하는 테스트** (`aiFollow.test.ts`, 가짜 store · archive)
  - `"끝나면 대기열 첫 줄로 다음 작업을 시작한다"`(core `rig()`의 실제 store · api로, 첨부 있는 줄 두 개가 차례로 시작되는지까지), `"자동 시작과 지금 보내기가 겹쳐도 한 번만 시작한다"`, `"다른 대화의 대기열 줄은 시작하지 않는다"`.
  - `"멈춤 · 실패 · 승인 거절로 끝나면 대기열을 보내지 않는다"`.
  - `"시작이 거절되면 그 줄에 이유를 남기고 다시 시도하지 않는다"`.
  - `"대기열이 없으면 추천을 받아 그 작업에 붙인다"`, `"추천이 오기 전에 다음 작업이 시작되면 늦은 추천을 버린다"`, `"추천이 실패하면 추천 칸을 지운다"`.
  - `"보는 대화가 없는 큐브는 그 큐브의 최근 대화를 본다"`.
  - `suggestCodex.test.ts`: `"읽기 전용 · low로 묻고 2~3개만 받는다"`, `"형식이 틀리거나 20초가 지나면 던진다"`(가짜 타이머).
  - `fakeAiApi.test.ts`: `"대기열은 5개까지 받고 꺼내기는 그 줄을 뺀다"`.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/aiFollow.test.ts test/suggestCodex.test.ts` → FAIL.
- [ ] **Step 3: 구현** — `index.ts`에서 `createAiFollow`를 api · archive와 같은 store에 잇는다(`suggest`는 데이터 폴더가 있을 때만, `question`과 같은 조건).
- [ ] **Step 4: 통과 확인** — 위 명령 + `pnpm --filter @cubespace/client exec vitest run test/fakeAiApi.test.ts` PASS, `pnpm check` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 대기열과 다음 할 일 추천 추가`

### Task 5: 링크 · 작업 파일 열기 · 미리보기 읽기 (모델: opus — 경로 검사)

renderer가 넘긴 폴더를 믿지 않는다. 작업 폴더는 core가 작업 id로 기록에서 찾고, 경로 검사도 core가 한다.

**Files:**

- Modify: `packages/protocol/src/api.ts`, `apps/core/src/api.ts`, `apps/client/src/renderer/dev/fakeApi.ts`, `apps/client/src/preload/index.ts`, `apps/client/src/shell.ts`, `apps/client/src/main/shell.ts`, `apps/client/src/renderer/dev/fakeShell.ts`, 그리고 `ShellApi`를 직접 만드는 테스트 대역 전부(`grep -l "closeAiWindow:" apps/client/test`, 지금 7개 — 새 메서드를 채우거나 `fakeShell`을 펼쳐 쓰게)
- Create: `apps/core/src/aiFiles.ts`
- Test: `apps/core/test/aiFiles.test.ts`(새), `apps/client/test/shell.test.ts`, `apps/client/test/preloadShell.test.ts`

**Interfaces:**

- core `aiFiles.ts`: `resolveAiFile(workDir: string, path: string): string`(검사 후 실경로). 규칙: `path`는 상대 경로, `realpath(join(workDir, path))`가 `realpath(workDir)` 안, 일반 파일. 어기면 `"작업 폴더 밖의 파일은 열 수 없어요"`, 없으면 `"파일을 찾을 수 없어요"`, 일반 파일이 아니면 `"파일만 열 수 있어요"`.
- API(네 곳): `resolveAiFile(runId: string, path: string): Promise<string>`(기록의 `workDir`로; 기록에 `workDir`가 없으면 `"이 기록은 파일 위치를 몰라요"`) · `readAiFile(runId: string, path: string): Promise<string>`(`.md` · `.markdown`만, 1MB 넘으면 `"1MB가 넘는 파일은 편집기로 열어 주세요"`, 최대 1MB만 읽음) · `existingAiFiles(runId: string, paths: string[]): Promise<string[]>`(최대 50개, 검사를 통과하는 것만).
- `ShellApi`: `openLink(url: string): Promise<boolean>`(`http:` · `https:`만 `shell.openExternal`) · `openAiFile(runId: string, path: string): Promise<void>`(main이 core 연결로 `resolveAiFile`을 불러 받은 경로만 `shell.openPath`).
- [ ] **Step 1: 실패하는 테스트** — `aiFiles.test.ts`: `"작업 폴더 밖 · 상위 경로 · 절대 경로 · 밖을 가리키는 링크는 거절한다"`(임시 폴더에 symlink), `"폴더 같은 일반 파일이 아닌 대상은 거절한다"`, `"마크다운만 1MB까지 읽는다"`, `"기록에 폴더가 없으면 거절한다"`, `"다른 작업 폴더의 같은 이름 파일을 열지 않는다"`(작업 둘이 서로 다른 `workDir`). `shell.test.ts`: `"http · https만 연다"`(`javascript:` · `file:` false), `"작업 파일은 core가 준 경로로만 연다"`. `preloadShell.test.ts`: 두 메서드가 ipc로 이어진다.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/aiFiles.test.ts` · `pnpm --filter @cubespace/client exec vitest run test/shell.test.ts test/preloadShell.test.ts` → FAIL.
- [ ] **Step 3: 구현** — ipc는 기존 `registerShell` 방식(`shell:<이름>`).
- [ ] **Step 4: 통과 확인** — 위 명령 PASS, 그리고 `pnpm --filter @cubespace/client check`(대역 7개 타입 확인) PASS.
- [ ] **Step 5: 커밋** — `feat: AI 창에서 링크와 작업 파일 열기 추가`

### Task 6: 마크다운 표시기 (모델: sonnet)

**Files:**

- Create: `apps/client/src/renderer/model/markdown.ts`, `apps/client/src/renderer/screens/ai/Markdown.tsx`
- Modify: `apps/client/src/renderer/screens/ai/AiFlowList.tsx`(`Blocks`를 `Markdown`으로)
- Test: `apps/client/test/markdown.test.ts`(새), `apps/client/test/aiFlow.test.tsx`

**Interfaces:**

- Produces:
  - `type MdInline = { t: "text" | "b" | "code"; v: string } | { t: "a"; v: string; href: string }`.
  - `type MdBlock = { t: "h"; level: 1 | 2 | 3; v: MdInline[] } | { t: "p"; v: MdInline[] } | { t: "ul" | "ol"; items: MdInline[][] } | { t: "code"; v: string } | { t: "quote"; v: MdInline[] } | { t: "table"; head: MdInline[][]; rows: MdInline[][][] }`.
  - `parseMarkdown(text: string): MdBlock[]`. 그 밖의 문법(HTML 태그 · 이미지 `![]()`)은 글자 그대로(이미지는 대체 글만).
  - `<Markdown text={string} onLink={(href) => void} onPath?={(path) => void} paths?={string[]} />` — `a`는 `http(s)`만 단추처럼 눌러 `onLink`, 인라인 코드가 `paths`에 있으면 눌러 `onPath`.
- [ ] **Step 1: 실패하는 테스트** — `markdown.test.ts`: 제목 1~3 · 굵게 · 인라인 코드 · 목록(ul · ol) · 코드 블록 · 인용 · 표 · 링크(`javascript:`는 글자로) · `<script>`는 글자로 · 이미지는 대체 글. `aiFlow.test.tsx`: 기존 목록 표시가 그대로 통과.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/markdown.test.ts` → FAIL.
- [ ] **Step 3: 구현** — 줄 단위 상태 기계. `dangerouslySetInnerHTML` 금지.
- [ ] **Step 4: 통과 확인** — `markdown.test.ts` · `aiFlow.test.tsx` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 답을 마크다운으로 표시`

### Task 7: 대화 화면 — 차례 · 대화 목록 · 반응형 (모델: sonnet)

**Files:**

- Create: `model/conversation.ts`, `screens/ai/AiTurn.tsx`, `screens/ai/AiConvList.tsx`
- Modify: `screens/AiScreen.tsx`, `screens/AiScreen.css`, `model/aiWindow.ts`; Delete: `screens/ai/AiArchive.tsx` · `AiArchive.css`(+ API `listAiHistory` · `getAiHistory`를 네 곳에서 제거, 쓰는 곳이 없을 때)
- Test: `apps/client/test/aiConversation.test.tsx`(새), `test/aiScreen.test.tsx`, `test/aiArchive.test.tsx`(대화 목록 테스트로 바꿈)

**Interfaces:**

- Consumes: Task 2 API, Task 6 `Markdown`.
- Produces: `turns(conv: AiConversation | null, ai: AiRun | undefined): Turn[]` — 기록의 작업들 + 지금 작업(같은 id면 지금 것이 이긴다). `Turn = { id; task; meta: { preset; range; at: number; cube }; workDir?: string; stages: AiHistoryRecord["stages"]; flow: AiFlow[]; answer?: string; files: AiFileChange[]; questions; elapsedMs?; phase; unsaved?: true }`. `flow`가 없는 옛 기록은 `stages`의 결과 · 중간 응답을 과정 자리에 보인다.
- 화면 규칙(스펙 "대화" · "대화 목록" · "지난 대화 열기" · "진행 중 · 끝" · "화면" 절):
  - 차례마다 요청 제목(17px 600) + 메타 + 접힌 "과정 n개 · 걸린 시간" + 답(`Markdown`) + 복사 단추(`aria-label="답 복사"`, 원문을 `navigator.clipboard.writeText`). 차례 사이 30px.
  - 서랍: 너비 640px 이상 232px(접기 · 펼치기 단추 `aria-label` "대화 목록 접기" · "대화 목록 펼치기", 큐브 창마다 `localStorage` 기억), 미만이면 머리 왼쪽 "대화 목록 열기" 단추 + 겹침 서랍(바깥 · Esc · 대화 고르기로 닫힘). container query로.
  - 서랍 내용: "새 대화" 단추, 검색칸(`aria-label="대화 검색"`, 250ms 뒤 조회, 늦게 온 응답은 버림, 제목의 맞은 부분 `<mark>`), 진행 중 대화가 목록에 있으면 3초마다 다시 읽기(쪽 사이 중복 제거), 오늘 · 어제 · 이번 주 · 그 전 묶음, 항목(제목 · 큐브 · 상태 점 · 시각), 20개씩 "더 보기". 항목 메뉴 "삭제" → 같은 자리 "삭제할까요? 되돌릴 수 없어요" 삭제 · 취소. 결과 없음 "찾는 대화가 없어요".
  - 지난 대화를 연 경우 큐브 · 프리셋 · 작업 폴더가 다르면 안내 줄(스펙 문구). 이 큐브가 일하는 중에 다른 대화를 열면 읽기만 하고 입력칸 자리에 "진행 중인 대화로 돌아가기".
  - 지금의 "작업 기록" 접기 · "이전 작업 기록" 단추는 없앤다.
- [ ] **Step 1: 실패하는 테스트** — `aiConversation.test.tsx`(견본 + `createFakeApi`):
  - `"끝난 뒤 이어서 시키면 앞 요청과 답이 화면에 남는다"`.
  - `"대화 목록에서 지난 대화를 열면 모든 작업이 보이고 이어서 시킬 수 있다"`.
  - `"검색어가 맞는 대화만 보인다"`, `"삭제는 한 번 더 묻고 지운다"`, `"진행 중 대화는 삭제 대신 이유를 보인다"`.
  - `"일하는 중 다른 대화를 열면 읽기만 되고 돌아가기 단추가 있다"`.
  - `"과정 기록이 없는 옛 기록은 단계 결과를 보이고 저장 실패 경고를 보인다"`, `"검색 결과에서 맞은 글자를 강조한다"`.
  - `"답 복사는 원문 마크다운을 클립보드에 넣는다"`.
  - `model/conversation` 단위: `"지금 작업이 기록의 같은 작업보다 앞선다"`.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/aiConversation.test.tsx` → FAIL.
- [ ] **Step 3: 구현** — 시각 값은 스펙 "화면" 절과 `B1Done` · `B1Run` · `B1Old` · `B1Tall` · `B1TallList` 보드.
- [ ] **Step 4: 통과 확인** — 위 + `aiScreen.test.tsx` PASS, `pnpm --filter @cubespace/client check` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 창을 대화 목록과 이어지는 대화로 개편`

### Task 8: 입력칸 — 대기열 · 알약 추천 · `/btw` · 단축키 (모델: sonnet)

**Files:**

- Create: `screens/ai/AiQueue.tsx`, `screens/ai/AiSuggest.tsx`, `screens/ai/AiSlashMenu.tsx`
- Modify: `screens/ai/AiInput.tsx`, `screens/AiScreen.css`
- Test: `apps/client/test/aiComposer.test.tsx`(새), `test/aiScreen.test.tsx`

**Interfaces:**

- Consumes: Task 4 API · `AiRun.suggestions`, `askAi`(기존).
- 규칙(스펙 "따로 묻기" · "대기열" · "다음 할 일 추천" · "기본 편의"):
  - "질문 보내기" 단추를 없앤다. 일하는 중(`run`) 보내기 = `queueAi`. 승인 대기(`ask`) 중에는 카드가 입력칸을 대신하므로 대기열 · `/btw`는 답한 뒤에 쓴다(스펙 갱신: 내 결정). `/btw <글>` = `askAi`(작업 없는 대화에서는 메뉴 항목이 흐리고 "물을 작업이 없어요").
  - `/`로 시작하면 입력칸 위 메뉴(`role="listbox"`, ↑↓ · Enter · Tab · Esc). `•••` 메뉴에 "따로 묻기 (/btw)" → 입력칸에 `/btw `.
  - 안내 글 "이어서 시킬 일 · /btw 로 따로 묻기".
  - 대기열 줄: 글 · "지금 작업 끝나면 보냄"(멈춤 · 실패 · 거절 뒤에는 `note` 또는 "지금 보내기" 단추) · "입력칸으로 꺼내기" · "기다리는 요청 지우기".
  - 추천 알약 줄(`role="group"`, `aria-label="다음에 할 일"`): "다음" + 알약들, 첫 알약에 `Tab` 표시. `"wait"`면 "다음 할 일을 고르는 중". 누르거나 빈 입력칸에서 Tab → 입력칸에 채움(보내지 않음).
  - Esc(메뉴 · 목록이 닫혀 있을 때, 일하는 중) = `stopAi`. 빈 입력칸에서 ↑/↓ = 이 대화의 지난 요청을 거슬러 · 앞으로.
- [ ] **Step 1: 실패하는 테스트** — `aiComposer.test.tsx`:
  - `"일하는 중 보낸 글은 대기열에 들어가고 꺼내기 · 지우기가 된다"`.
  - `"/btw는 작업과 따로 묻고 대기열에 넣지 않는다"`, `"/를 치면 명령 메뉴가 뜨고 Esc로 닫힌다"`.
  - `"추천 알약을 누르거나 Tab을 치면 입력칸에 들어가고 보내지 않는다"`, `"추천을 기다리는 동안 안내 한 줄"`.
  - `"일하는 중 Esc는 작업을 멈춘다"`, `"빈 입력칸에서 위 화살표는 지난 요청을 부른다"`.
  - `"질문 보내기 단추가 없다"`.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/aiComposer.test.tsx` → FAIL.
- [ ] **Step 3: 구현** — 시각 값은 스펙 "화면" 절, `B1Done`(알약) · `B1Run`(`/btw`) · `B1Queue`(대기열) 보드. 메뉴는 기존 `AiSkillMenu`(`$`)와 같은 방식.
- [ ] **Step 4: 통과 확인** — 위 + `aiSkills.test.tsx` · `aiScreen.test.tsx` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 입력칸에 대기열 · 추천 · /btw 추가`

### Task 9: 승인 카드 · 파일 칩 · 문서 미리보기 (모델: sonnet)

**Files:**

- Create: `screens/ai/AiFileChips.tsx`, `screens/ai/AiFilePreview.tsx`
- Modify: `screens/ai/AiAsk.tsx`, `screens/AiScreen.tsx`, `screens/AiScreen.css`
- Test: `apps/client/test/aiAsk.test.tsx`(새), `apps/client/test/aiFiles.test.tsx`(새)

**Interfaces:**

- Consumes: Task 5 `ShellApi.openAiFile` · `openLink` · API `readAiFile` · `existingAiFiles`, Task 6 `Markdown`, Task 3 `files`, Task 7 `Turn`.
- 규칙(스펙 "예/아니오 카드" · "파일 칩과 문서 미리보기" · "화면"):
  - 물음이 있으면 카드가 입력칸 자리를 대신한다(대화 스크롤과 따로 아래 고정). 큐브 그림 아이콘(윗면 깜빡임, `prefers-reduced-motion`이면 멈춤). 쓰기 승인 단추 "예, 고쳐도 돼요" · "아니오", 단계 확인 "<다음 단계> 시작" · "여기서 중지". 단추 안 두드림 점(예 1 · 아니오 2, `aria-hidden`), 아래 "큐브를 두드려도 돼요. 점 하나는 한 번, 둘은 두 번". 허용 범위 글(작업 폴더 이름 · 이번 작업 동안 · 명령 실행 포함은 그 단계 접근이 `write`일 때). 초점은 단추로 자동 이동하지 않는다. 카드에서 Esc는 아무 일도 하지 않는다.
  - 칩: 그 차례 `files`(8개 넘으면 "외 n개"), `kind`가 있으면 "새로 씀" · "고침" · "지움", `delete` 칩은 누를 수 없음. 그 차례에 `workDir`가 없으면(옛 기록) 칩은 보이되 누를 수 없음. 누르면 `.md` · `.markdown`은 `readAiFile(turn.id, path)`로 미리보기, 그 밖은 `shell.openAiFile(turn.id, path)`. 실패 이유는 칩 줄 아래 `role="alert"`.
  - 답 속 인라인 코드 가운데 경로처럼 생긴 것(`/` 또는 확장자 포함)을 모아 `existingAiFiles(turn.id, 후보)`로 실제 있는 것만 `Markdown`의 `paths`로 넘기고, 누르면 칩과 똑같이 연다. 답 속 링크는 `shell.openLink`.
  - 단계 확인 카드의 앞 단계 결과는 3줄까지 보이고 "더 보기"로 펼친다.
  - 미리보기: `aria-label="<경로> 미리보기"` 판, "보기/원문" 전환(`aria-pressed`), "편집기로 열기", "미리보기 닫기", 바깥 · Esc로 닫힘.
- [ ] **Step 1: 실패하는 테스트**
  - `aiAsk.test.tsx`: `"물음이 오면 입력칸 대신 카드가 뜨고 답하면 돌아온다"`, `"카드가 떠도 예 단추로 초점이 가지 않는다"`, `"단계 확인은 다음 단계 이름으로 시작 단추와 앞 결과 3줄을 보인다"`, `"답 보내기가 실패하면 카드 안에 이유를 보인다"`.
  - `aiFiles.test.tsx`: `"고친 파일을 칩으로 보이고 8개 넘으면 접는다"`, `"답 속 파일 경로도 눌러서 연다"`, `"마크다운 칩은 창 안 미리보기를 열고 원문으로 바꿀 수 있다"`, `"다른 파일은 기본 앱으로 연다"`, `"열기 실패 이유를 보인다"`.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/client exec vitest run test/aiAsk.test.tsx test/aiFiles.test.tsx` → FAIL.
- [ ] **Step 3: 구현** — 시각 값은 스펙 "화면" 절과 `B1Ask` · `B1Stage` · `B1Md` 보드.
- [ ] **Step 4: 통과 확인** — 위 + `aiFlow.test.tsx` · `aiScreen.test.tsx` PASS.
- [ ] **Step 5: 커밋** — `feat: AI 승인 카드와 파일 미리보기 추가`

### Task 10: 견본 장면 · 최종 확인 · 시안 대조 (모델: sonnet)

**Files:**

- Modify: `apps/client/src/renderer/dev/fixtures.ts`(장면 `aiConv` · `aiQueue` · `aiSuggest` 추가), `apps/client/test/fixtures.test.ts`

- [ ] **Step 1:** 견본 장면 추가 — 작업 2개짜리 끝난 대화 + 추천, 진행 중 + 대기열 1줄, 기록 7개(오늘 · 어제). `fixtures.test.ts`에 장면이 스냅샷 규칙을 지키는지 한 줄씩.
- [ ] **Step 2:** `pnpm check` (루트) PASS.
- [ ] **Step 3:** 시안 대조 — `pnpm --filter @cubespace/client preview:web` 후 `?ai=1&scn=aiConv` · `aiQueue` · `ask`를 960×540 · 480×1040에서 열어 각 보드(`B1Done` · `B1Queue` · `B1Ask` · `B1Tall` · `B1TallList`)와 배치 · 크기 · 색 · 글을 대조. 어긋난 곳은 고치고 다시 `pnpm check`. 대조 결과(보드별 맞음/고침)를 PR 설명에 적는다.
- [ ] **Step 4: 커밋** — `test: AI 대화 견본 장면 추가`

---

## 후속: 기록 쓰기 묶기

**Goal:** 일하는 중의 기록 디스크 쓰기를 2초에 한 번 이하로 묶어 core가 멈칫하지 않게 한다.

**Spec:** `docs/superpowers/specs/ai-window.md` "기록 쓰기 묶기" 절(사용자 결정: 묶어 쓰기, 2초).

**Global Constraints:** 위 Global Constraints 그대로. 추가: 저장 형식 · 파일 경로는 바꾸지 않는다. 디스크 없는 저장소(`createRunArchive()`, 화면 가짜 API)는 묶지 않는다.

**Review Focus:**

1. 예약이 걸린 채 작업이 `done`이 됨 → 끝난 기록이 바로 써지고 예약된 쓰기가 그 뒤에 옛 내용을 덮지 않는다.
2. 과정 변경 뒤 끝나고 곧바로 그 대화를 지움 → 2초 뒤에도 파일이 다시 생기지 않는다.
3. 계속 바뀌는 긴 작업 → 예약이 미뤄지지 않아 2초마다 한 번은 써진다.
4. 예약 중 `question` · `stageResult` · `suggest` · 실행 중단 → 바로 쓰고, 예약 쓰기는 최신 메모리 기록을 쓴다.

### Task 11: 기록 쓰기 묶기 (모델: sonnet)

**Files:**

- Modify: `packages/protocol/src/aiHistory.ts`(`createRunArchive`: `capture` · `save` · `removeConversation`, 새 `flush`), `apps/core/src/index.ts`(`shutdown`)
- Test: `apps/core/test/aiArchive.test.ts`(`describe("쓰기 묶기")`, `vi.useFakeTimers()`, 기존 `fake()` 디스크 대역의 `write`를 `vi.fn`으로 감싸 횟수를 센다)

**Interfaces:**

- Produces: `export const AI_HISTORY_WRITE_DELAY = 2_000;`(ms), 저장소 메서드 `flush(): void`(남은 예약을 모두 바로 쓰고 지운다).
- 가벼운 변경 = `capture`에서 기존 기록이 있고 `old.phase === ai.phase`, `old.at === ai.at`, `working(ai.phase)`인데 `newText` 또는 `moved`만 참인 경우. 메모리 기록은 바로 고치고(`memory.set` · `track`), 그 id에 예약이 없을 때만 `setTimeout(AI_HISTORY_WRITE_DELAY)`로 예약한다(있으면 그대로 둔다). 예약이 불리면 `memory.get(id)`의 최신 기록을 `disk.write`한다.
- 그 밖의 모든 `save`(새 기록, 상태 · 단계 변화, 끝남, `restore`, `observe`의 실행 중단, `stageResult`, `question`, `suggest`)는 지금처럼 바로 쓰고 그 id의 예약을 지운다.
- `removeConversation`은 지운 작업의 예약을 지운다.
- `disk`가 없으면 예약하지 않는다.
- core `shutdown`: `archive = undefined` 앞에서 `archive?.flush()`.

- [ ] **Step 1: 실패하는 테스트** (`describe("쓰기 묶기")`)
  - `"일하는 중 과정만 바뀌면 2초에 한 번만 쓴다"`: 작업 시작(쓰기 1번) 뒤 같은 단계에서 과정 줄 5개를 차례로 `observe` → `write` 횟수 그대로, `vi.advanceTimersByTime(2_000)` 뒤 1번 늘고 파일 기록 `flow` 길이 5. 그 사이 `get(id).flow` 길이는 바로 5.
  - `"계속 바뀌어도 예약은 미뤄지지 않는다"`: 1초마다 과정 줄을 더하며 5초 → `write`가 2초마다(최소 2번) 늘어난다.
  - `"끝나면 바로 쓰고 남은 예약은 옛 내용으로 덮지 않는다"`: 과정 변경으로 예약 → `done` 스냅샷 `observe` → 바로 써져 파일 `phase === "done"`, 2초 더 지나도 `write` 횟수 그대로이고 파일 `phase`도 `"done"`.
  - `"과정 변경 뒤 끝나고 지우면 2초 뒤에도 파일이 다시 생기지 않는다"`: 과정 변경(예약) → `done` → `removeConversation` → `vi.advanceTimersByTime(2_000)` 뒤 디스크 대역에 그 id가 없다. (예약은 일하는 작업에만 생기고 일하는 작업은 지울 수 없어, 예약이 남은 채 지우는 경우는 만들 수 없다. `removeConversation`의 예약 지우기는 방어 코드로 둔다.)
  - `"flush는 남은 예약을 바로 쓴다"`: 과정 변경 후 `archive.flush()` → `write` 1번, 이후 타이머가 지나도 더 쓰지 않는다.
  - `"디스크 없는 저장소는 묶지 않는다"`: `createRunArchive()`로 같은 흐름 → `get(id)`가 바로 최신이고 타이머가 없다(`vi.getTimerCount() === 0`).
- [ ] **Step 2: 실패 확인** — `pnpm --filter @cubespace/core exec vitest run test/aiArchive.test.ts -t "쓰기 묶기"` → FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces 그대로. 기존 테스트가 일하는 중의 디스크 내용을 바로 읽는다면(예: 앞 단계 과정을 다시 열어 읽는 시험) 읽기 전에 `archive.flush()`를 부르게 고친다(테스트의 뜻은 그대로).
- [ ] **Step 4: 통과 확인** — `pnpm --filter @cubespace/core exec vitest run test/aiArchive.test.ts` PASS, `pnpm --filter @cubespace/protocol check` · `pnpm --filter @cubespace/core check` · `pnpm --filter @cubespace/client check` PASS(샌드박스 소켓 실패만 예외).
- [ ] **Step 5: 커밋** — `fix: 일하는 중 AI 기록 쓰기를 2초로 묶기`(본문에 왜 · 무엇), 스펙 · 계획 변경도 같은 커밋.
