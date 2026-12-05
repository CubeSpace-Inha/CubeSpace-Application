# 클라우드 백엔드 설계: 계획 API · 구성 배포 · 피드백 기록

상태: 승인됨(2026-12-05, 호스팅 EC2).

## 1. 왜

- 스킬 · 프롬프트 같은 AI 구성은 사용자 PC에서 고치고 업데이트하기 어렵다. 백엔드에 두고, 사용자는 연결만 하면 최신 구성을 쓴다.
- 계획 만들기는 우리 API가 한다(계획 프롬프트는 서버에만 있다). 그 계획으로 하는 작업은 사용자 PC의 에이전트(Claude Code · Codex)가 한다.
- 사용자가 스킬에 만족했는지, 버그 · 충돌이 있었는지를 기록해 두고, 나중에 계획 프롬프트를 고치는 데 쓴다.

## 2. 목표 · 비목표 · 반목표

목표

1. core가 백엔드에서 스킬 · 프롬프트 목록(이하 라이브러리)을 받아 `snapshot.profiles`에 넣는다. 끊겨도 마지막으로 받은 것으로 돈다.
2. AI 화면의 "맡길 일"로 계획을 요청하면 작업 구체화(범위 · 완료 기준 · 제외) · 단계 · 추천 스킬 · 프롬프트를 받는다.
3. 사용자가 스킬별 만족 · 버그 · 충돌을 보고하면 계획 id · 계획 프롬프트 버전 · 스킬 버전과 함께 기록한다.
4. 동의한 설치에 한해 계획 요청문과 만든 계획을 저장한다.

비목표(이번에 하지 않는다)

- 로그인 · 계정. 설치마다 고유 키만 준다.
- 계획 프롬프트 자동 개선. 이번에는 기록만 하고, 개선은 사람이 기록을 보고 한다.
- 에이전트 실제 실행. 지금도 가짜(`useAiRun.ts`)이고 별도 작업이다.
- 프로젝트 · 에이전트 등록(PC에서 감지하거나 추가하는 화면). 실제 앱에서는 지금처럼 비어 있고, 개발 · 테스트는 견본을 쓴다.
- 배포. 이번 작업은 로컬에서 서버가 돌고 `pnpm check`가 통과하는 데까지다. 배포는 업체 승인 뒤 Sungwo가 한다.
- 사용자 개인 AI(PC의 Claude Code · Codex, 개인 키)로 계획 만들기. 모델이 사용자마다 달라 프롬프트 버전끼리 비교가 흐려지고 계획 프롬프트가 PC로 내려가서 뺐다(2026-12-05 결정). 나중에 선택지로 더해도 서버 · 라이브러리 코드는 그대로 쓴다.
- 작업 중 충돌 자동 감지. 이번에는 사용자가 신고한다.
- 여러 PC에서 구성 이어 쓰기, 사용자가 스킬을 올리거나 고치기. 라이브러리 원본은 우리 팀이 관리한다.

반목표(돌아가더라도 이러면 실패)

- 동의하지 않은 설치의 요청문 · 계획 본문이 우리 서버에 남는다.
- 작업 대화 · 코드 · 파일 경로가 서버로 간다.
- LLM API 키나 설치 키가 화면(renderer)에 보인다.
- 백엔드가 죽었을 때 창 배치 같은 기존 기능까지 멈춘다.

## 3. 지금 상태(코드 근거)

- core에는 네트워크도 파일 저장도 없다. 상태는 `apps/core/src/store.ts`의 메모리에만 있다.
- `profiles`는 빈 배열로 시작하고 `seed.ts`도 채우지 않는다. 실제 앱에서 구성 목록은 지금 비어 있고 견본(`renderer/dev/fixtures.ts`)에만 있다. 라이브러리가 첫 실제 출처가 된다.
- AI 실행은 화면이 1.5초마다 단계를 넘기는 가짜다(`screens/ai/useAiRun.ts`). 단계는 `model/ai.ts`의 `pipeline()`이 에이전트 수로 정한다.
- 작업 구체화(`BriefTool`, `Brief = { scope, done, exclude }`)는 사람이 직접 쓴다. 추천 배정(`recommend`, `recommendIds`)은 로컬 규칙이다.
- client main → core 호출은 10초가 지나면 실패한다(`coreClient.ts`의 `request("call", …, 10_000)`).
- 키는 core에만 둔다(CONTRIBUTING). 메시지 형식은 `packages/protocol/src`에만 정의한다(CLAUDE.md).

