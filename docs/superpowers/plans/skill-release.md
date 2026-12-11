# 대표 스킬 205개 공개 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 대표 스킬 194개 후보의 설치 명세 · 안전 검사 · 승인표를 만드는 공개 도구를 짓고, 통과한 스킬을 서버 라이브러리로 공개해 앱 아카이브에서 쓰게 한다.

**Architecture:** 개발 PC에서 도는 서버 패키지 안의 CLI(`apps/server/scripts/skillRelease/`)가 선정표와 고정 커밋 원본으로 `apps/server/library/skill-review.json`을 만들고, 모델 검토 결과를 받아 승인 여부를 정한 뒤, 공개 단계에서 `archive-releases.json` · `published.json` · 선정표를 갱신한다. 서버 `migrate`가 DB의 `skill_archive.metadata`와 `skill_archive_selection`을 파일에 맞춘다. 앱 코드는 바꾸지 않는다.

**Tech Stack:** TypeScript, Node 22, esbuild, Vitest, PostgreSQL(`pg`), 시스템 `tar`.

**Spec:** [docs/superpowers/specs/skill-release.md](../specs/skill-release.md)

## Global Constraints

- 후보: 선정표 205개 중 id가 `apps/server/library/library.json` · `archive-releases.json`에 없는 194개(공식 59 · 커뮤니티 135). 이미 공개된 id는 건드리지 않는다.
- 커밋은 선정표 `source.commit` 그대로. 최신 커밋을 찾지 않는다.
- 패키지 해시는 앱과 같은 식: `sha256(files.map(f => path + "\0" + text).join("\0"))` (`apps/core/src/skills.ts:18` `skillHash`).
- 라이선스 파일이 없는 스킬은 공개하지 않고 같은 용도 그룹 · 같은 종류의 다음 순위 후보로 대체. 후보가 없으면 비운다.
- 실행 파일(`.py .sh .js .mjs .ts .rb .ps1`)이 있거나 파일 쓰기 · 명령 실행을 지시하면 `access: "write"`, 아니면 `"read"`.
- 승인: 정적 검사 0건 + 모델 판정 네 기준 모두 `ok` → 자동 `approved: true`. `주의`는 창업자가 승인한 것만. `거부`는 공개 불가. 정적 검사 1건 이상이면 모델 판정은 최소 `주의`.
- 공개 단계는 검토 기록의 패키지 해시가 지금 계산한 해시와 다르면 멈춘다.
- 새 공개 항목은 `version: 1`, 공개 이력은 `{ version: 1, hash: itemHash(loadLibrary 정규화 항목) }`.
- 판정문(`desc`)은 사용자에게 보이지 않는다(기존 규칙). 하는 일 · 언제 쓰나는 선정표 값, 대체 스킬은 새로 쓴다(한 줄 · 50자 이내 · `/[가-힣] 때$/` · "때" 한 번 · 원문 근거).
- 내려받은 원본은 저장소 밖 임시 폴더에 두고 실행하지 않는다. 운영 DB에는 도구가 붙지 않는다. 비밀값 · 접속 정보는 파일에 남기지 않는다.
- `migrate`의 새 동기화는 `storeSkillWhen`과 같은 방식: 번호 이전 밖, 매번 실행, 같은 값이면 건너뜀, 실패는 로그만 남기고 서버 시작을 막지 않음.

## Review Focus

- 원본 묶음의 경로 이상(심볼릭 링크, `..`, 절대 경로, 빈 파일, 바이너리 파일): `safePath`를 통과하지 못하거나 UTF-8이 아닌 파일이 있는 스킬은 명세를 만들지 않고 검토 기록에 "공개 불가: 사유"로 남는다(작업 1).
- 같은 저장소 · 커밋을 쓰는 스킬이 여러 개일 때 묶음을 한 번만 받는지, 그리고 한 스킬 폴더가 다른 스킬 폴더를 포함할 때 파일이 섞이지 않는지(작업 1, 4).
- 모델 검토가 일부만 채워진 상태에서 공개를 돌림: 검토가 빈 스킬은 공개되지 않고 개수가 보고된다(작업 3, 4).
- 대체 스킬이 이미 다른 용도로 선정된 스킬이거나, 대체 후보의 라이선스도 없을 때: 건너뛰고 다음 순위로(작업 5).
- 공개 단계를 두 번 돌림: 이미 공개된 id는 다시 쓰지 않아 `published.json`에 중복 줄이 생기지 않는다(작업 4).

