# 클라우드 서버

라이브러리를 내려주고, Claude로 프리셋 초안을 만들고, 스킬 평가와 공개 스킬별 좋아요를 기록한다. Node 22 이상과 Postgres가 필요하다. 번들 하나(`dist/server.cjs`)로 돈다.

## 환경 변수

| 이름                    | 필수   | 기본값      | 뜻                                                         |
| ----------------------- | ------ | ----------- | ---------------------------------------------------------- |
| `DATABASE_URL`          | 예     |             | Postgres 주소                                              |
| `ANTHROPIC_API_KEY`     | 예     |             | Claude API 키                                              |
| `CLAUDE_MODEL`          | 예     |             | 초안 · 첨삭 · 검토에 쓸 모델 이름                          |
| `IP_SECRET`             | 예     |             | 설치 한도용 IP 해시의 비밀 값(길고 무작위로, 바꾸지 말 것) |
| `PORT`                  | 아니오 | `8787`      | 듣는 포트                                                  |
| `HOST`                  | 아니오 | `127.0.0.1` | 듣는 주소. 앞에 둘 HTTPS 프록시만 붙게 한다                |
| `TRUST_PROXY`           | 아니오 | 꺼짐        | `1`이면 `X-Forwarded-For`의 맨 오른쪽 값을 IP로 쓴다       |
| `INSTALLS_PER_IP_DAY`   | 아니오 | `20`        | IP 하나가 하루에 받을 수 있는 설치 키 수                   |
| `REVISIONS_PER_KEY_DAY` | 아니오 | `100`       | 키 하나의 하루 첨삭 · 검토 합계                            |
| `DRAFTS_PER_KEY_DAY`    | 아니오 | `30`        | 키 하나의 하루 초안 수                                     |
| `LLM_TOKENS_PER_DAY`    | 아니오 | `2000000`   | 서버 전체의 하루 LLM 토큰                                  |

리버스 프록시(HTTPS) 뒤에 두면 `TRUST_PROXY=1`이 꼭 있어야 한다. 없으면 모든 요청이 프록시의 IP로 보여 `INSTALLS_PER_IP_DAY`가 모든 설치를 합친 한도가 된다. `X-Forwarded-For`는 맨 오른쪽 값 하나만 믿으므로 프록시는 꼭 하나만 둔다.

## 로컬 실행

1. Postgres에 빈 DB를 만든다.
2. `apps/server/.env`에 위 변수를 적는다(커밋되지 않는다).
3. `pnpm --filter @cubespace/server build`
4. `node --env-file=apps/server/.env apps/server/dist/server.cjs migrate`
5. 같은 명령에서 `migrate`를 빼고 실행한다.

## 공개 스킬 좋아요

앱은 기존 설치 키로 인증해 `POST /skill-likes`에 현재 좋아하는 공개 스킬 ID의 JSON 배열을 보낸다. 빈 배열은 해당 설치의 표를 모두 회수한다. 서버는 등록된 공개 스킬만 반영하고, 스킬 ID별 전체 설치의 표 수를 JSON 객체로 돌려준다. 집계에 없는 공개 스킬은 0표다. 네트워크가 복구되면 앱은 기기에 남긴 최신 선택을 다시 보낸다.

기존 DB는 새 서버를 시작하기 전에 위 로컬 실행 절차의 `migrate` 명령으로 `skill_likes` 표를 추가한다.

## Postgres 시험

시험은 이름이 무작위인 임시 스키마 하나만 만들고 끝나면 그것만 지운다.

```
CUBESPACE_PG_URL=postgres://사용자:비밀번호@localhost:5432/cubespace_test pnpm --filter @cubespace/server test
```

배포(EC2 · HTTPS · 백업)는 배포 계획에서 정한다.