## 4. 접근

1. 레포 안 TS 서버 `apps/server`(선택): protocol 타입을 같이 쓰고 계획 프롬프트를 레포에서 버전 관리 · 테스트한다. 배포 · DB 연결은 직접 챙긴다.
2. 관리형 백엔드 서비스(BaaS): 로그인 · DB가 바로 생긴다. 계획 코드가 그 서비스 방식에 묶이고 레포 검사 밖으로 나갈 수 있다.
3. 서버리스 함수 + 파일 배포: 가장 싸고 단순하다. 동의한 요청 · 계획을 모아 버전별로 비교하기 불편해 결국 DB가 필요하다.

1을 골랐다. 이 백엔드의 핵심은 계획 프롬프트를 계속 고쳐 나가는 일이라, 그 코드가 우리 레포에서 테스트 · 버전 관리되는 게 가장 중요하다. 로그인을 빼면서 2의 큰 장점(로그인 내장)도 사라졌다.

## 5. 구조

```
renderer ─ preload ─ main ─ core ─┬─ pipe ── win-driver · pad-sim   (지금 그대로)
                                  └─ HTTPS ─ apps/server ─┬─ Postgres
                                                          └─ LLM API
```

화면은 지금처럼 core에만 말한다. 백엔드와 말하는 것은 core의 새 모듈 `cloudLink` 하나다(`padLink` · `winLink`와 같은 자리).

### 5.1 설치 키(사용자가 정함: 로그인 없음)

- core가 처음 백엔드에 붙을 때 `POST /installs`로 무작위 키를 받는다. 서버는 키의 해시만 저장한다.
- 이후 모든 요청에 `Authorization: Bearer <키>`를 붙인다. 키는 core의 저장 파일에만 두고 snapshot에 넣지 않는다.
- 키는 받은 서버 주소와 함께 저장하고, 주소가 바뀌면 버리고 동의도 꺼짐으로 돌린다. 서버 주소는 https만 받는다(개발용 루프백 http는 예외). 요청은 리디렉션을 따라가지 않는다.
- PC를 바꾸거나 저장 파일이 지워지면 새 설치로 본다. 이전 기록 · 동의는 따라오지 않는다. 이번에는 이걸 받아들인다.
- 남용 위험: 로그인이 없어 키를 계속 새로 받아 LLM을 부를 수 있다. 막는 장치는 세 가지다. 키 발급은 IP당 제한, 계획 요청은 키당 제한, 서버 전체 하루 LLM 비용 상한. 숫자는 7장 열린 질문.

### 5.2 core 저장(새로 생김)

- client가 core를 띄울 때 `--data <userData 경로>`를 넘긴다(`--win` · `--pad`와 같은 방식).
- 파일 셋: `install.json`(키 · 동의), `library.json`(마지막으로 받은 라이브러리와 버전), `outbox.json`(아직 못 보낸 피드백).
- 서버 주소는 환경 변수 `CUBESPACE_CLOUD_URL`로 받는다(client가 core를 띄울 때 환경을 그대로 넘긴다). 없으면 `cloudLink`는 꺼지고 앱은 지금처럼 돈다. 개발 중에는 로컬 서버 주소를 쓴다. 설치본에 넣을 주소는 패키징 때 정한다.

### 5.3 라이브러리 배포

- 라이브러리 원본은 레포 안 파일이다(`apps/server/library/`). 팀이 PR로 고치고 배포하면 바뀐다. 관리 화면은 만들지 않는다.
- 항목은 지금 `Profile` 모양(kind `prompt` · `skill` · `mcp`)에 `version`을 더한다. id는 버전이 바뀌어도 같다. 그래야 큐브에 배정된 구성(`Cube.ai`, `aiChoices`)이 업데이트 뒤에도 이어진다.
- core는 시작할 때와 일정 간격으로 `GET /library`를 부르고, 바뀌었으면 저장 후 `profiles`에 합친다. 끊기면 `library.json`으로 돈다.
- 라이브러리에서 빠진 항목이 큐브에 배정돼 있으면 지금 규칙대로 건너뛴다(`model/aiAdv.ts`: "없는 구성은 건너뛴다").

### 5.4 계획 API

- 화면 API에 계획 요청을 더한다. LLM이 10초를 넘길 수 있어서, 호출은 바로 끝나고 결과는 snapshot으로 온다(`CubeSpaceApi` 주석의 "결과는 onSnapshot으로 다시 온다" 규칙 그대로).
  - `requestPlan(goal, effort): Promise<void>`
  - `snapshot.plan`: `null | { status: "making" } | { status: "ready", plan } | { status: "failed", reason }`
