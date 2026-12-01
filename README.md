<div align="center">

<img src="apps/client/src/renderer/assets/logo.svg" width="96" alt="CUBE SPACE 로고" />

# CUBE SPACE

**큐브를 패드에 올려 PC 창을 배치하는 프로그램** · MVP

[![check](https://github.com/CubeSpace-Inha/CubeSpace-MVP/actions/workflows/check.yml/badge.svg)](https://github.com/CubeSpace-Inha/CubeSpace-MVP/actions/workflows/check.yml)
![Windows](https://img.shields.io/badge/Windows-0078D4?logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![.NET](https://img.shields.io/badge/.NET-8-512BD4?logo=dotnet&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspace-F69220?logo=pnpm&logoColor=white)

</div>

## 📦 구조

```
apps/
  client/      # Electron + React 화면 · 트레이
  core/        # 상태를 쥐는 상주 프로그램
  pad-sim/     # 따로 켜는 시뮬레이터(가상 패드 · 가짜 창, 개발용)
packages/
  protocol/    # 프로그램끼리 주고받는 메시지 형식
drivers/
  win-driver/  # C# Win32 창 제어
docs/          # 화면 시안(app-screens.html, pad-home.html)
scripts/       # 팀 공통 git 설정(setup-git · verify-git)
```

```mermaid
flowchart LR
  client -- "pipe: core" --> core
  core -- "pipe: win" --> win-driver
  core -- "pipe: pad" --> pad-sim
  core -- "pipe: win(가짜 창, Windows 밖)" --> pad-sim
```

## 🚀 실행

Windows, node 22+, pnpm, .NET 8 SDK. macOS에서는 win-driver 없이(창 제어 없이) 화면 · core 개발과 테스트만 된다.

```
scripts/setup-git.sh   # git 공통 설정(Windows는 setup-git.ps1, CONTRIBUTING.md 참고)
pnpm install
pnpm build:win         # win-driver 빌드(한 번, Windows만)
pnpm dev               # 앱(client · core)
pnpm sim               # 시뮬레이터(다른 터미널, 켜는 순서는 상관없다)
pnpm --filter @cubespace/client preview:web   # 화면만 브라우저에서(가짜 API, http://127.0.0.1:5199/)
pnpm check             # 포맷 · lint · 타입 · 테스트
```

## ⚠️ 알아 둘 것

- 화면은 셋이다: 지금(`/home`) · 프리셋(`/presets`) · 설정(`/settings`). 앱에는 큐브가 맡은 창을 바꾸는 단추가 없다(큐브를 돌려 고른다).
- 창을 닫아도 core는 계속 돈다. 완전히 끄려면 트레이 "종료".
- 패드가 없으면 시뮬레이터(`pnpm sim`)를 따로 켜서 가상 패드로 쓴다. 시뮬레이터에서 큐브마다 돌리기 · 살짝 들기 · 도크, 도크 전원을 조작한다. 앱은 상대가 실물인지 모르고, 하드웨어가 오면 시뮬레이터만 켜지 않는다. macOS에서는 시뮬레이터가 가짜 창 목록도 준다.
- `pnpm dev`는 처음 켤 때만 개발 견본(큐브 A–F 6개 등록, 프리셋 5개)으로 시작한다. 그 뒤로는 `.dev-data/cubespace.json`을 그대로 되살리고(예전 형식의 파일은 `.bad`로 옮기고 견본으로 시작한다), 견본으로 돌아가려면 이 파일을 지운다.
- AI 작업은 설치된 Codex(PATH에서 찾은 `codex`)로 돌린다. `--codex <경로>`는 core 프로그램 자체의 인자라 core를 손으로 띄울 때만 쓰고(시험의 가짜 서버도 이렇게 준다), 앱은 이 인자를 넘기지 않는다. 로그인은 Codex가 시스템 브라우저에서 하고 앱은 토큰을 보지 않는다. 시험은 진짜 Codex를 부르지 않고 가짜 서버(`apps/core/test/fakeCodex.mjs`)만 쓴다.
- AI 창: AI 모드인 큐브가 패드 위에 있으면 그 큐브 칸에 창이 하나 뜬다. 닫기 단추는 없고, 큐브가 AI 모드나 패드를 떠나면 사라진다. 한 큐브에 작업 하나, 큐브끼리는 동시에 돈다.
- AI 창 써 보기: `pnpm sim`과 `pnpm dev`를 켜고 → 설정 > AI > "ChatGPT 계정"의 [연결]로 로그인 → 프리셋 화면에서 프리셋을 큐브에 올리고 → 시뮬레이터에서 그 큐브를 패드에 올려 AI 모드로 바꾼다. 연결 전이나 Codex가 없으면 AI 창이 그 상태를 알려 준다.
- `pnpm build:win`을 안 하면 창 목록이 비고 창이 안 움직인다.

## 🤝 함께 작업하기

설치 · 커밋 · PR 규칙은 [CONTRIBUTING.md](CONTRIBUTING.md).
