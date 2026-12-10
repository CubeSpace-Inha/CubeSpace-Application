# 프리셋 단계 편집과 확정 전 검토 구현 계획

[승인된 명세](../specs/preset-customization.md)를 기준으로 기존 프리셋을 계속 읽고, 초안에서만 새 과정을 구성한다.

1. 저장·복원·실행 경로에서 확정한 단계의 키, 권한, 순서를 보존한다. 프로토콜과 core 테스트로 기존 프리셋 및 사용자 정의 단계의 전체·개별 실행을 검증한다.
2. 용도를 기존 CubeSpace 서버의 초안 API에 보내고, 구버전 앱의 응답 형식을 유지한다. 기존 Codex 연결을 이용해 파일 접근이 필요 없는 첨삭·검토 요청을 수행한다. 구조 검증과 검토 결과를 분리하고, 요청 실패·늦은 응답·연결 끊김을 테스트한다.
3. 편집 화면에서 단계 추가·삭제·이름·권한·순서 변경을 지원한다. 삭제될 큐브 배정, 쓰기 권한, 검토 결과를 확정 전에 보여 준다.
4. 화면·core·테스트 대역을 연결한다. 검토 결과는 같은 초안과 기존 판에만 유효하게 하고 확정 재시도를 중복 저장하지 않도록 한다. 직접 편집과 후속 채팅, 재검토, 재시도를 화면 테스트로 확인한다.
5. 변경 사항을 재검토하고 루트에서 `pnpm check`를 실행한다.

6. AI 첫 진입에서 용도와 작업 크기를 바로 입력하고, 상세 작업 설정은 초안과 저장된 프리셋에서 연다. 선택값의 검토·저장·복원, 실제 Codex 호출 인자, 기본값 상속, 스킬 자동 연결과 권한 조합을 각각 검증한다.
7. 단계별 스킬 선택 창에서 목록 검색과 필터 조합, 설치 확인 취소, 키보드 초점과 선택 후 단계 반영을 검증한다.
8. 앱 목록과 개인 스킬의 용도·분류 정보를 스냅샷에 전달한다. AI 탭과 단계 편집에서 같은 아카이브를 열고 공식 회사·GitHub 최소 스타·내 PC 필터, 상세 작업과 내 지침, 대상 단계 선택, 확정 전 초안 반영을 검증한다.
9. 한국어 작업명·다중 키워드 검색과 공식 출처 필터를 연결하고, 고정 커밋 원문·저장소 스타·확인일을 설치와 별개로 열람하는지 검증한다.
10. 아카이브를 반응형 카드 목록으로 확장하고, 검색을 넘나드는 다중 선택, 설치 전 확인, 부분 실패와 재시도, 프리셋 연결 보존을 검증한다.
11. 아카이브에서 하트 저장·필터와 복수 연결을 구현한다. 검색을 바꿔도 선택이 유지되는지, 초안의 한 과정에만 한 번 반영하는지, 미설치 항목의 상태와 기존 일괄 설치가 유지되는지 확인한다.
12. 카드 선택과 적용을 분리한다. 미설치 안내의 설치·건너뛰기·복귀, 금지 설정의 저장·해제, 이미 연결된 금지 스킬의 실행 제외를 각각 검증한다.
13. 실행창의 모델·세기를 작업 스냅샷으로 전달한다. 실제 실행과 미리보기에서 기본값 상속, 이번 실행만 변경, 다음 입력의 기본값 복귀를 검증한다.
14. 작업 제목·현재 단계·활동과 접힌 단계 결과를 표시하고 기존 흐름과 함께 화면 테스트 및 루트 검사를 실행한다.
15. AI 실행창의 큐브·단계 영역과 입력 영역을 창 너비에 따라 재배치한다. 작은 세로 창과 가로 창, 태블릿·데스크톱에서 입력창과 본문을 확인하고, 앱 테마 상속과 다른 창에서 바뀐 테마 반영을 검증한다.
16. 서로 다른 설치의 좋아요 합산, 재시도의 중복 방지, 취소, 서버 재시작 후 보존을 테스트한다. 기존 서버와 PostgreSQL에 공개 스킬 집계를 추가하고 core를 연결한다.
17. 기존 즐겨찾기와 사용 안 함 조작에 집계를 연결하고, 아이콘 색과 합계, 오프라인·재연결 동작을 아카이브 및 HTML 시안에서 확인한다.
18. 이전 스타 게이지의 직접 입력과 슬라이더 동기화를 확인하고, 싫어요 카드의 잠금·해제와 즐겨찾기 필터의 표시를 사용자 흐름으로 검증한다.

### AI 템플릿