- 서버로 보내는 것: 맡길 일 문장, 꼼꼼함, snapshot에 있는 에이전트의 종류 · 역할(provider · role). 에이전트가 없으면 빈 목록을 보내고, 서버는 역할 이름("구현 담당")으로 계획을 쓴다. 프로젝트 경로와 이름은 보내지 않는다.
- 서버는 계획 프롬프트 vN + 라이브러리 목록 + 입력으로 LLM을 부르고 이 모양을 돌려준다.
  - `Plan = { id, promptVersion, brief: { scope, done, exclude }, steps: [단계, 담당][], picks: 라이브러리 id[] }`
  - `steps`는 지금 `pipeline()`과 같은 모양이다: `[단계 이름, 담당 표시 이름]`. 담당은 화면에 보여 줄 글자(에이전트 이름이나 역할 이름)다.
  - `picks`는 라이브러리 항목(prompt · skill · mcp) 후보만 담는다. 프로젝트 · 에이전트 배정은 지금의 `recommend` · `recommendIds`가 계속 한다.
  - `picks`에 라이브러리에 없는 id가 있으면 서버에서 걸러 낸다.
- 계획 프롬프트도 레포 안 파일이고 파일마다 버전이 있다.
- 화면은 받은 `brief`로 작업 구체화 칸을 채우고(사람이 고칠 수 있다), `picks`를 후보로 보여 주고, `pipeline()` 대신 `steps`를 쓴다.
- 화면 API를 고치므로 CLAUDE.md 규칙대로 `protocol/src/api.ts` · `core/src/api.ts` · `client/test/fakeApi.ts` · `preload`의 `METHODS`를 함께 고친다.

### 5.5 피드백(사용자가 정함: 만족 · 버그 · 충돌만)

- 작업이 끝난 진행 카드(`RunCard`)에서 이번에 쓴 라이브러리 항목마다 고른다: 만족 · 불만족 · 버그 · 충돌(충돌이면 어느 항목과). 자유 입력 칸은 두지 않는다. 내용이 섞여 들어오지 않게 하기 위해서다.
- "이번에 쓴 항목"은 작업을 시작할 때 큐브에 배정돼 있던 라이브러리 항목이다. 화면이 시작 순간의 id와 버전을 진행 상태(`AiRun`)에 같이 들고 있다가 보고에 쓴다. 그 사이 라이브러리가 업데이트돼도 실제로 쓴 버전이 기록된다.
- 화면 API `sendFeedback(planId, items)` → core가 제출 id를 붙여 `outbox.json`에 쌓고 `POST /feedback`으로 보낸다. 실패하면 다음 연결 때 같은 id로 다시 보내고, 서버는 같은 id를 한 번만 저장한다. 서버는 항목 id · 충돌 상대가 라이브러리에 있는 id인지 확인한다(id 칸으로 자유 글이 들어오지 않게).
- "이번에 쓴 항목"을 큐브 배정에서 뽑는 이유: 지금 규칙상 스킬을 배정해도 큐브가 AI 모드로 바뀌지 않아, AI 후보 목록(`candProfiles`)으로는 잡히지 않는다.
- 서버 기록: 계획 id, 설치, 항목 id, 항목 버전, 종류, (충돌 상대), 시각. 계획 프롬프트 버전은 계획 id로 찾는다.

### 5.6 동의(사용자가 정함: 동의한 설치만 요청 · 계획 저장)

- 설정 화면에 스위치 하나: "계획 개선에 내 요청과 계획 보내기". 기본은 꺼짐이다.
- core가 `install.json`에 두고 계획 요청마다 `consent`를 함께 보낸다. 서버는 요청 단위로 판단한다.
- 서버 `plans` 저장 규칙
  - 항상: 계획 id, 설치, 계획 프롬프트 버전, 꼼꼼함, `picks`, 시각
  - 동의했을 때만: 맡길 일 문장, `brief`, `steps`
- 동의를 끄면 그 뒤로 저장하지 않는다. 이미 저장한 기록을 지우는 기능은 이번에 없다. 8장 확인 결과 삭제가 필요하면 엔드포인트를 더한다.
- 서버는 요청에 담긴 `consent` 값을 그대로 믿는다. 자기 데이터에 대한 자기 선택이고, 그 설치의 키 없이는 남이 바꿀 수 없다.
- 주의: 동의하지 않아도 맡길 일 문장은 계획을 만들려고 LLM 회사로 간다. 우리 서버에 남지 않을 뿐이다. 설정 화면 문구와 8장 확인 목록에 반영한다.

