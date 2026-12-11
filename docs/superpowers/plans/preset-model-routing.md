# 프리셋 단계별 모델 배정 실험 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Codex 호출은 가드 규칙상 메인 세션이 한 줄짜리 plain 명령으로만 부를 수 있어 서브에이전트에 맡기지 않는다.

**Goal:** Sol만(그냥 묻기 · 프리셋)과 Sol + Terra 프리셋의 크레딧 · 점수를 같은 과제로 비교해 이기는 배정을 찾는다.

**Architecture:** 앞선 비교 도구(세션 임시 폴더 `eval/`)를 재사용한다. 단계 지시문은 앱의 `reviewedRunMd`로 만들고(`tools/stage.ts`), 단계마다 `codex exec -m <모델>`로 새 대화를 연다. 앱 코드는 바꾸지 않는다.

**Tech Stack:** Node 25, esbuild(apps/server), Codex CLI `codex exec --json`.

**Spec:** `docs/superpowers/specs/preset-model-routing.md`

## Global Constraints

- 모델 이름: `gpt-6.2-sol`, `gpt-6.1-terra`. Luna는 쓰지 않는다.
- 생각 세기 `-c model_reasoning_effort="medium"`, 웹 검색 끔, `--ignore-user-config`, `--skip-git-repo-check`.
- 요율(100만 토큰당 크레딧, 입력/캐시/출력): Sol 50 / 2.5 / 250, Terra 25 / 1.25 / 125.
- 동시 실행 3개 이하. 다음 단계는 앞 단계 출력에 `"turn.completed"`가 있을 때만 넘긴다.
- 429 · `turn.failed` · usage limit이 난 실행은 버리고 작업 폴더를 원본으로 되돌린 뒤 다시 돈다.
- 시작 시각: 2026-12-15까지 막힌 한도는 Astra 쪽이라, Sol · Terra로 2026-12-11에 바로 돌았다. 결과는 스펙의 "결과" 절.
- 이 세션이 만든 임시 파일만 지우거나 덮는다.

## Review Focus

- 앞 단계 출력이 비었는데 다음 단계를 만든 경우: `stage.mjs`가 빈 앞 결과면 멈춰야 한다(지난번 실수).
- 한 단계만 429로 느려진 실행: 걸린 시간에서 빼고, 크레딧은 그대로 센다.
- 조건 C에서 쓰기 단계 모델이 Sol로 잘못 들어간 경우: 출력 JSONL이나 세션 파일의 모델 이름으로 확인한다.
- lecture 블라인드 채점에서 조건이 드러나는 파일 이름: A~I 같은 무작위 이름으로 바꾼다.
- 크레딧 계산에서 캐시 토큰을 입력에서 빼지 않는 경우: 비캐시 입력 = input − cached.

---

### Task 1: 실험 도구에 모델 배정과 크레딧 계산 넣기

**Files:**

- Modify: `eval/tools/stage.ts` (세션 임시 폴더 `/private/tmp/claude-501/s/415162423352/scratchpad/eval`)
- Modify: `eval/tools/stats.mjs`

**Interfaces:**

- Produces: `node stage.mjs <task> <cond> <rep> <at>` → `runs/<task>-<cond>-<rep>.s<at>.prompt.md`를 쓰고 `"<access> <단계수> <model>"`을 찍는다. 앞 단계 `.last.md`가 비었거나 없으면 오류로 끝난다.
- Produces: `stats.mjs`가 출력 JSON에 `model`(세션 파일의 모델)과 `credits`(모델 요율 적용)를 더한다.
- 배정 규칙(`modelOf`): A는 단계 없음(Sol 한 번). B는 모든 단계 Sol. C는 access가 read이고 제목이 검토가 아닌 단계만 Sol, 나머지(write · 검토)는 Terra. D는 C를 뒤집은 것. 조건별 모델표는 앞 결과를 가짜로 둔 일회용 rep `x`로 찍어 확인한다(따로 스크립트를 두지 않는다).

- [ ] **Step 1:** `stage.ts`에 `cond` 인자를 더하고 모델 배정 함수 `modelOf(cond, stage)`를 넣는다. 빈 앞 결과 검사를 넣는다.
- [ ] **Step 2:** 확인: `node stage.mjs dev C 1 2` → `write 4 gpt-6.1-terra`, `node stage.mjs dev C 1 0` → `read 4 gpt-6.2-sol`. 앞 결과가 없는 `node stage.mjs dev C 1 1` → 0이 아닌 종료 코드.
- [ ] **Step 3:** `stats.mjs`에 요율표와 `credits = (input − cached) × in + cached × cache + output × out` / 1e6을 넣는다.
- [ ] **Step 4:** 확인: 지난 실행 `quick-plain-1`(Astra) 출력에 Astra 요율 200/10/1000을 넣으면 약 8.2 크레딧(27.7k×200 + 173.6k×10 + 0.9k×1000)이 나온다.

### Task 2: 작업 폴더 준비

- [ ] **Step 1:** `runs2/`에 `dev-{A,B,C}-{1,2,3}`, `lecture-{A,B,C}-{1,2,3}`을 `fixtures/`에서 복사하고, A 조건의 프롬프트 파일(과제 글 그대로)을 둔다.
- [ ] **Step 2:** 확인: 폴더 18개, `dev-*/src/inventory.js`가 원본과 같다(`cmp`).

### Task 3: 실행

- [ ] **Step 1:** A 6개(dev · lecture × 3)를 3개씩 실행한다. 명령 모양: `codex exec --skip-git-repo-check --ignore-user-config --json -m gpt-6.2-sol -c model_reasoning_effort="medium" -c web_search="disabled" -c approvals_reviewer="user" -s workspace-write -C <폴더> -o <폴더>.last.md "<프롬프트 파일> 파일을 읽고 그 안의 요청을 처리해 줘."`
- [ ] **Step 2:** B · C의 프리셋 사슬을 3개씩 돌린다. 단계마다 `stage.mjs`가 찍은 모델과 권한(read → `-s read-only`, write → `-s workspace-write`)을 쓴다. 다음 단계로 넘기기 전에 `"turn.completed"`를 확인한다.
- [ ] **Step 3:** 확인: `map.txt`의 모든 실행에 `turn.completed`가 있고, 429 · `turn.failed`가 없다. 한도에 다시 걸리면 거기서 멈추고 남은 목록을 보고한다.

### Task 4: 채점과 리포트

- [ ] **Step 1:** dev 9개를 숨은 시험(`hidden/dev.hidden.test.js`)으로 채점한다.
- [ ] **Step 2:** lecture 9개의 `lesson.md`를 무작위 이름으로 복사해, 조건을 모르는 Sonnet 서브에이전트(읽기 전용)가 `hidden/lecture.rubric.md`로 채점한다.
- [ ] **Step 3:** 조건별 평균 크레딧 · 점수 · 시간 표를 `report/report.md`에 덧붙이고 PDF 명령을 준다.
- [ ] **Step 4:** 판정: C가 A보다 크레딧 평균이 적고 점수 평균이 같거나 높으면 "이김". 지면 배정을 뒤집은 D(계획 Terra · 쓰기 Sol)를 Task 3 · 4로 한 번 더 돈다.