1. 프로토콜에 복사할 필드와 검증을 정의하고 core·테스트 대역·preload에 저장 호출을 연결한다. core 복원 시험에서 단계 문장·설정·배정 독립성, 중복 이름과 옛 저장 파일을 확인한다. `pnpm --filter @cubespace/core exec vitest run test/aiTemplates.test.ts`
2. 새 프리셋의 템플릿 선택과 직접 구성, 초안·저장본의 템플릿 저장을 기존 편집기에 연결한다. 테스트에서 불러올 때 AI 호출이 없는지, 수동 편집과 요청한 첨삭·검토 후 새 프리셋만 갱신되는지 확인한다. `pnpm --filter @cubespace/client exec vitest run test/presetCustomization.test.tsx`
3. 가짜 장치로 브라우저에서 저장과 불러오기를 확인하고 루트에서 `pnpm check`를 실행한다.

4. 스킬 아카이브 아래의 AI 템플릿 버튼으로 보관함을 연다. 추천 항목을 선택해 단계별 지시를 확인하고 개인 템플릿으로 저장한 뒤 불러오는 흐름과 버튼 순서를 화면 테스트로 검증한다.

### 기본 지침 보관함

1. 설치 인증을 재사용해 PostgreSQL에 개인 지침, 공개 상태와 가져온 사본의 출처를 저장한다. 두 설치 사이의 비공개 격리, 사본의 독립성, 동시 가져오기 집계와 두 번째 마이그레이션을 실제 PostgreSQL로 확인한다.
2. 화면에서 저장·공개·가져오기·기본 지정 및 해제를 연결하고, 현재 지침을 기기에 보관한다. 적용 중인 지침 수정과 재시작을 core 시험으로 확인한다.
3. 기본 지침을 초안·첨삭·검토와 AI 단계 실행에 포함한다. 작업 도중 지침 변경이 다음 작업부터 적용되는지 확인하고 기존 권한과 단계 제약을 보존한다.
4. HTML 시안에서 개인 지침과 가져온 사본으로 기본 설정을 바꾸고, 앱의 전체 검사와 클라이언트·서버 빌드를 실행한다.
5. 공개 지침을 전체 교체하거나 선택한 문단을 추가하는 결과를 앱과 서버가 같은 함수로 계산한다. 미리보기와 저장 결과, 재시도, 동시 수정, 가져오기 중복 집계를 검사한다.
6. 프리셋 왼쪽 메뉴의 세 버튼과 템플릿 대화상자를 라이트·다크 및 좁은 폭에서 확인한다. 새 프리셋과 주요 적용 버튼의 보라색 계열 대비를 검증한다.

### 스킬 요약: 하는 일과 언제 쓰나

