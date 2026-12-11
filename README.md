<div align="center">

<img src=".github/blink.gif" width="120" alt="무지갯빛 눈을 띤 CUBE SPACE 큐브" />

# CUBE SPACE

**큐브를 패드에 올려 PC 창을 배치하는 프로그램** · MVP

[![check](https://github.com/CubeSpace-Inha/CubeSpace-Application/actions/workflows/check.yml/badge.svg)](https://github.com/CubeSpace-Inha/CubeSpace-Application/actions/workflows/check.yml)
![Windows](https://img.shields.io/badge/Windows-0078D4?logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![.NET](https://img.shields.io/badge/.NET-8-512BD4?logo=dotnet&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspace-F69220?logo=pnpm&logoColor=white)

</div>

큐브를 패드에 올리면 그 큐브가 맡은 창이 PC 화면에 배치되고, AI 모드 큐브는 Codex로 작업을 맡는다. Windows · macOS 모두 실제 창 배치가 된다. 큐브 · 패드 펌웨어는 [CubeSpace-Firmware](https://github.com/CubeSpace-Inha/CubeSpace-Firmware)에 있다.

## 📦 구조

```text
CubeSpace-Application/
├── packages/
│   └── protocol/       프로그램끼리 주고받는 메시지 형식과 공용 규칙
├── apps/
│   ├── client/         화면(Electron · React). 지금 · 프리셋 · 설정, 고르기 바, AI 창, 상태 위젯
│   ├── core/           상태 · 판단 · 배치 · 저장, Codex 실행. 상태를 쓰는 유일한 곳
│   ├── server/         클라우드 서버(Node · Postgres). 라이브러리 · 프리셋 초안 · 스킬 평가
│   ├── pad-usb/        실물 패드 연결(USB 시리얼)과 큐브 빛 추적
│   └── pad-sim/        시뮬레이터(가상 패드 · 큐브, 따로 켜는 프로그램)
├── drivers/
│   ├── win-driver/     Windows 창 프로그램(C#, Win32)
│   └── mac-driver/     macOS 창 프로그램(Swift, 손쉬운 사용)
├── docs/               화면 시안
└── scripts/            팀 공통 git 설정
```

```mermaid
flowchart LR
  client -- "pipe: core" --> core
  core -- "pipe: win" --> win-driver
  core -- "pipe: pad" --> pad-sim
  core -- "pipe: pad(실물 패드)" --> pad-usb
  core -- "pipe: win" --> mac-driver
  core -- "pipe: win(가짜 창, mac-driver가 없을 때)" --> pad-sim
```

## 🚀 시작하기

node 22 이상과 pnpm이 필요하다. 창 배치에는 OS별 도구가 더 필요하다.

|                           | Windows          | macOS            |
| ------------------------- | ---------------- | ---------------- |
| 더 필요한 것              | .NET 8 SDK       | Xcode            |
| 창 프로그램 빌드(한 번만) | `pnpm build:win` | `pnpm build:mac` |

```
scripts/setup-git.sh   # git 공통 설정(Windows는 setup-git.ps1, CONTRIBUTING.md 참고)
pnpm install
pnpm build:win         # macOS는 pnpm build:mac
```

macOS는 `drivers/mac-driver/bin/MacDriver --probe`로 앱 없이 창 인식을 확인할 수 있다.

### 설치 파일 만들기

Apple Silicon Mac은 Xcode, Windows x64는 .NET 8 SDK를 준비한 뒤 저장소 루트에서 `pnpm install --frozen-lockfile`을 실행한다. 설치 파일을 받는 PC에는 이 개발 도구가 필요 없다.

| 명령                           | 결과                                                             |
| ------------------------------ | ---------------------------------------------------------------- |
| `pnpm package:desktop local`   | `dist/desktop/local/`에 로컬 시험본 생성                         |
| `pnpm package:desktop release` | `dist/desktop/release/`에 서명 검증을 마친 공개용 설치 파일 생성 |

Windows에서는 `CubeSpace-windows-x64.exe`, Apple Silicon Mac에서는 `CubeSpace-mac-arm64.pkg`를 실행한다. 설치를 마치면 앱 창을 열지 않아도 패드 연결을 기다린다. Mac에서는 최초 창 제어 때 **개인정보 보호 및 보안 → 손쉬운 사용**을 허용하고, 시스템이 백그라운드 항목 승인을 요청하면 CubeSpace를 허용한다.

Windows와 macOS 모두 작업 화면 중앙 상단에 작은 상태 위젯이 뜬다. 긴 표시등은 패드, 원 여섯 개는 큐브 슬롯이며 연결되면 초록색이다. 마우스를 가까이 가져가면 홈과 같은 장치 모델과 큐브별 배터리가 펼쳐지고 멀어지면 접힌다. 상세 창은 앱을 직접 실행하거나 위젯을 오른쪽 클릭한 메뉴의 **열기**로 연다. 메뉴 막대 · 트레이 아이콘은 없고, 이 위젯 메뉴가 열기 · 종료 · AI 창 다시 열기 · 확장 안내를 맡는다. 큐브로 창을 새로 배치하면 상세 창은 최소화되고, 상세 창이 보이는 동안은 위젯이 숨는다. Windows에서는 위젯 머리줄을 끌어 옮길 수 있다.

USB 패드를 연결하고, 새 큐브는 한 번씩 패드 한가운데에 놓는다. 등록되면 큐브 윗면이 깜빡인다. 등록 정보는 패드를 다시 꽂거나 PC에 다시 로그인해도 유지된다. 설정의 **PC를 켤 때 함께 시작**을 끄면 다음 로그인부터 직접 앱을 열어야 한다. 위젯 메뉴의 **종료**는 현재 연결을 끝낸다.

두 명령 모두 설치본이 접속할 서버 주소가 필요하다. `CUBESPACE_CLOUD_URL` 환경 변수, 없으면 `scripts/desktop/cloud-url.local` 파일(git 제외, 주소 한 줄)을 읽고, 둘 다 없으면 빌드를 멈춘다. 운영 주소를 이 파일에 한 번 적어 두면 설치한 앱이 클라우드 서버에 연결된다.

Mac 로컬 시험본은 기본으로 임시 서명이라 다시 빌드할 때마다 macOS가 손쉬운 사용 권한을 다시 묻는다. 키체인의 Apple Development 인증서 이름을 `CUBESPACE_MAC_SIGN_IDENTITY`에 넣으면(`security find-identity -v -p codesigning`으로 확인) 한 번 허용한 권한이 유지된다.

공개용 빌드는 `CUBESPACE_CLOUD_URL`에 인증 정보 없는 공개 HTTPS API 기본 주소를 설정한다. 이 주소만 설치 파일에 들어가며 사용자는 환경 변수 없이 실행한다. macOS 배포 환경에 Developer ID Application 인증서와 Apple 공증 자격을, Windows 배포 환경에 Authenticode 서명 자격을 준비한다. 빌드는 Mac 앱의 공증 티켓과 Windows 설치 파일의 서명을 검사한다. [electron-builder 서명 설정](https://www.electron.build/v26/docs/features/code-signing/)

두 OS에서 설치와 첫 실행을 확인한 뒤 검증한 두 파일을 HTTPS 다운로드 위치에 올리고 랜딩페이지 링크를 연다. 이 저장소의 패키징 명령은 로컬 파일을 생성한다.

### 자주 쓰는 명령

| 명령                                          | 하는 일                                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm dev`                                    | 앱(client · core)과 실물 패드(`pnpm pad`)를 함께. 시뮬레이터를 쓸 땐 `pnpm dev --no-pad` |
| `pnpm sim`                                    | 시뮬레이터. 다른 터미널에서 켜고, 켜는 순서는 상관없다                                   |
| `pnpm pad`                                    | 실물 패드(USB 시리얼). 시뮬레이터 대신 켠다                                              |
| `pnpm --filter @cubespace/client preview:web` | 화면만 브라우저에서(가짜 API, `http://127.0.0.1:5199/`)                                  |
| `pnpm check`                                  | 포맷 · lint · 타입 · 테스트                                                              |

core를 로컬 서버(`apps/server`)에 붙이려면 위젯 메뉴 "종료"로 core까지 끈 뒤 `CUBESPACE_CLOUD_URL=http://127.0.0.1:8787 pnpm dev`로 켠다. 주소는 https이거나 내 PC(127.0.0.1 · localhost · [::1])의 http만 받는다.

## ⚠️ 알아 둘 것

### 화면과 core

- 화면은 셋이다: 지금(`/home`) · 프리셋(`/presets`) · 설정(`/settings`).
- 앱에는 큐브가 맡은 창을 바꾸는 단추가 없다. 큐브를 돌려 고른다.
- 창을 닫아도 core는 계속 돈다. 완전히 끄려면 위젯 메뉴 "종료". 설정의 "창을 닫아도 위젯으로 남기"를 끄면 닫을 때 함께 꺼진다.
- `pnpm build:win`(macOS는 `pnpm build:mac`)을 안 하면 창 목록이 비고 창이 안 움직인다.

### 패드와 시뮬레이터

- 소스에서 개발할 때는 `pnpm dev`가 `pnpm pad`를 함께 켠다. 이미 따로 켠 `pnpm pad`가 있으면 새 쪽이 알아서 물러난다. 시뮬레이터를 쓸 때는 `pnpm dev --no-pad`로 pad를 빼고, USB 패드는 나중에 꽂아도 붙는다. 설치본에는 두 프로그램이 포함된다. Espressif USB 장치를 찾아 붙고, 없으면 1초마다 다시 찾는다. 설정 파일 `~/.cubespace/pad-usb.json`은 없어도 된다.
- 패드가 없으면 시뮬레이터(`pnpm sim`)로 가상 패드를 쓴다. 둘은 같은 자리에 붙으니 하나만 켠다. 앱은 상대가 실물인지 모른다.
- 시뮬레이터에서는 큐브마다 돌리기 · 살짝 들기 · 도크와 도크 전원을 조작한다.
- 시뮬레이터의 가짜 창은 macOS에서 `bin/MacDriver`가 빌드돼 있으면 꺼진 채 시작한다. 진짜 창 프로그램이 돌고 있으면 스위치로도 켜지지 않는다.

### 개발 데이터

- `pnpm dev`는 처음 켤 때만 개발 견본(큐브 A–F 6개 등록, 프리셋 5개)으로 시작한다.
- 그 뒤로는 `.dev-data/cubespace.json`을 그대로 되살린다. 예전 형식의 파일은 `.bad`로 옮기고 견본으로 시작한다.
- 견본으로 돌아가려면 이 파일을 지운다.

### 프리셋 만들기와 첨삭

**AI** 탭을 처음 열면 새 프리셋의 용도 입력칸이 열린다. 용도를 적고 필요하면 작업 크기를 바꾼 뒤 보낸다. 기존 CubeSpace 서버가 초안을 만든다. 서버를 사용할 수 없으면 앱이 견본 초안과 그 이유를 표시한다. 단계 수는 용도에 따라 달라지며, 각 단계의 이름·순서·읽기/쓰기 권한과 할 일을 직접 고칠 수 있다. 채팅에서 “본문 작성 앞에 자료 조사를 추가해 줘”, “방금 추가한 단계에서 출처도 확인해 줘”처럼 이어서 요청할 수도 있다.

초안의 **작업 설정**에서 모델, 생각 세기, 작업 폴더, 단계 제한 시간, 파일 권한, 실행 중 웹 검색, 스킬 자동 연결을 정할 수 있다. 초안은 앱 기본값으로 생성한다. 이후 선택한 모델과 생각 세기는 실제 작업 실행에만 쓰인다. 초안에서 설정을 바꾸면 다시 검토한다.

초안을 만들면 AI가 용도와 단계별 할 일에 맞는 목록 스킬을 자동으로 연결한다. **이 단계의 스킬**에서 연결된 스킬을 확인하거나 뺄 수 있다. **AI → 스킬 아카이브**에서 용도별 목록을 둘러보고, 담을 프리셋과 단계를 골라 스킬을 연결한다. 프리셋을 보다가 아카이브나 단계의 **스킬 넣기**를 열면, 화면 상단의 **프리셋 › 과정**에 현재 위치가 표시된다. 다른 위치를 고른 뒤 스킬을 담을 수도 있다. 카드의 하트로 즐겨찾기를 저장하고 **즐겨찾기**로 모아 본다. 카드를 누르면 설치 여부와 관계없이 선택 목록에 담긴다. **적용**을 누르면 한 과정의 초안에 함께 연결된다. 미설치 항목이 있으면 **설치하고 적용**과 **설치 없이 적용** 중에서 고른다. 카드 오른쪽 위 금지 버튼으로 **사용 안 함**을 켜면 그 스킬은 새 단계에 추천되지 않고 기존 연결에서도 실행되지 않는다. 같은 버튼으로 다시 허용할 수 있다. 카드 제목은 실제 스킬 이름이고, 그 아래에 용도가 표시된다. 카드를 누르면 용도와 요청 예시, 파일 접근 범위를 볼 수 있다. **상세 설명과 출처**를 펼치면 라이선스와 저장소 정보가 보이고 **넣기**를 누르면 선택한 단계에 연결한다. 스킬 이름, 한국어 작업명, 용도, 출처를 여러 단어로 검색하고 용도 분류, 출처, 설치 상태, 파일 권한 필터를 함께 쓸 수 있다. **Anthropic 공식 저장소**를 펼치면 GitHub 저장소 스타 수, 확인일과 해당 버전의 스킬 원문을 볼 수 있다. 내 PC에서 불러온 스킬은 머리말의 `category`와 `purpose`를 사용하며, 분류가 없으면 **미분류**에서 찾는다. 특정 조건에서 쓰려면 **세부 지침**에 “첨부 자료가 PDF이면 PDF 스킬로 표의 수치와 단위를 추출한다”처럼 적는다.

**일괄 설치**에서 필요한 스킬을 하나씩 체크하거나 **검색 결과 전체 선택**을 누른다. 검색어와 분류를 바꿔도 선택은 유지된다. **선택한 항목 설치**를 누르면 설치 확인 설정에 따라 출처와 라이선스를 한 번 확인하고, 항목별 결과를 보여 준다. 실패한 항목만 다시 받을 수 있다. 설치한 스킬을 단계에 연결하려면 목록으로 돌아가 담을 프리셋과 단계를 선택한다.

초안을 고친 뒤 **검토하기**를 누른다. 실행을 막는 문제가 있으면 해당 단계를 고쳐 다시 검토하고, 최신본을 **확정**하면 저장된다. 새 프리셋은 큐브를 고르지 않아도 **큐브 전환 목록**에 바로 들어간다. 첨삭과 검토는 서버의 Claude가 맡아 ChatGPT 로그인 없이 쓸 수 있다. 서버 연결이 끊겨도 앱을 켜 둔 동안 초안과 대화가 남는다. 서버 주소가 없으면 견본 초안을 만들 수 있다.

### 스킬 좋아요 집계

공개 스킬의 좋아요 수는 기존 CubeSpace 서버의 PostgreSQL에 저장한다. 앱은 같은 설치 키로 동기화하므로 한 설치에서 같은 스킬을 여러 번 눌러도 한 표로 집계한다. 취소·싫어요는 해당 표를 회수한다. 내 PC 스킬은 기기에만 남는다. 서버 연결이 끊기면 합계에 대시를 표시하고 다음 연결 때 다시 동기화한다. 서버 마이그레이션과 로컬 실행 방법은 [서버 안내](apps/server/README.md)에 있다.

### AI 작업(Codex)

- 설치된 Codex(PATH에서 찾은 `codex`)로 돌린다. 로그인은 Codex가 시스템 브라우저에서 하고, 앱은 토큰을 보지 않는다.
- `--codex <경로>`는 core 프로그램의 인자라 core를 손으로 띄울 때만 쓴다(시험의 가짜 서버도 이렇게 준다). 앱은 이 인자를 넘기지 않는다.
- 시험은 진짜 Codex를 부르지 않고 가짜 서버(`apps/core/test/fakeCodex.mjs`)만 쓴다.
- AI 창: AI 모드 큐브가 패드 위에 있으면 그 큐브 칸에 창이 하나 뜬다. 창의 ×를 눌러도 작업은 계속된다. 패드 위에서 큐브를 살짝 들었다 놓거나 위젯 메뉴의 **큐브 A AI 창 다시 열기**(큐브별 표시)를 선택해 돌아온다. 큐브가 AI 모드나 패드를 떠나면 작업은 중단된다. 한 큐브에 작업 하나, 큐브끼리는 동시에 돈다.
- 창 상단에서 현재 프리셋과 단계 순서를 확인한다. 전체 과정은 시작 전에 **끝까지 자동 진행** 또는 **단계마다 확인**을 고른다. 큐브를 한 번 두드려도 바꿀 수 있다. 단계 번호가 깜빡이면 다음 단계 확인, 물음표가 깜빡이면 파일 쓰기 승인이다. 한 번 두드리면 승인하고 두 번 두드리면 중지한다.
- 입력창의 파일 첨부 버튼이나 끌어놓기로 파일을 담는다(최대 16개, 합계 8 MiB). AI는 첨부 사본을 읽는다.
- 작업 중에 입력창에 쓴 글은 **대기열**에 들어가고(최대 5개), 작업이 끝나면 같은 대화의 다음 작업으로 저절로 시작한다. 멈추거나 실패하면 보내지 않고 남겨 두니 **지금 보내기**로 보낸다. 줄은 입력칸으로 꺼내거나 지울 수 있다.
- `/btw <질문>`은 하던 작업과 따로 읽기 전용 AI에게 묻는다. 답은 그 작업 아래에 붙고 다음 단계의 지시에는 들어가지 않는다.
- 작업이 끝나면 이어서 시킬 일 추천이 입력칸 위에 뜬다(대기열이 없을 때). 일하는 중 Esc는 작업을 멈추고, 빈 입력칸에서 ↑는 이 대화의 지난 요청을 부른다.
- 작업이 고친 파일은 답 아래 칩으로 보이고, 누르면 OS 기본 앱으로 연다(글 · 문서 · 그림 · 소스 형식만). 마크다운 파일은 창 안에서 미리 본다. Office 파일(.docx · .xlsx · .pptx)과 PDF는 열지 않고 파일 탐색기에서 그 파일을 골라 보여 준다.
- 작업별 결과와 질문·답변은 이 PC에 저장된다. AI 창 왼쪽 **대화 목록**에서 지난 대화를 찾아 열고, 이어서 시키거나 지운다.
- AI 창 써 보기:
  1. `pnpm sim`과 `pnpm dev`를 켠다.
  2. 설정 > AI > "ChatGPT 계정"의 [연결]로 로그인한다.
  3. 프리셋 화면에서 프리셋을 큐브에 올린다.
  4. 시뮬레이터에서 그 큐브를 패드에 올려 AI 모드로 바꾼다.

  연결 전이거나 Codex가 없으면 AI 창이 그 상태를 알려 준다.

### macOS

- 처음 돌 때 손쉬운 사용 권한을 묻는다(시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용). 화면 기록 권한은 필요 없다.
- 권한이 없으면 지금 화면 판정 줄이 [설정 열기]를 보인다. 켜면 창 프로그램이 스스로 다시 떠, 몇 초 안에 창 목록이 생긴다.
- 창 프로그램의 로그는 `$TMPDIR/cubespace-win.log`다. 창 제목 · 앱 이름은 남기지 않는다.
- 창 프로그램을 손으로 따로 띄우지 않는다. 앱이 띄운 것과 자리를 다퉈 붙었다 끊겼다 한다.
- 항상 위(`top`)와 프로그램 실행(`launch`)은 하지 않는다. 전체 화면 창은 옮기지 않고, 다른 Space에 있는 창은 최소화된 것으로 보인다.

## 큐브 앱 아이콘

창을 큐브에 맡기면 자주 쓰는 앱 51종은 8×8 컬러 도안으로 표시하고, 그 밖의 앱은 운영체제에서 아이콘을 가져온다. 서버에 연결하면 DB의 도안을 받아 로컬에 보관한다. 앱에 직접 저장한 LED 그림을 우선한다.

LED 설정의 **앱 아이콘**에서 이름이나 용도로 검색한다. **상호작용**에서는 기본 표정 29개를 동작별로 찾아 모든 프레임을 확인하고 재생하거나 저장한 그림과 비교할 수 있다. [앱 아이콘 51종 전후 비교](docs/app-icon-audit.md)

Chrome·Edge에서는 확장을 설치한 프로필의 활성 탭을 따라간다. 예를 들어 YouTube에서 다른 사이트로 이동하면 같은 큐브에 그 사이트의 아이콘이 표시된다. [Chrome·Edge 확장 설치](apps/browser-icons/README.md)

## 📚 문서

| 문서                                                                       | 내용                                                               |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [app-screens.html](docs/app-screens.html)                                  | 지금 · 프리셋 · 설정 화면 시안                                     |
| [CubeSpace-Firmware](https://github.com/CubeSpace-Inha/CubeSpace-Firmware) | 큐브 · 패드 펌웨어, BLE · USB 줄 규격(`libraries/CubeSpaceProto/`) |

## 🤝 함께 작업하기

설치 · 커밋 · PR 규칙은 [CONTRIBUTING.md](CONTRIBUTING.md).