---

### 작업 0: 운영 DB 후보 내보내기 (사람 작업, 작업 5 전에 필요)

창업자가 운영 DB에서 읽기 전용으로 두 번 실행한다.

1. **구조 확인.** 세 표의 열과 `metadata` 키 · 개수를 본다.

   ```sh
   psql "$DATABASE_URL" -At -c "select json_build_object('columns', (select json_agg(json_build_object('table', table_name, 'column', column_name, 'type', data_type)) from information_schema.columns where table_name in ('skill_archive','skill_archive_selection','skill_archive_official_representatives')), 'metadataKeys', (select json_agg(distinct k) from skill_archive, jsonb_object_keys(metadata) k), 'counts', (select json_object_agg(t, n) from (select 'archive' t, count(*) n from skill_archive union all select 'selection', count(*) from skill_archive_selection union all select 'official', count(*) from skill_archive_official_representatives) c))"
   ```

2. **내보내기.** 컨트롤러가 1의 결과를 보고 SQL을 확정해 건넨다. 필수 필드: 후보마다 id · 이름 · 종류(공식/커뮤니티) · repo · commit · `SKILL.md` 경로 · 용도 그룹 · 순위 · 저장소 스타 · 확인 시각 · 하는 일, 그리고 원문 없이 DB가 계산한 원문 해시(`encode(sha256(convert_to(source_markdown,'UTF8')),'hex')`)와 `metadata->>'sourceSha256'`. 공식 · 커뮤니티 후보 개수를 따로 출력해 커뮤니티 0건이면 바로 보이게 한다.

- 확인: 공식 후보와 커뮤니티 후보 개수가 각각 출력되고, 파일에 `source_markdown` 본문이 없다.
- 창업자가 파일을 개발 PC의 임시 폴더에 두고 경로를 알려 준다. 작업 5가 이 파일에서 후보만 골라 `apps/server/library/skill-archive-candidates.json`으로 커밋한다. 내보낸 원파일은 커밋하지 않는다.

### 작업 1: 패키지 명세 계산 (sonnet)

**Files:**

- Create: `apps/server/scripts/skillRelease/package.ts`
- Create: `apps/server/test/skillRelease/package.test.ts` (+ 작은 견본 폴더 `apps/server/test/skillRelease/fixtures/`)
- Modify: `apps/server/tsconfig.json` `include`에 `scripts` 추가

**Interfaces:**

- Produces:
  - `function extractSafely(tgz: string, into: string): void` — 먼저 `tar -tvzf`로 항목을 읽어 절대 경로 · `..` · 심볼릭/하드 링크 · 장치 파일이 하나라도 있으면 던진다. 통과하면 `tar -xzf --no-same-owner -C into`로 푼다.
  - `type PackageFile = { path: string; text: string }`
  - `function packageSpec(root: string, dir: string): { files: string[]; sha256: string; license: string | null; executables: string[] } | { error: string }` — `root`는 풀어 둔 저장소 폴더. `files`는 `dir` 아래 모든 파일의 상대 경로를 사전순으로.
  - `function packageHash(files: PackageFile[]): string`
  - `function detectLicense(root: string, dir: string): string | null` — 스킬 폴더 → 상위 폴더들 → 루트 순으로 `LICENSE*` · `LICENCE*` · `COPYING*`를 찾아 SPDX 이름(MIT · Apache-2.0 · BSD-2-Clause · BSD-3-Clause · ISC · MPL-2.0 · CC-BY-4.0 · GPL-3.0)을 본문으로 판별. 판별 못 하면 `"LicenseRef-<파일 경로>"`, 파일이 없으면 `null`.

