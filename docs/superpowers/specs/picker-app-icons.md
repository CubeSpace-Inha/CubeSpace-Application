# 창 고르기 목록에 진짜 앱 아이콘

## 왜

큐브를 돌려 창을 고를 때 PC 화면 가운데 뜨는 목록(`PickerScreen.tsx`)은 칸마다 큐브 LED와 같은 8×8 도트 그림을 88px로 키워 그린다. 커진 도트 그림으로는 무슨 앱인지 알아보기 어렵다. 그래서 칸 그림을 작업 표시줄(Mac은 Dock)에 보이는 그 앱 아이콘으로 바꾼다.

## 목표 · 하지 않을 것 · 실패로 볼 것

- 목표: 창 고르기(`picker.kind === "window"`) 칸에 OS 앱 아이콘을 선명하게 그린다. Windows와 Mac 모두.
- 하지 않을 것:
  - 큐브 LED 그림은 그대로다(8×8 `iconRgba`, `windowAppPic` 경로 변경 없음).
  - 홈 창 막대(`WindowBar.tsx`)와 프리셋 고르기(`kind === "usage"`) 칸은 바꾸지 않는다.
  - Chrome · Edge 창도 브라우저 앱 아이콘을 쓴다. 탭의 사이트 아이콘은 쓰지 않는다(사용자 결정). 같은 브라우저 창들은 칸 아래 제목 글로 구분한다.
  - 사용자가 LED 설정에서 바꾼 앱 그림(`setAppPic`)은 이 목록에 쓰지 않는다. 목록은 언제나 OS 아이콘을 먼저 쓴다.
- 실패로 볼 것:
  - 스냅샷이나 창 목록 읽기(`listWindows`)에 아이콘 데이터가 실려 매번 오가는 것.
  - 아이콘을 못 얻은 칸이 빈칸이 되는 것(지금의 도트 그림으로 남아야 한다).
  - 큐브를 돌리는 동안 칸이 깜빡이거나 목록이 늦게 뜨는 것.

## 지금 구조

- 드라이버: C# `drivers/win-driver/AppIcons.cs`는 exe 경로에서 32px 아이콘을 그려 8×8로 줄인 RGBA를 `WinInfo.iconRgba`로 보낸다. Mac `drivers/mac-driver/Sources/AppIcon.swift`는 `NSRunningApplication.icon`을 8×8로 그려 보낸다. 둘 다 경로(번들 URL)별로 128개까지 기억한다.
- core는 바뀔 때마다 스냅샷 전체를 앱에 보낸다(`apps/core/src/server.ts`). 창 고르기 중에는 0.5초마다 나갈 수 있다.
- 앱 화면은 `CubeSpaceApi`(`packages/protocol/src/api.ts`)로 core를 부른다. 호출은 preload 허용 목록(`apps/client/src/preload/index.ts`)과 `coreClient.ts`를 거친다. `coreClient.ts`는 예전 core와도 붙는다(`fromOldCore`).
- Electron `app.getFileIcon`은 Windows에서 최대 32×32라(Electron 공식 문서 `app.md`) 88px 칸에 흐릿하다. 그래서 쓰지 않는다.

## 방식

검토한 세 가지:

- A. 창 목록(`WinInfo`)과 스냅샷 창 항목에 PNG를 싣는다. 고칠 곳은 가장 적지만 목록을 읽을 때마다, 스냅샷을 보낼 때마다 창 수 × 수 KB가 오간다.
- B. 드라이버에 아이콘 요청을 새로 두고, core가 앱별로 한 번 받아 기억하며, 화면이 필요할 때 따로 묻는다. **사용자가 고른 방식.** 앱마다 한 번만 오가고 스냅샷 크기는 그대로다. 대신 요청 경로가 하나 늘고, 처음 보는 앱은 아이콘이 오기 전 잠깐 도트 그림이 보인다.
- C. 스냅샷에 앱별 PNG 표를 넣는다. 앱이 10개면 매 스냅샷에 수십 KB가 붙는다.

## 설계 (B)

### 1. 드라이버 요청 `appIcon`

