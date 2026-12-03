<div align="center">

<img src="apps/client/src/renderer/assets/logo.svg" width="96" alt="CUBE SPACE 로고" />

# CUBE SPACE

**큐브를 패드에 올려 PC 창을 배치하는 프로그램** · MVP

[![check](https://github.com/CubeSpace-Inha/CubeSpace-MVP/actions/workflows/check.yml/badge.svg)](https://github.com/CubeSpace-Inha/CubeSpace-MVP/actions/workflows/check.yml)
![Windows](https://img.shields.io/badge/Windows-0078D4?logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![.NET](https://img.shields.io/badge/.NET-8-512BD4?logo=dotnet&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspace-F69220?logo=pnpm&logoColor=white)

</div>

## 📦 구조

```text
CubeSpace-MVP/
├── packages/
│   └── protocol/       프로그램끼리 주고받는 메시지 형식과 공용 규칙
├── apps/
│   ├── client/         화면(Electron · React). 지금 · 프리셋 · 설정, 고르기 바, AI 창, 트레이
│   ├── core/           상태 · 판단 · 배치 · 저장, Codex 실행. 상태를 쓰는 유일한 곳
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

## 🚀 실행

node 22+, pnpm. Windows는 .NET 8 SDK, macOS는 Xcode가 더 필요하다. Windows · macOS 모두 실제 창 배치가 된다.

```
scripts/setup-git.sh   # git 공통 설정(Windows는 setup-git.ps1, CONTRIBUTING.md 참고)
pnpm install
pnpm build:win         # win-driver 빌드(한 번, Windows만)
pnpm build:mac         # mac-driver 빌드(한 번, macOS만. Xcode 필요)
drivers/mac-driver/bin/MacDriver --probe   # 앱 없이 창 인식 확인(macOS)
pnpm dev               # 앱(client · core)
pnpm sim               # 시뮬레이터(다른 터미널, 켜는 순서는 상관없다)
pnpm pad               # 실물 패드(USB 시리얼). 시뮬레이터 대신 켠다
pnpm --filter @cubespace/client preview:web   # 화면만 브라우저에서(가짜 API, http://127.0.0.1:5199/)
pnpm check             # 포맷 · lint · 타입 · 테스트
```

## ⚠️ 알아 둘 것

- 화면은 셋이다: 지금(`/home`) · 프리셋(`/presets`) · 설정(`/settings`). 앱에는 큐브가 맡은 창을 바꾸는 단추가 없다(큐브를 돌려 고른다).
- 창을 닫아도 core는 계속 돈다(설정의 "창을 닫아도 트레이에 남기"를 끄면 닫을 때 함께 꺼진다). 완전히 끄려면 트레이 "종료".
- 실물 패드는 USB로 꽂고 `pnpm pad`를 따로 켠다(Espressif USB 장치를 찾아 붙고, 없으면 1초마다 다시 찾는다. 설정 파일 `~/.cubespace/pad-usb.json`은 없어도 된다). 패드가 없으면 시뮬레이터(`pnpm sim`)를 따로 켜서 가상 패드로 쓴다. 둘은 같은 자리에 붙으니 하나만 켠다. 시뮬레이터에서 큐브마다 돌리기 · 살짝 들기 · 도크, 도크 전원을 조작한다. 앱은 상대가 실물인지 모르고, 하드웨어가 오면 시뮬레이터만 켜지 않는다. 시뮬레이터의 가짜 창은 macOS에서 `bin/MacDriver`가 빌드돼 있으면 꺼진 채 시작하고, 진짜 창 프로그램이 돌고 있으면 스위치로도 켜지지 않는다.
- `pnpm dev`는 처음 켤 때만 개발 견본(큐브 A–F 6개 등록, 프리셋 5개)으로 시작한다. 그 뒤로는 `.dev-data/cubespace.json`을 그대로 되살리고(예전 형식의 파일은 `.bad`로 옮기고 견본으로 시작한다), 견본으로 돌아가려면 이 파일을 지운다.
- AI 작업은 설치된 Codex(PATH에서 찾은 `codex`)로 돌린다. `--codex <경로>`는 core 프로그램 자체의 인자라 core를 손으로 띄울 때만 쓰고(시험의 가짜 서버도 이렇게 준다), 앱은 이 인자를 넘기지 않는다. 로그인은 Codex가 시스템 브라우저에서 하고 앱은 토큰을 보지 않는다. 시험은 진짜 Codex를 부르지 않고 가짜 서버(`apps/core/test/fakeCodex.mjs`)만 쓴다.
- AI 창: AI 모드인 큐브가 패드 위에 있으면 그 큐브 칸에 창이 하나 뜬다. 닫기 단추는 없고, 큐브가 AI 모드나 패드를 떠나면 사라진다. 한 큐브에 작업 하나, 큐브끼리는 동시에 돈다.
- AI 창 써 보기: `pnpm sim`과 `pnpm dev`를 켜고 → 설정 > AI > "ChatGPT 계정"의 [연결]로 로그인 → 프리셋 화면에서 프리셋을 큐브에 올리고 → 시뮬레이터에서 그 큐브를 패드에 올려 AI 모드로 바꾼다. 연결 전이나 Codex가 없으면 AI 창이 그 상태를 알려 준다.
- macOS는 처음 돌 때 손쉬운 사용 권한을 묻는다(시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용). 권한이 없으면 지금 화면 판정 줄이 [설정 열기]를 보이고, 켜면 창 프로그램이 스스로 다시 떠 몇 초 안에 창 목록이 생긴다. 화면 기록 권한은 필요 없다.
- macOS 창 프로그램의 로그는 `$TMPDIR/cubespace-win.log`(창 제목 · 앱 이름은 남기지 않는다)다. 창 프로그램을 손으로 따로 띄우지 않는다(앱이 띄운 것과 자리를 다퉈 붙었다 끊겼다 한다).
- macOS에서는 항상 위(`top`)와 프로그램 실행(`launch`)을 하지 않고, 전체 화면 창은 옮기지 않는다. 다른 Space에 있는 창은 최소화된 것으로 보인다.
- `pnpm build:win`(macOS는 `pnpm build:mac`)을 안 하면 창 목록이 비고 창이 안 움직인다.

## 📚 문서

화면 시안은 `docs/`에 있다. [app-screens.html](docs/app-screens.html)이 지금 · 프리셋 · 설정 화면, [pad-home.html](docs/pad-home.html)이 고르기 바(큐브를 돌릴 때 뜨는 목록 창)의 기준이다. 큐브 · 패드 펌웨어와 BLE · USB 줄 규격(`libraries/CubeSpaceProto/`)은 [CubeSpace-Firmware](https://github.com/CubeSpace-Inha/CubeSpace-Firmware)에 있다.

## 🤝 함께 작업하기

설치 · 커밋 · PR 규칙은 [CONTRIBUTING.md](CONTRIBUTING.md).