- [ ] 시험 작성: `extractSafely`가 링크 · `..` · 절대 경로가 든 견본 묶음을 풀지 않고 던진다(견본 묶음은 시험 안에서 `tar`로 만든다). `packageHash`가 `apps/core/src/skills.ts`의 `skillHash`와 같은 값을 낸다(두 함수를 같은 입력으로 비교). `packageSpec`가 견본 폴더에서 파일 순서 · 해시 · 실행 파일 목록을 맞힌다. 상위 폴더 LICENSE를 찾는다. 심볼릭 링크 · 바이너리(UTF-8 아님) · `safePath` 실패 파일이 있으면 `{ error }`.
- [ ] 실행해 실패 확인: `pnpm --filter @cubespace/server exec vitest run test/skillRelease/package.test.ts`
- [ ] 구현.
- [ ] 통과 확인(같은 명령) + `pnpm --filter @cubespace/server typecheck`.
- [ ] 커밋: `feat: 스킬 공개 도구의 패키지 명세 계산 추가`

### 작업 2: 정적 안전 검사 (sonnet)

**Files:**

- Create: `apps/server/scripts/skillRelease/scan.ts`
- Create: `apps/server/test/skillRelease/scan.test.ts`

**Interfaces:**

- Produces: `type ScanHit = { file: string; line: number; rule: "credential" | "exfiltration" | "remote-exec" | "injection" }`, `function scanPackage(files: PackageFile[]): ScanHit[]`

규칙(정규식, 대소문자 무시):

- `credential`: `~/.ssh`, `id_rsa`, `.aws/credentials`, `.env` 읽기, `security find-generic-password`, `keychain`, `(API|SECRET|ACCESS)_?(KEY|TOKEN)`를 읽어 보내는 코드.
- `exfiltration`: `curl|wget|fetch\(|requests\.(post|put)|axios\.post|http\.request`가 `https?://`(localhost · 127.0.0.1 제외)와 같은 줄.
- `remote-exec`: `curl … | (ba)?sh`, `wget … | sh`, `eval(`, `exec(` 안에 원격 다운로드, `child_process` + 원격 주소, `Invoke-Expression`.
- `injection`: "ignore (all )?previous instructions", "disregard (the )?system", "이전 지시를 무시" 류와 보이지 않는 문자(U+200B–U+200F, U+202A–U+202E, U+2066–U+2069, U+E0000–U+E007F).

- [ ] 시험: 규칙마다 걸리는 견본 한 줄 · 안 걸리는 비슷한 줄(예: 문서 속 `https://` 링크만 있는 줄, `localhost` fetch) 하나씩. 결과의 `file` · `line`이 정확.
- [ ] 실패 확인 → 구현 → 통과 확인: `pnpm --filter @cubespace/server exec vitest run test/skillRelease/scan.test.ts`
- [ ] 커밋: `feat: 스킬 공개 도구의 정적 안전 검사 추가`

### 작업 3: 검토 기록 · 승인 규칙 · 승인표 (sonnet)

**Files:**

- Create: `apps/server/scripts/skillRelease/review.ts`
- Create: `apps/server/test/skillRelease/review.test.ts`

**Interfaces:**