- `packages/protocol/src/win.ts`의 `CoreToWin`에 `Envelope<"appIcon", { hwnd: string }>`를 더한다. 결과는 `string | null`: PNG 바이트의 base64(접두어 없음). 못 얻으면 null.
- 크기: 한 변 128px 정사각 PNG, 투명 배경 유지. 화면 칸은 88 CSS px이고 배율 150%면 132 물리 px라 128이면 충분하다.
- Windows(C#): hwnd → exe 경로(`Windows.cs`의 `ExePath`) → 큰 아이콘을 뽑아 128px PNG로 만든다. 큰 아이콘이 있는데 32px를 키워 쓰면 안 된다. 큰 아이콘이 정말 없는 앱(일부 UWP · 패키지 앱)은 얻을 수 있는 가장 큰 아이콘을 128px로 키워 보낸다. 흐려도 8×8 도트 그림보다 알아보기 쉽다. 아무것도 못 얻을 때만 null. 어떤 Win32 API로 큰 아이콘을 얻을지는 구현자가 정하고, 실제 Windows에서 Chrome · 메모장 · 탐색기 · VS Code처럼 아이콘 구성이 다른 앱으로 확인한다. 기존 `AppIcons`처럼 네트워크 드라이브는 건너뛰고 경로별로 기억한다. exe가 `ApplicationFrameHost.exe`(UWP 창 틀)면 틀이 아니라 그 안 실제 앱 프로세스의 아이콘을 쓴다.
- Mac(Swift): 창 번호 → pid → `NSRunningApplication.icon`을 128px로 그려 PNG. `Wire.swift`의 요청 검사에 `appIcon`을 더한다.
- 관리자 권한 창(exe를 못 읽음), 사라진 창은 null.

### 2. core: 창별로 한 번

- 새 API `getAppIcon(window: WindowId): Promise<string | null>`. 돌려주는 값은 `data:image/png;base64,...`.
- 열쇠는 앱 이름이 아니라 **창 id**다. Windows는 드라이버가 앱 이름을 주지 않아 `AppWindow.app`이 exe 이름이나 `EXE_APP` 별칭이다. 그래서 `ApplicationFrameHost.exe` 뒤의 UWP 앱들처럼 다른 앱이 같은 이름을 나눠 가질 수 있다. 창별로 물으면 엉뚱한 아이콘이 붙지 않는다. 같은 앱 여러 창의 중복 작업은 드라이버의 경로별 기억이 막는다.
- core는 창이 `windows`에 있는 동안 그 결과(null 포함)를 기억하고, 창이 사라지면(목록 갱신 · `windowClosed`) 지운다. 드라이버가 다시 붙으면 전부 비운다. 드라이버가 아직 없을 때의 null은 기억하지 않는다. 같은 창을 동시에 여러 번 물으면 드라이버 요청은 한 번만 보낸다.
- `windows`에 없는 창 id, 드라이버가 없거나 예전 드라이버라 `appIcon`을 모르는 경우, 드라이버 오류는 null.
- 스냅샷에는 아무것도 더하지 않는다.

### 3. 앱 화면

- `CubeSpaceApi`에 `getAppIcon`을 더하고 preload 허용 목록, `coreClient.ts`, `dev/fakeApi.ts`에 잇는다.
- `PickerScreen.tsx`: 창 칸(`picker.kind === "window"`, `NONE`이 아닌 칸)은 창 id별로 받은 data URL을 `<img>`로 88px에 그린다. 아직 없거나 null이면 지금의 `LedIcon` 도트 그림을 그린다.
- 창 고르기 창(`pickerWindow.ts`)은 한 번 만들어 숨겼다 보였다 하므로 화면의 기억이 열 때마다 비지 않는다. 기억은 창 id별이고, 스냅샷 `windows`에 없는 id는 지운다.
- 목록이 뜨면(스냅샷에 `picker`가 생기면) 칸 하나씩 기다리지 않고 목록의 모든 창 아이콘을 한꺼번에 미리 묻는다. 아직 모르는 창만 묻는다.
- 예전 core라 `getAppIcon`이 거절되면 도트 그림으로 남는다.
- 양옆 그림자 칸(`pghost`)도 같은 그림을 쓴다.
- `kind === "usage"` 칸과 `NONE` 칸은 지금 그대로다.

## 확인

- protocol: `appIcon` 요청 · 결과 fixture와 검사.
- core 단위 테스트: 같은 창 두 번 → 드라이버 요청 1번, 동시 요청 합치기, null 기억, 창이 사라지면 기억 삭제, 없는 창 id · 드라이버 오류 시 null.
- client 단위 테스트: 아이콘 있음 → `<img>`, 없음 · 거절 → 도트 그림, 목록이 뜨면 모르는 창만 미리 묻기.
- Mac 드라이버 테스트(`drivers/mac-driver/Tests`): 실행 중인 앱 창으로 128px PNG가 나온다.
- C# 드라이버: Windows CI 빌드 통과. 실제 Windows에서 창 고르기 화면을 눈으로 확인(사용자). 이 Mac에서는 Windows 아이콘을 확인할 수 없다.

## 구현자에게 맡기는 것

- Windows에서 큰 아이콘을 뽑는 API와 PNG 인코딩 방법.
- `<img>`의 크기 · 모서리 처리 같은 CSS 세부(지금 `LedIcon` 칸 크기 88px에 맞춘다).

## 설계 검토 뒤 정한 것 (작성자 판단, 사용자 확인 필요)

- 아이콘 열쇠를 앱 이름에서 창 id로 바꿨다. 같은 exe를 나눠 쓰는 다른 앱에 엉뚱한 아이콘이 붙는 것을 막는다.
- 창 고르기 목록이 뜨면 모든 칸의 아이콘을 미리 묻는다. 큐브를 돌릴 때 칸마다 도트 그림이 먼저 보였다 바뀌는 깜빡임을 줄인다.
- 큰 아이콘이 없는 Windows 앱은 흐려도 진짜 아이콘을 키워 쓴다. 아무것도 없을 때만 도트 그림.