### 5.7 서버

- `apps/server`: Node 22 · TypeScript, workspace 패키지. 요청 · 응답 타입은 `packages/protocol/src/cloud.ts`(새 파일)에 둔다.
- 엔드포인트 넷: `POST /installs`, `GET /library`, `POST /plans`, `POST /feedback`.
- DB 표 넷: `installs`, `plans`, `feedback`, `usage`(5.1의 제한 횟수).
- LLM은 Claude API를 쓰고 키는 서버 환경 변수에만 둔다(`apps/server/.env`, 기존 `.gitignore`의 `.env` 규칙으로 커밋되지 않는다).
- 처리 코드는 fetch 표준 `Request → Response` 함수로 짜고, 로컬 실행용 Node 어댑터를 둔다. 업체가 함수 방식이든 늘 켜진 서버든 같은 코드가 돈다.
- DB 접근은 저장소 인터페이스 하나 뒤에 둔다. 실제 구현은 Postgres, 테스트용은 메모리 구현이다.
- 테스트는 다른 패키지처럼 Vitest로, LLM은 가짜로, DB는 메모리 구현으로 바꿔 끼워 돌린다. `pnpm check`에 들어가고 Postgres 없이 돈다. 실제 Postgres에 붙는 테스트는 `pnpm check` 밖 별도 명령으로 둔다. CI 설정은 바꾸지 않는다.
- `Profile.version`은 선택 필드다. 라이브러리 항목에만 있고 프로젝트 · 에이전트에는 없다. snapshot이 바뀌므로 `fakeApi` · 견본도 함께 고친다.
- 호스팅 · DB 업체: 5.9.

### 5.8 실패와 경계

- 서버가 안 될 때: 라이브러리는 저장본으로, 계획 요청은 `plan.status = "failed"`와 알림으로, 피드백은 outbox로 버틴다. `cloudLink`의 실패가 패드 · 창 처리를 막지 않는다.
- LLM이 이상한 응답을 줄 때: 서버가 모양을 검사해 실패로 돌려준다.
- 남용: 5.1의 세 제한에 걸리면 서버가 거절하고 화면은 "잠시 뒤 다시"를 보여 준다.

### 5.9 호스팅

업체는 AWS, 서버는 EC2(둘 다 Sungwo가 정함), 지역은 서울(`ap-northeast-2`). 아래는 2026-12-05에 AWS 공식 페이지를 읽은 조사 결과다. "미확인"은 공식 페이지에서 확인하지 못한 것이다.

구성: EC2 인스턴스 하나에 Node 서버와 PostgreSQL을 같이 올린다. 늘 켜진 서버라 아래의 요청 시간 제한 · NAT 비용 함정이 없다. 대가로 OS 업데이트와 DB 백업을 직접 챙긴다. 인스턴스 종류와 서울 가격은 배포 계획에서 공식 가격으로 확인하고 Sungwo가 고른다. (비교로 본 Lightsail은 리눅스 0.5 GB 월 5달러, 서울 가격은 미확인.)

다른 길과 함정

- Lambda 함수 URL: 함수가 끝날 때까지 기다리므로 90초 LLM 호출이 들어간다. `nodejs22.x`를 지원한다. 이 길로 가면 API Gateway를 앞에 두지 않는다.
- API Gateway: HTTP API는 통합 시간 제한이 30초이고 늘릴 수 없다. REST API는 기본 29초다. 계획 요청이 중간에 끊긴다.
- Lambda를 VPC에 넣어 RDS에 붙이면 LLM API로 나가는 길이 막혀 NAT Gateway가 필요하다. 미국 오하이오 기준 시간당 0.045달러(월 약 33달러) + GB당 0.045달러. 서울 가격은 미확인.
- Aurora Serverless v2: 0 ACU까지 줄어 쉬는 동안 용량 비용이 없지만 저장 비용은 나간다. 다시 깨는 데 약 15초(24시간 넘게 쉬었으면 30초 이상) 걸려 연결 재시도가 필요하다. 서울 가격은 미확인.
- 프리 티어(2025년에 바뀜): 새 계정은 크레딧 100달러 + 활동하면 최대 100달러. Free 플랜은 6개월이 지나거나 크레딧을 다 쓰면 끝나고 계정이 닫힌다(데이터는 90일 보관). 서비스를 계속 돌리려면 Paid 플랜이어야 한다.
- LLM 키 보관: Parameter Store 표준 파라미터는 추가 요금 없음, Secrets Manager는 비밀 하나에 월 0.40달러. SecureString의 KMS 비용은 미확인.