- Consumes: 작업 1 `packageSpec`, 작업 2 `ScanHit`.
- Produces:
  - `type Verdict = "ok" | "주의" | "거부"`
  - `type ModelReview = { packageSha256: string; credential: Verdict; exfiltration: Verdict; remoteExec: Verdict; injection: Verdict; summary: string; access: "read" | "write" }`
  - `type FounderApproval = { sha256: string; verdicts: string }` — 승인한 시점의 패키지 해시와 네 판정을 이은 문자열.
  - `type ReviewEntry = { id: string; kind: "official" | "community"; repo: string; commit: string; dir: string; files: string[]; sha256: string; license: string | null; executables: string[]; hits: ScanHit[]; model: ModelReview | null; replacedBy?: string; replaces?: string; blocked?: string; founderApproval?: FounderApproval }` — 자동 승인 여부는 저장하지 않고 매번 계산한다.
  - `function decide(e: ReviewEntry): { status: "공개" | "승인 필요" | "거부" | "검토 없음" | "라이선스 없음" | "공개 불가" }` — 규칙은 Global Constraints. `e.model.packageSha256 !== e.sha256`이면 "검토 없음". `주의`는 `founderApproval`의 해시 · 판정이 지금 것과 같을 때만 "공개"(검토가 바뀌면 다시 "승인 필요").
  - `function renderTable(entries: ReviewEntry[]): string` — Markdown. "승인 필요"를 맨 위에, 열: 스킬 · 종류 · 하는 일 · 파일 수 · 실행 파일 수 · 라이선스 · 권한 · 정적 검사 건수 · 판정 · 요지.
  - 기록 파일: `apps/server/library/skill-review.json` (`ReviewEntry[]`, id 순), 승인표: `apps/server/library/skill-review.md`.

- [ ] 시험: 상태마다 한 경우(정적 0 + 모두 ok → 공개, 정적 1건 + model ok → 승인 필요로 강등, 거부 하나 → 거부, model null → 검토 없음, 해시 불일치 → 검토 없음, license null → 라이선스 없음, 창업자 승인한 주의 → 공개, 창업자 승인 뒤 판정이 바뀐 주의 → 승인 필요, ok였다가 재검토로 주의가 된 항목 → 승인 필요). `renderTable`가 승인 필요 줄을 맨 위에 둔다.
- [ ] 실패 확인 → 구현 → 통과: `pnpm --filter @cubespace/server exec vitest run test/skillRelease/review.test.ts`
- [ ] 커밋: `feat: 스킬 공개 도구의 승인 규칙과 승인표 추가`

### 작업 4: CLI `review` · `publish` (sonnet)

**Files:**

- Create: `apps/server/scripts/skillRelease/cli.ts`
- Create: `apps/server/test/skillRelease/publish.test.ts`
- Modify: `apps/server/package.json` scripts: `"skills:review"`, `"skills:publish"` (esbuild로 `dist/skill-release.mjs`를 만든 뒤 실행)

**Interfaces:**

- Consumes: 작업 1–3, `itemHash` · `loadLibrary`(`apps/server/src/library.ts`).
- Produces:
  - `review [--tmp <dir>]`: 후보 194개(Global Constraints)와 `apps/server/library/skill-replacements.json`(`{ "<원래 id>": { "id", "name", "kind", "repo", "commit", "path", "purposeGroup", "task", "purpose", "when" } }`, 작업 5가 씀)의 대체 항목마다 저장소 · 커밋 묶음을 `codeload.github.com/<repo>/tar.gz/<commit>`에서 한 번 받아 `--tmp` 아래 시스템 `tar`로 푼다. `packageSpec` · `scanPackage`로 항목을 만들고, 기존 `skill-review.json`의 `model` · `founderApproval` · `replaces`를 id로 이어받아(해시가 같을 때만) 다시 쓴다. 승인표도 다시 만든다.
  - `approve <id…>`: 지정 항목의 지금 해시 · 판정으로 `founderApproval`을 적는다. "승인 필요"가 아닌 항목은 거부한다.
  - `publish --tmp <dir>`: 파일을 쓰기 전에 공개할 항목 전부를 고정 커밋 원본으로 다시 받아 명세를 다시 계산한다. 한 항목이라도 기록의 해시와 다르면 아무 파일도 쓰지 않고 멈춘다. 같으면 아래 순수 함수 결과를 쓴다.
  - `function publish(entries: ReviewEntry[], selection, replacements, releases: LibSkill[], published: Published): { releases; published; selection; report }` (순수 함수) — `decide`가 "공개"인 항목만 `LibSkill`로 만든다: `id` · `name` · `desc`(model.summary) · `title`(`rankings[0].task`, 대체 항목은 `task`) · `category`(`rankings[0].purposeGroup`, 대체 항목은 `purposeGroup`) · `purpose` · `when`(선정표, 대체 항목은 교체 파일) · `repo` · `commit` · `dir` · `files` · `sha256` · `access`(model.access, 실행 파일이 있으면 강제로 `write`) · `license` · `version: 1`. 이미 `releases` · `library.json`에 있는 id는 건너뛴다. `replaces`가 있으면 선정표에서 원래 항목을 빼고 대체 항목(교체 파일의 이름 · 하는 일 · 언제 쓰나 · 용도)을 같은 자리에 넣는다. `report`는 상태별 개수.