> 실행: superpowers:subagent-driven-development 또는 superpowers:executing-plans. 명세는 [스킬 요약](../specs/preset-customization.md#스킬-요약-하는-일과-언제-쓰나).

목표: 아카이브 스킬마다 '하는 일'(`purpose`)과 '언제 쓰나'(`when`)를 상세 창에 보여 주고, DB 대표 205개에도 `when`을 넣는다.

공통 제약

- `when`은 한국어 한 줄(줄바꿈 없음), 50자 이내, 받침 뒤 공백 + "때"로 끝난다("회의를 마치고 공지를 쓸 때"). 형식 검사는 두 데이터셋에 같은 함수 `checkWhen(s: string): boolean`(`apps/server/test/helpers.ts`)으로 한다: 줄바꿈 없음, 1~50자, 한글 포함, `/[가-힣] 때$/`, "때"가 끝 한 번만. 각 스킬의 고정 커밋 `SKILL.md` 원문을 읽고 쓴다(205개 원문 주소는 `docs/skill-archive-selection.json`의 `source.url`). 원문에 없는 기능을 지어내지 않는다.
- 18개와 205개가 겹치는 11개는 두 곳의 `when`이 같다.
- 보안 판정문(`desc`)은 목록 스킬 상세에 보이지 않는다. 내 PC 스킬은 지금처럼 `desc`를 보인다.
- 운영 DB에 쓰는 명령은 실행하지 않는다. `migrate`는 배포 때 창업자가 실행한다.

빠지기 쉬운 경우(각 테스트를 해당 작업에 둔다)

- `when`이 없는 옛 서버 라이브러리를 받은 앱: 상세 창에 '언제 쓰나' 칸이 비지 않고 아예 빠진다(작업 3).
- `when`이 문자열이 아닌 서버 응답: `parseLibrary`가 `null`(작업 1).
- 서버 번들 판 올림 뒤 이미 설치된 스킬: 판이 올라 다시 받지만 파일 해시는 같아 설치가 깨지지 않는다(작업 2, `published.json` 기록 시험).
- `skill_archive` 표가 없는 DB에서 `migrate`: 실패하지 않고 건너뛰며, 나중에 표를 만든 뒤 `migrate`를 다시 부르면 그때 채운다(작업 5).
- 205개 중 id가 DB에 없는 항목: 건너뛰고 나머지는 반영한다(작업 5).

1. **프로토콜·core에 `when` 추가** (sonnet)
   - 파일: `packages/protocol/src/library.ts`(`LibSkill`에 `when?: string`, `parseLibrary`의 문자열 항목 목록 `["title", "category", "purpose", "example", "when"]`), `packages/protocol/src/snapshot.ts`(`Skill`에 `when?: string`), `apps/core/src/skills/catalog.ts`(`catalogSkill`이 `when: x.when` 전달), `apps/client/test/fakeApi.ts`는 스냅샷만 쓰면 손대지 않는다.
   - 시험: `packages/protocol/test/library.test.ts`에 "스킬 when은 문자열이면 남기고 아니면 null" — `when: "회의 끝나고 공지를 쓸 때"`는 그대로, `when: 3`은 `parseLibrary(...) === null`. `apps/core/test/skills.test.ts`에 `catalogSkill`이 `when`을 넘기는지.
   - 확인: `pnpm --filter @cubespace/protocol exec vitest run test/library.test.ts` · `pnpm --filter @cubespace/core exec vitest run test/skills.test.ts`
   - 커밋: `feat: 스킬 언제 쓰나 항목 추가`

2. **앱 목록 18개의 `when` 작성과 서버 번들 보강** (sonnet, 원문 18개 읽기)
   - 파일: `apps/core/src/skills/list.json` 16개와 `apps/server/library/archive-releases.json` 2개에 `when`. `apps/server/library/library.json` 16개에 `list.json`의 `title` · `category` · `purpose` · `example` · `options` · `when`을 복사하고 `version`을 2로, `published.json`의 각 `history`에 `{ version: 2, hash: itemHash(...) }` 줄을 더한다.
   - 시험: `apps/server/test/library.test.ts`에 "앱 목록과 서버 번들 스킬은 purpose · when이 비지 않고 서로 같다" — 18개 모두 `purpose`가 비어 있지 않고 `checkWhen(when)`이 참, `library.json`과 `list.json`의 같은 id는 위 여섯 항목과 `files` · `sha256`이 같다(설치 파일은 그대로라 판이 올라도 다시 받은 파일이 v1과 같다). 기존 "history 마지막 줄 = 지금 판 · 해시" 시험이 통과해야 한다.
   - 시험: 서버 `GET /library` 응답 본문(기존 핸들러 시험 방식, `apps/server/test/` 안의 library 응답 시험)에서 18개 모두 `purpose` · `when`이 있다.
   - 확인: `pnpm --filter @cubespace/server exec vitest run test/library.test.ts`
   - 커밋: `feat: 아카이브 스킬 18개에 언제 쓰나 작성`

3. **상세 창을 하는 일 · 언제 쓰나 · 요청 예시로 정리** (sonnet)
   - 파일: `apps/client/src/renderer/screens/presets/SkillDetails.tsx`. 제목 아래에 `<h3>하는 일</h3>`+`purpose`, `skill.when`이 있을 때만 `<h3>언제 쓰나</h3>`+`when`, 그다음 기존 요청 예시. "상세 설명과 출처"의 `desc` 문단은 `skill.source === "pc"`일 때만. 필요하면 `SkillPicker.css`에 기존 `archiveExample` 모양을 따른다.
   - 시험: `apps/client/test/skillDetails.test.tsx`(새 파일)
     - "목록 스킬 상세는 하는 일과 언제 쓰나를 보이고 판정문을 숨긴다": `getByRole("heading", { name: "언제 쓰나" })`, `when` 문장이 보이고, `desc` 문장은 `queryByText`가 `null`.
     - "when이 없으면 언제 쓰나 칸이 없다": `queryByRole("heading", { name: "언제 쓰나" })`가 `null`.
     - "내 PC 스킬은 desc를 보인다".
   - 확인: `pnpm --filter @cubespace/client exec vitest run test/skillDetails.test.tsx`
   - 커밋: `feat: 스킬 상세에 하는 일과 언제 쓰나 표시`

4. **대표 205개의 `when` 작성** (sonnet 서브에이전트 4개가 약 50개씩 나눠 쓰기, 읽기 전용 + 할당 파일만 쓰기)
   - 파일: `docs/skill-archive-selection.json`의 `skills[*]`에 `when`. 원문은 `source.url`의 고정 커밋 파일(raw.githubusercontent.com)을 읽는다. 겹치는 11개는 작업 2의 값을 그대로 쓴다.
   - 시험: `apps/server/test/skillWhen.test.ts`(새 파일) "대표 205개 모두 when이 있다" — 205개 모두 `checkWhen(when)`이 참, 겹치는 id는 `list.json` · `archive-releases.json`과 같다.
   - 검수: 무작위 20개를 원문과 대조해 표로 남기고 창업자에게 보인다.
   - 확인: `pnpm --filter @cubespace/server exec vitest run test/skillWhen.test.ts`
   - 커밋: `docs: 대표 스킬 205개에 언제 쓰나 작성`

5. **`migrate`로 DB에 `when` 반영** (sonnet)
   - 파일: `apps/server/src/pgRepo.ts`. `export async function storeSkillWhen(db: PoolClient): Promise<void>`를 만든다. 번호 매긴 `MIGRATIONS`에 넣지 않고(한 번만 기록되면 나중에 만든 표가 비게 된다) `migrate()`가 번호 이전을 끝낸 뒤 같은 잠금 안에서 매번 부른다. 같은 값을 다시 써도 결과가 같다. `to_regclass('skill_archive')`가 `null`이면 바로 끝. 아니면 `docs/skill-archive-selection.json`을 import해 id마다 `update skill_archive set metadata = metadata || jsonb_build_object('when', $2::text) where id = $1`.
   - 시험: `apps/server/test/pgRepo.test.ts`(Postgres 있을 때만 도는 묶음) "storeSkillWhen은 표가 없으면 건너뛰고, 있으면 아는 id에만 when을 넣는다" — 트랜잭션 안에서 표 없이 한 번 부르고, 임시 표를 만든 뒤 다시 불러 채워지는지. 없는 id 행은 그대로, 있는 id는 `metadata->>'when'`이 데이터셋 값. 이전 횟수 시험(`migrate`를 두 번 불러도 한 번만)이 통과해야 한다.
   - 확인: `CUBESPACE_PG_URL=<로컬 시험 DB> pnpm --filter @cubespace/server exec vitest run test/pgRepo.test.ts`. 시험 DB가 없으면 건너뛴 사실을 보고한다.
   - 커밋: `feat: 대표 스킬 언제 쓰나를 DB에 반영`

6. **마무리**: 루트 `pnpm check`, `pnpm dev`로 아카이브 상세 창을 열어 라이트 · 다크에서 세 칸을 확인하고 스크린샷을 남긴다. `/codex review`.

### 검토 바로 적용 · 시트 배치 · 단계별 모델과 생각 세기

> 실행: superpowers:subagent-driven-development(권장) 또는 executing-plans. 명세: [검토 결과 바로 적용과 답하기 · 프리셋 시트 배치 · 단계별 모델과 생각 세기](../specs/preset-customization.md). 시안: 아티팩트 `https://claude.ai/artifact/X9pm3JbrGrBc3RnEUY99xu`의 `index.html`(새 시트 3). 구현자는 시안을 볼 수 없으므로 아래 값을 그대로 쓴다.

**목표:** 검토 항목을 적용 · 답하기로 바로 처리하고, 시트를 새 배치로 바꾸며, 단계마다 모델과 생각 세기를 고른다.

**공통 제약**

- 화면 API를 바꾸면 `apps/core/src/api.ts`(실제)와 `apps/client/test/fakeApi.ts` · `renderer/dev/fakeApi.ts`(대역)를 같은 커밋에서 고친다. 메시지 형식은 `packages/protocol/src`에만 둔다.
- 서버와 앱은 따로 배포된다. 새 앱은 옛 서버 응답(글자 배열 `errors` · `suggestions`, 단계에 `model` · `effort` 없음)도 받아야 한다.
- 글자 다섯 단계 18 · 15 · 13 · 12 · 11px, 간격 8 · 12 · 16 · 24px. 주황 `--warn`은 사용자가 할 것, 보라 `--accent`는 고른 것 · 바로 진행에만.
- 생각 세기 표시 이름: `low` Low · `medium` Medium · `high` High · `xhigh` Extra High · `max` Max. `ultra`는 막대에 넣지 않는다.
- 큐브 손짓과 단계 생각 세기의 관계는 보류. 실행 때 단계 값 → `runSettings` → 큐브 세기 순.

**검토 초점(시험으로 묶는 실패 경우)**

1. 옛 서버가 글자 배열로 답하면 화면이 깨지지 않고 항목이 "답이 필요함"으로 보인다 — 작업 1.
2. 적용을 누른 뒤 응답 전에 사용자가 직접 고치면 늦은 응답이 덮어쓰지 않고 자동 재검토도 돌지 않는다 — 작업 5.
3. 첨삭이 단계를 고쳐도 그 단계의 `model` · `effort`가 사라지지 않는다 — 작업 3.
4. 목록에 없는 모델이나 그 모델이 지원하지 않는 세기를 서버가 주면 버린다(단계는 자동으로 남는다) — 작업 4.
5. 막대를 끌어도 모델 이름 위치가 그대로다(세기 칸 폭 고정) — 작업 7 시험 + 마무리의 화면 측정.

6. **검토 항목 형식** (sonnet)
   - 파일: `packages/protocol/src/api.ts`에 `export type ReviewItem = { text: string; kind: "apply" | "ask"; question?: string }`, `PresetReview`의 `errors` · `suggestions`를 `ReviewItem[]`로. `packages/protocol/src/cloud.ts`의 `ReviewRes`도 같게. `packages/protocol/src/presetWorkflow.ts`에 `export function reviewItems(raw: unknown): ReviewItem[]`(글자는 `{ text, kind: "ask" }`, `text`가 비면 버림, 빈 `question`은 빼기, 모르는 `kind`는 `"ask"`). `reviewUsage`에서 앱이 찾은 `stageIssues`는 `{ text, kind: "apply" }`, 첨삭으로 못 고치는 틀 오류는 `{ text, kind: "ask" }`이고, 설치 안내 문장은 만들지 않는다(시트의 받지 않은 스킬 줄이 대신한다). 응답을 받는 모든 곳을 같은 커밋에서 바꾼다: core `cloud.ts`의 리뷰 응답 해석과 `presetAssistant.ts`(지금 항목을 글자로 검사하는 107행 근처)는 `reviewItems`를 쓰고, 화면 `PresetsScreen.tsx`의 `reviewContext`는 `items.map(i => i.text).join("\n")`, 대역은 `apps/client/src/renderer/dev/fakeApi.ts`(시험도 이것을 가져온다), 글자 배열을 가정한 시험(`apps/core/test/presetReview.test.ts`, `apps/client/test/fakeUsageApi.test.ts` 등)도 고친다. core는 리뷰를 부를 때 경로에 `?v=2`를 붙인다(옛 서버는 무시하고 글자 배열을 주며 `reviewItems`가 받는다).
   - 시험: `packages/protocol/test/usage.test.ts`(또는 새 `reviewItems.test.ts`) "reviewItems는 옛 글자 배열을 답이 필요함으로 바꾼다" — `reviewItems(["a"])` → `[{ text: "a", kind: "ask" }]`; "빈 질문은 뺀다" — `{ text: "b", kind: "apply", question: "" }` → `{ text: "b", kind: "apply" }`. `apps/client/test/fakeUsageApi.test.ts`의 기존 시험을 `errors[0].text`로 고친다.
   - 확인: `pnpm --filter @cubespace/protocol check && pnpm --filter @cubespace/core check && pnpm --filter @cubespace/server check && pnpm --filter @cubespace/client check`(네 패키지 타입이 함께 맞아야 한다)
   - 커밋: `feat: 검토 항목에 바로 적용 · 답이 필요함 구분 추가`

7. **서버 검토 기준 review-v2** (sonnet)
   - 파일: 새 `apps/server/prompts/review-v2.ts`(v1은 두고 `presets.ts`가 v2를 쓴다). 스키마: `errors` · `suggestions` 각각 `{ text, kind: enum ["apply","ask"], question }` 객체 배열(모두 필수, 답이 필요 없으면 `question: ""`). 기준 문장: 단계 배치와 순서(앞 단계 결과가 필요한 단계가 뒤에 오는지, 빠지거나 겹친 단계, 합치거나 나눌 단계, 권한이 맞는 단계), "초안과 대화의 정보만으로 고칠 수 있으면 apply, 사용자만 아는 조건 · 취향 · 도구 · 기준값이 필요하면 ask와 질문 한 줄, 애매하면 ask", "스킬을 쓸 조건이 지침에 없으면 ask". `reviewVersion = "review-v2"`. 옛 앱을 깨지 않도록 요청 주소에 `?v=2`가 있을 때만 v2 기준 · 스키마를 쓰고, 없으면 지금 v1을 그대로 쓴다(본문 스키마는 바꾸지 않는다).
   - 시험: `apps/server/test/drafts.test.ts`의 `reviews` 시험 옆에 "?v=2면 review-v2 항목 객체를 돌려준다" — 가짜 LLM이 객체 배열을 주면 200과 같은 배열, `promptVersion: "review-v2"`; "?v=2가 없으면 지금처럼 review-v1 글자 배열"(기존 시험 유지).
   - 확인: `pnpm --filter @cubespace/server check`
   - 커밋: `feat: 검토 기준에 단계 배치 · 순서와 처리 방식 추가`

8. **단계에 모델 · 생각 세기 저장과 실행** (sonnet)
   - 파일: `packages/protocol/src/snapshot.ts` `UsageStage` · `AiStageRef`에 `model?: string; effort?: string`. `UsageDraft.stages`(`packages/protocol/src/api.ts`)도 같은 두 항목을 받는다. 단계를 골라 복사하는 곳 모두에서 두 값을 옮긴다: `presetAssistant.ts` `applyRevision`, `presetWorkflow.ts` `presetContent`, `usage.ts` `buildStages`, `apps/core/src/persist.ts` 복원, `apps/client/src/renderer/model/draft.ts` `toDraft`, `ai.ts` `AiStageRef` 만드는 곳. 검토 토큰의 내용 비교에는 넣고, 서버로 가는 검토 · 첨삭 요청(`presetAssistant.content()`)에는 넣지 않는다(서버 단계 스키마가 `additionalProperties: false`라 옛 서버가 400을 준다). 값 검사는 `validPresetSettings`의 model · effort 규칙을 그대로 쓴다. `apps/core/src/aiExec.ts`: 먼저 `model = st.model ?? job.settings?.model`을 정하고, `effort = st.effort ?? job.settings?.effort ?? (await effortOf(codex, cube 세기, model))`(그 model로 큐브 세기를 계산), `thread/start`에도 같은 model.
   - 시험: `apps/core/test/customStages.test.ts` "첨삭이 단계를 고쳐도 model · effort를 지킨다", "저장 · 다시 열기에서 단계 model · effort가 남는다", "옛 저장본(두 값 없음)도 다시 열어 실행된다", "검토 · 첨삭 요청 본문 단계에는 model · effort가 없다". `apps/core/test/aiExec.test.ts` "단계 effort가 프리셋 · 큐브 세기보다 먼저다" — 가짜 Codex `turn/start`의 `effort`가 단계 값, 단계 값이 없으면 지금 규칙.
   - 확인: `pnpm --filter @cubespace/protocol check && pnpm --filter @cubespace/core check`
   - 커밋: `feat: 프리셋 단계마다 모델과 생각 세기 저장`

9. **초안에서 단계별 모델 · 세기 고르기** (sonnet)
   - 파일: `packages/protocol/src/cloud.ts` `DraftReq`에 `models?: { model: string; efforts: string[] }[]`. 이어지는 길을 모두 고친다: core `api.ts`의 `generateDraft` → `presetWorkflow.draftUsage`(생성 콜백이 `purpose, size`에 더해 작업 설정을 받는다. 작업 설정에 model · effort가 정해져 있으면 models를 보내지 않는다) → core `cloud.ts` `draft()`(요청을 다시 만들 때 `models`를 넣는다; 목록이 비었거나 조회가 실패하면 뺀다) → 서버 `apps/server/src/drafts.ts` 요청 파서(`models` 허용, 모델 30개 · 세기 10개 한도) → 프롬프트 → 양쪽 `draftFrom`(`packages/protocol/src/draft.ts`, 단계 필드를 다시 만들 때 `model` · `effort`를 옮긴다). `apps/server/prompts/draftV1.ts` 단계 스키마에 `models`가 있을 때만 `model`(모델 enum) · `effort`(low~max enum) 필수로 더하고 기준 문장 "단계 난이도에 맞게 고른다. 읽기 · 정리는 빠른 모델과 낮은 세기, 설계 · 검토는 깊은 세기". core `presetWorkflow.draftUsage`는 목록에 없는 모델과 그 모델 `efforts`에 없는 세기를 지운다.
   - 시험: `apps/server/test/drafts.test.ts` "models를 주면 단계마다 model · effort를 받는다", "models가 없으면 스키마에 없다". core 초안 시험 "목록에 없는 모델과 지원하지 않는 세기는 지운다".
   - 확인: `pnpm --filter @cubespace/server check && pnpm --filter @cubespace/core check`
   - 커밋: `feat: 초안이 단계마다 모델과 생각 세기를 고름`

10. **검토 결과 적용 · 답하기 화면** (sonnet)
    - 파일: `apps/client/src/renderer/layout/DraftContext.tsx` `DraftState`에 `answering?: ReviewItem; reviewAfter?: symbol`. `PresetsScreen.tsx`: `applyReview(items: ReviewItem[])`는 `"검토 의견 적용: " + 문장들`을 `send`와 같은 경로로 보내고 그 요청에 `reviewAfter`를 건다. `answerReview(item)`은 `answering`만 정한다. `send`는 `answering`이 있으면 보낼 글을 `검토 질문: ${question}\n답: ${t}`, `reviewContext`를 그 항목 `text`로 하고 `reviewAfter`를 걸며 `answering`을 지운다. 첨삭 응답이 `r.draft`를 주고 같은 `request`일 때만, 첨삭 상태(`pending`)를 푼 뒤 `review()`를 부른다(늦은 응답 · 직접 편집 뒤에는 안 부른다). 바뀐 단계 찾기는 내용뿐 아니라 키 위치도 비교한다(순서만 바뀌면 옮겨진 단계, 지우기만 했으면 그 자리 옆 남은 단계). 서버 메시지는 2,000자 · 요청당 40개가 한도이므로 "검토 의견 적용: …"은 2,000자로 자르고, 답 입력칸 `maxLength`는 2,000에서 `검토 질문: ${question}\n답: ` 길이를 뺀 값. 질문이 없는 `ask`(옛 서버)는 문장 자체를 질문으로 인용한다. `Talk.tsx`: `answering`이면 입력칸 위 인용 줄(`role="note"`, 이름 "검토 질문", ✕ `aria-label="질문 답하기 그만두기"`), 안내 문구 "답을 적어 주세요". `Sheet.tsx` 검토 결과: 제목 줄 오른쪽 `btn sm` "모두 적용"(apply 항목 없으면 숨김), 범례 두 개, 묶음 "수정할 사항" / "개선 제안", 항목마다 점(apply 보라 채움 7px · ask 주황 테두리) + 문장 + ask면 질문 줄(12px 600 `--warn`) + `적용`(btn sm) 또는 말풍선 아이콘(`--warn`) + `답하기`(btn sm).
    - 시험: `apps/client/test/presetDraft.test.tsx`(가짜 `reviewUsage`를 apply 하나 · ask 하나로)
      - "적용을 누르면 그 문장으로 첨삭하고 끝나면 다시 검토한다": `reviseUsage` 마지막 메시지가 "검토 의견 적용: …", 응답 뒤 `reviewUsage` 호출 +1.
      - "답하기는 질문을 인용하고 답과 함께 보낸다": `getByRole("note", { name: "검토 질문" })`, 보낸 글 `검토 질문: Q\n답: A`.
      - "적용 응답 전에 직접 고치면 다시 검토하지 않는다".
      - "모두 적용은 바로 적용 항목만 보낸다".
    - 확인: `pnpm --filter @cubespace/client exec vitest run test/presetDraft.test.tsx`
    - 커밋: `feat: 검토 결과를 바로 적용하거나 답하기`

11. **시트 배치와 글자 · 간격** (sonnet)
    - 파일: `Sheet.tsx` · `PresetWorkSettings.tsx` · `PresetsScreen.css`.
      - 이름 줄 아래 `small`: `${틀 이름} · ${version}판`(새 초안은 틀 이름만). 큐브에 담기 바로가기와 큐브 전환 목록 · 보관함 단추를 뺀다.
      - 순서: 용도 → 작업 설정 → 일하는 태도 → 과정 → 받지 않은 스킬 줄 → 검토 결과 → 큐브에 담기 → 지우기. 섹션은 `border-top: 1px solid var(--line)`, 위아래 24px, 안 12px.
      - 용도 `textarea`: `border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px`.
      - 작업 설정: 제목 줄 오른쪽 `btn sm` "바꾸기"(지금의 fieldset을 펼침), 아래 `dl` 64px | 나머지: 모델 · 생각 세기 · 작업 폴더 · 그 밖. 값이 없으면 "자동"(모델 · 생각 세기 뒤 흐린 "단계마다 골라요"), 그 밖은 "자동" + 흐린 "제한 시간 · 웹 검색 · 스킬 연결"(바꾼 값이 있으면 그 값).
      - 일괄 설치: `stageHeading`에서 빼고 과정 블록 아래 줄 — 경고 아이콘 + "받지 않은 스킬 N개"(13px) + 오른쪽 `btn sm` "모두 설치"(`aria-label="받지 않은 스킬 모두 설치"`).
      - 글자를 공통 제약의 다섯 단계로(시트 안 `h4` · legend · dt 12px 600 `--muted`, 본문 13px, 보조 12px, 칩 · 작은 단추 12px, 칩 꼬리표 11px).
    - 시험: 깨지는 기존 시험(`presetsScreen.test.tsx`의 `큐브에 담기로 가기` 클릭 · 스크롤 시험은 단추가 없음을 확인하는 시험으로, `필요한 스킬 모두 설치`, 이름 줄 단추)을 고치고, 새 시험 "이름 줄 아래는 틀과 판만 보인다", "작업 설정 기본값은 자동으로 보인다", "검토 결과는 큐브에 담기보다 앞에 있다"(`compareDocumentPosition`).
    - 확인: `pnpm --filter @cubespace/client check`
    - 커밋: `feat: 프리셋 시트를 새 배치로 정리`

12. **단계 블록의 모델 줄 · 생각 세기 막대** (sonnet)
    - 파일: 새 `apps/client/src/renderer/screens/presets/StageAi.tsx`(`StageAi({ stage, models, locked, onChange })`), `StageDetail.tsx`(머리 아래 "GPT가 맡아요" 자리, 파일 권한은 그 아래), `StagePipe.tsx`(단계 이름 아래 `small` 두 줄: "GPT-"를 뗀 모델 이름 / 세기 이름; 값이 없으면 실행과 같은 상속 순서 — 프리셋 `runSettings` → 기본 모델 · 그 `defaultEffort`), 모델 목록은 작업 설정을 펼치지 않아도 읽도록 새 훅 `renderer/hooks/useAiModels.ts`(`api.listAiModels()` 한 번, 실패하면 빈 목록)로 뺀다. 기존 `presetDraft.test.tsx`의 `GPT가 맡아요` 단언은 모델 줄 단언으로 고친다, 새 `renderer/model/effort.ts`의 `effortName(e: string): string`(공통 제약의 영어 이름, `PresetWorkSettings.tsx`의 `effortLabel`을 대신한다).
      - 모델 줄: `button.stageModel`(`aria-haspopup="listbox"`), 가운데 정렬, 글자 아래선 맞춤, 모델 이름 15px 500, 세기 13px `--faint` 폭 5.2em 왼쪽 정렬, 사이 8px, 끝에 11px `›`. 누르면 아래 가운데에 240px 목록(`.pick` 재질): 앞 3개 + 구분선 + "이전 모델 ›"(누르면 나머지 펼침), 고른 것 체크.
      - 막대: 19px 영역, 트랙 14px `--sunk2` 반지름 7, 채움 `--accent`(손잡이 가운데까지), 칸마다 3px 점(채움 위 `rgba(255,255,255,.45)`, 나머지 `rgba(142,142,147,.6)`), 손잡이 19px 흰 원(`border: .5px solid rgba(0,0,0,.15)`, 그림자 `0 1px 3px rgba(0,0,0,.1)`). 조작은 겹친 투명 `input type=range`(`aria-label="생각 세기"`, `aria-valuetext` = 이름). 칸은 그 모델 `efforts` 중 low~max.
      - 바꾸면 `draft.onEdit`로 그 단계 `model` · `effort`를 정한다(새 모델이 지금 세기를 지원하지 않으면 그 모델 `defaultEffort`).
    - 시험: 새 `apps/client/test/stageAi.test.tsx` "모델 줄을 누르면 목록이 열리고 고르면 단계 model이 바뀐다", "막대를 옮기면 세기 글자만 바뀌고 단계 effort가 바뀐다"(`fireEvent.change(slider, { target: { value: "3" } })` → "Extra High"), "모델이 지원하지 않는 세기는 칸에 없다", "과정 줄은 모델과 세기를 두 줄로 보인다".
    - 확인: `pnpm --filter @cubespace/client check`
    - 커밋: `feat: 단계마다 모델과 생각 세기를 고르는 줄 추가`

13. **마무리** — 루트 `pnpm check`(sandbox에서는 `./node_modules/.bin/prettier --check . '!apps/core/.env.example'` 뒤 패키지별 check; pipe 시험 EPERM은 sandbox 탓으로 보고). `preview:web`으로 프리셋 화면을 열어 시안과 비교: 막대를 끌며 모델 이름 x좌표가 그대로인지 재고 스크린샷을 남긴다. Codex 리뷰. 서버 변경(작업 2 · 4)은 배포해야 실제 앱에 나온다.

14. **개발 빌드 전용 테스트 실행** (2026-12-11 추가 요청) — 테스트할 때마다 큐브를 쓰기 번거로워, 개발 빌드(`import.meta.env.DEV`)에서만 프리셋 시트에 "테스트 실행"(할 일 입력 + 실행)을 둔다. 대상은 지금 고른 줄이 이 프리셋인 큐브(`startAi`가 현재 줄을 실행하므로). 하드웨어 철칙의 임시 예외라 `// 임시(테스트): 큐브 없이 프리셋 실행. 하드웨어 철칙 예외라 출시 전 제거` 주석으로 표시한다. 파일: `presets/DevRun.tsx`, 시험 `apps/client/test/devRun.test.tsx`.