설계에 주는 영향: 서버 코드는 요청 처리 함수 + Node 어댑터로 짜므로(5.7) EC2에서는 Node 서버로 돌리고, 나중에 Lambda 함수 URL로 옮겨도 코드가 그대로다. 제한 횟수는 DB에 센다(5.1). 이 결정은 그대로 둔다.

배포 때 필요한 것(구현에는 필요 없다): Paid 플랜 AWS 계정, EC2 인스턴스(종류 · 가격 확인), HTTPS 인증서와 그에 필요한 도메인 여부, 서버에 넣을 LLM 키, DB 백업 방법. 모두 배포 계획에서 공식 문서로 확인한다.

읽은 페이지: docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html, …/lambda-runtimes.html, …/lambda-services.html, …/configuration-response-streaming.html, …/configuration-vpc.html, docs.aws.amazon.com/apigateway/latest/developerguide/http-api-quotas.html, …/api-gateway-execution-service-limits-table.html, docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html, aws.amazon.com/free, aws.amazon.com/rds/postgresql/pricing, docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html, aws.amazon.com/rds/aurora/pricing, aws.amazon.com/vpc/pricing, aws.amazon.com/secrets-manager/pricing, aws.amazon.com/systems-manager/pricing, aws.amazon.com/lightsail/pricing, aws.amazon.com/apprunner/pricing

## 6. 누가 정했나

사용자가 정한 것

- 로그인 없이 설치마다 고유 키
- 호스팅은 AWS EC2, LLM 키는 Sungwo가 서버 환경 변수로 넣음(채팅 · 레포에 두지 않음)
- 계획 만들기는 우리 API, 작업은 사용자 PC
- 수집은 스킬 만족 · 버그 · 충돌만, 작업 대화는 받지 않음
- 동의한 설치만 요청 · 계획 저장
- 기록은 나중에 계획 프롬프트 개선에 씀

설계에서 정한 것(Claude 제안, 고칠 수 있음)

- 레포 안 TS 서버(접근 1)
- 라이브러리 · 계획 프롬프트 원본은 레포 안 파일, 관리 화면 없음
- 계획 결과를 snapshot으로 돌려주는 방식(10초 제한 때문)
- 피드백에 자유 입력 칸 없음, 동의 기본값 꺼짐
- 개선은 사람이 하고 자동 개선은 범위 밖, MVP 단계로 보고 운영은 최소
- 프로젝트 · 에이전트 등록과 배포는 범위 밖, 완료 기준은 로컬 실행 + `pnpm check` 통과
- 서버 주소는 환경 변수, 없으면 클라우드 기능만 꺼짐
- `steps`는 `pipeline()`과 같은 모양, `picks`는 라이브러리 후보만(프로젝트 · 에이전트 배정은 기존 규칙)
- 피드백 항목은 작업 시작 때 배정된 라이브러리 항목과 그 순간의 버전
- 동의를 끄면 앞으로만 저장 안 함(삭제 기능 없음), `consent` 값은 그대로 믿음
- 테스트는 메모리 DB · 가짜 LLM으로 `pnpm check` 안에서, CI 변경 없음

빌더에게 맡기는 것

- HTTP 프레임워크, DB 접근 라이브러리, 마이그레이션 도구
- 계획 프롬프트 v1 내용, LLM 모델 선택(설정값으로 둔다)
- 라이브러리를 다시 받는 간격, 계획 · 피드백 화면의 세부 모양

## 7. 열린 질문(Sungwo)

- 서버 전체 하루 LLM 비용 상한, 키당 계획 요청 제한, IP당 키 발급 제한의 숫자
- EC2 인스턴스 종류(배포 계획에서 서울 가격 확인 뒤)

## 8. 법적 확인 목록(판단 아님, 질문만)

- 설치 키 · IP · 계획 기록이 개인정보에 해당하는가, 수집 고지가 필요한가
- 동의 문구, 동의를 끄면 이미 저장한 요청 · 계획을 지워야 하는가, 보관 기간
- 동의하지 않은 사용자의 요청문도 LLM 회사로 가는 것이 제3자 제공 · 처리 위탁에 해당하는가
- 서버 · DB가 국외에 있을 때 국외 이전 고지가 필요한가