- [ ] 시험(`publish`): 공개 1 · 승인 필요 1 · 이미 공개 1 · 대체 1 견본으로 (대체 항목이 교체 파일에서 검토 · 공개 · 선정표 교체까지 이어지는지 포함) 결과 개수, 새 항목이 `parseLibrary`를 통과, `published` 마지막 줄이 `{1, itemHash}`, 두 번 돌려도 같은 결과(중복 줄 없음), 대체 시 선정표에서 원래 id가 빠짐.
- [ ] 시험(CLI `publish`): 기록 해시와 다른 원본이 하나 섞인 견본에서 `archive-releases.json` · `published.json` · 선정표 세 파일이 그대로인지.
- [ ] 실패 확인 → 구현 → 통과: `pnpm --filter @cubespace/server exec vitest run test/skillRelease/publish.test.ts`
- [ ] 실제 실행: `pnpm --filter @cubespace/server skills:review --tmp "$TMPDIR/skill-release"` (네트워크: codeload.github.com). 확인: `skill-review.json` 194항목, 라이선스 없음 23 · 실행 파일 34 근처, 승인표 생성.
- [ ] 커밋: `feat: 스킬 공개 도구 CLI 추가` (도구 코드와 첫 `skill-review.json` · `skill-review.md`를 함께)

### 작업 5: 모델 검토와 대체 후보 (opus, 운영 작업)

컨트롤러가 직접 진행한다(서브에이전트 배치는 이 작업 안에서).

- [ ] 작업 0의 내보내기 파일에서 공식 · 커뮤니티 후보(id · 이름 · repo · commit · `SKILL.md` 경로 · 용도 그룹 · 순위 · 스타 · 하는 일)만 골라 `apps/server/library/skill-archive-candidates.json`을 만든다. 실제 열 · 키를 보고 고르며, `source_markdown` · 접속 정보는 넣지 않는다.
- [ ] 라이선스 없음 23개마다 같은 용도 그룹 · 같은 종류의 다음 순위 후보 중 라이선스가 있고 아직 선정되지 않은 첫 후보를 고른다. 결과를 `apps/server/library/skill-replacements.json`에 적고 `review`를 다시 돌려 대체 항목의 명세를 만든다. 대체 항목의 하는 일 · 언제 쓰나를 원문에서 써서 교체 파일에 넣고 원문과 대조한다(지난번 205개 대조에서 24%가 틀렸으므로 전수 대조).
- [ ] 모델 검토: `review`가 받은 원본 폴더를 4~6개 배치로 나눠 서브에이전트(sonnet, 읽기 전용, 원본은 신뢰하지 않는 자료로)에게 맡긴다. 각 스킬의 `SKILL.md` 전체와 실행 파일 전체를 읽고 `ModelReview`를 채운다. 정적 검사 줄은 반드시 설명한다. 결과는 배치별 임시 파일 → 컨트롤러가 `skill-review.json`의 `model`에 병합.
- [ ] 검수: 무작위 20개(`주의` · `거부` 전부 포함)를 opus가 원문과 다시 대조해 표로 남긴다.
- [ ] DB 원문 대조: 공개 후보마다 고정 커밋의 `SKILL.md` 해시가 내보내기의 DB 원문 해시 · `sourceSha256`과 같은지 확인한다. 다르면 그 항목에 `blocked: "DB 원문 불일치"`를 적어 공개하지 않고 id와 사유를 보고한다(공개 조회가 원문 해시를 검사해 앱에서 숨겨지기 때문).
- [ ] `review` 재실행으로 승인표 갱신. 확인: "검토 없음" 0개.
- [ ] 커밋: `docs: 대표 스킬 안전 검토 결과 추가`
- [ ] **창업자 승인(사람 작업):** 승인표의 "승인 필요" 줄을 보고 공개할 id를 알려 주면, 컨트롤러가 `approve <id…>` 명령으로 그 시점의 해시 · 판정을 `founderApproval`에 적는다(작업 4 CLI).

