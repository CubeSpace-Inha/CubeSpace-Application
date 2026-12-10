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
- 18개와 205개가 겹치는 12개는 두 곳의 `when`이 같다.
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
   - 파일: `docs/skill-archive-selection.json`의 `skills[*]`에 `when`. 원문은 `source.url`의 고정 커밋 파일(raw.githubusercontent.com)을 읽는다. 겹치는 12개는 작업 2의 값을 그대로 쓴다.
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