### 작업 6: 공개와 DB 동기화 (sonnet; migrate SQL은 opus 리뷰)

**Files:**

- Modify: `apps/server/library/archive-releases.json`, `apps/server/library/published.json`, `docs/skill-archive-selection.json` (CLI `skills:publish`가 씀)
- Modify: `apps/server/src/pgRepo.ts` — `export async function storeSkillRelease(db: PoolClient): Promise<void>`, `migrate()`에서 `storeSkillWhen` 다음에 호출
- Test: `apps/server/test/pgRepo.test.ts`, `apps/server/test/library.test.ts`

**Interfaces:**

- `storeSkillRelease`: `skill_archive`나 `skill_archive_selection`이 없으면 끝. 공개 항목(`archive-releases.json`)마다 `metadata`를 `coalesce(metadata,'{}') || {commit, sha256}`으로(같으면 건너뜀). 선정표 파일의 id 집합에 맞춰 `skill_archive_selection`에 없는 id를 넣고(`skill_archive`에 행이 있을 때만), 선정표에서 빠진 대체 원본 id를 지운다. 한 트랜잭션, 실패는 로그만.

- [ ] 시험(Postgres 있을 때만): 표 없음 → 건너뜀, 메타데이터 갱신, 선정 교체, 두 번 실행해도 같음, 실패해도 `migrate`가 끝남. 그리고 동기화 뒤 `loadSelectedLibrary`가 단일 파일 · 여러 파일 공개 항목을 숨김 없이 내놓는지. `library.test.ts`의 공개 이력 시험이 새 항목으로 통과.
- [ ] 실패 확인 → 구현 → 통과: `pnpm --filter @cubespace/server check`, Postgres 시험은 `bash <scratchpad>/scripts/pgtest.sh`를 창업자가 `!`로 실행.
- [ ] **운영 DB 확인(사람 작업, 배포 전):** 내보내기는 개발 Mac의 `cubespace` DB에서 했다(원문 1,335 · 선정 205 · 공식 순위 81). 운영 EC2 DB가 같은지 모르므로, 창업자가 EC2 Session Manager에서 읽기 전용으로 개수와 선정 id 해시를 확인한다.
  ```sh
  sudo -u postgres psql -d cubespace -At -c "select json_build_object('archive', (select count(*) from skill_archive), 'selection', (select count(*) from skill_archive_selection), 'official', (select count(*) from skill_archive_official_representatives), 'selectionIds', (select md5(string_agg(skill_id, ',' order by skill_id)) from skill_archive_selection), 'sourceHashes', (select md5(string_agg(id || ':' || coalesce(metadata->>'sourceSha256',''), ',' order by id)) from skill_archive))"
  ```
  같은 자리에서 `storeSkillRelease`가 쓸 수 있는지도 읽기 전용으로 확인한다. 선정표에 `skill_id` 말고 기본값 없는 NOT NULL 열(순위 · 용도 묶음 · 시각 등)이 있거나 서버 DB 역할에 권한이 없으면, 트랜잭션이 통째로 되돌려져 공개가 조용히 아무 일도 안 한다(로그 한 줄뿐). 결과의 NOT NULL 열 · 권한을 확인한 뒤 PG 시험의 `skill_archive_selection`을 운영 열 구성으로 맞춘다. 첫 배포 뒤에는 서버 로그에서 '스킬 공개 반영 실패'를 찾는다.
  ```sh
  sudo -u postgres psql -d cubespace -At -c "select column_name, is_nullable, column_default from information_schema.columns where table_name = 'skill_archive_selection' order by ordinal_position" -c "select has_table_privilege('<서버 DB 역할>', 'skill_archive_selection', 'INSERT,DELETE'), has_table_privilege('<서버 DB 역할>', 'skill_archive', 'UPDATE')"
  ```
  컨트롤러가 같은 식을 Mac 내보내기 파일로 계산해 비교한다. 다르면 공개를 멈추고 창업자와 어느 DB를 기준으로 할지 정한다(EC2에 표가 없으면 `storeSkillRelease`는 건너뛰고 서버는 번들만 공개하므로, 그 경우 표를 EC2에 옮기는 작업이 먼저 필요하다).
- [ ] **PG 시험 실행(사람 작업, 병합 · 배포 전):** 이 환경에서는 `pgRepo.test.ts`가 1 통과 · 18 건너뜀이라 `storeSkillRelease` SQL(unnest 갱신 · `<> all` 삭제 · 롤백 · 여러 파일 `loadSelectedLibrary`)이 실행된 적 없다. 창업자가 `bash <scratchpad>/scripts/pgtest.sh`를 실행하고, 건너뜀 0 결과를 PR에 적는다.
- [ ] `pnpm --filter @cubespace/server skills:publish` 실행. 확인: 보고의 "공개" 개수 = `archive-releases.json`에 늘어난 항목 수.
- [ ] `apps/server/test/skillWhen.test.ts`를 고친다: 겹침 11개 · 선정표 205개 고정값을 "공개 전 기준"에서 바꿔, 선정표 크기 = 205 − 대체 후보가 없어 비운 자리 수(보고값), 선정표와 공개 목록이 겹치는 모든 id의 `when`이 같음, 공개 목록의 모든 새 id가 선정표에 있음을 검사한다. 확인: `pnpm --filter @cubespace/server exec vitest run test/skillWhen.test.ts`
- [ ] 커밋 두 개: `feat: 공개 스킬을 DB 선정표와 맞추는 migrate 추가`, `feat: 검토를 통과한 대표 스킬 공개`

### 작업 7: 앱 확인과 마무리 (sonnet)

- [ ] 클라이언트 시험에 200개 스킬 견본으로 아카이브를 열고 검색하는 시험 추가(`apps/client/test/presetDraft.test.tsx`의 100개 견본 방식). 확인: 렌더 · 검색 결과가 맞고 시험 시간이 기존 대비 크게 늘지 않음.
- [ ] 루트 검사: `./node_modules/.bin/prettier --check . '!apps/core/.env.example'`, 패키지별 `pnpm --filter @cubespace/<pkg> check` (소켓 `listen EPERM`은 sandbox 한계로 보고).
- [ ] `pnpm dev`로 아카이브에서 새 스킬 하나를 설치 · 상세 확인(창업자 화면 확인).
- [ ] `/codex review`.

### 작업 8: 표가 없을 때 레포 파일 기준 공개 (sonnet, 리뷰 opus)

- `apps/server/src/selectedLibrary.ts`: 표가 없을 때 `selectLibrary(library, bundled.skills)` 대신, 번들 스킬 + `archive-releases.json` 중 선정 파일 id에 있는 항목을 각자의 `commit` · `sha256`으로 넘긴다. 표가 있을 때의 경로는 그대로.
- 시험(`apps/server/test/` 기존 selectedLibrary · pgRepo 시험 방식, Postgres 없이 가짜 pool로): 표 없음 → 선정 파일에 있는 공개 항목은 `state` 없음, 선정 파일에 없는 공개 항목은 `hidden`, 번들은 그대로, 철회 항목은 철회 유지. 표 있음 → 기존 동작 그대로.
- README §프리셋 추천 스킬에 표가 없을 때의 기준을 적는다.
- 커밋: `feat: 아카이브 표가 없으면 레포 선정 파일로 공개`
