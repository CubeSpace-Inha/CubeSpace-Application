# 창 고르기 목록 진짜 앱 아이콘 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 창 고르기 목록(`PickerScreen`) 칸에 8×8 도트 그림 대신 OS 앱 아이콘(128px PNG)을 그린다.

**Architecture:** 드라이버(C# · Swift)에 `appIcon {hwnd}` 요청을 더해 128px PNG base64를 돌려준다. core는 `getAppIcon(window)` API로 창 id별 결과를 기억하고(창이 사라지면 지움), 스냅샷에는 싣지 않는다. 화면은 목록이 뜰 때 모르는 창 아이콘을 미리 묻고, 받은 칸은 `<img>`, 아직 없거나 null이면 지금의 `LedIcon`을 그린다.

**Tech Stack:** TypeScript(protocol · core · Electron client, vitest, React Testing Library), Swift(mac-driver), C# .NET(win-driver).

**Spec:** `docs/superpowers/specs/picker-app-icons.md`

## Global Constraints

- PNG는 한 변 **128px** 정사각, 투명 배경 유지. 드라이버 결과는 접두어 없는 base64 문자열 또는 null.
- core API 결과는 `data:image/png;base64,<base64>` 또는 null.
- 스냅샷 · `WinInfo` · `listWindows`에 아이콘 데이터를 더하지 않는다.
- 큐브 LED 그림(`iconRgba`, `windowAppPic`), 홈 `WindowBar`, `kind === "usage"` 칸, `NONE` 칸은 바꾸지 않는다.
- Chrome · Edge도 브라우저 앱 아이콘. 사이트 아이콘을 쓰지 않는다.
- 큰 아이콘이 있으면 32px를 키워 쓰지 않는다. 큰 아이콘이 없을 때만 가장 큰 것을 128px로 키운다. 아무것도 없으면 null.
- 열쇠는 창 id(hwnd). 앱 이름으로 묶지 않는다.
- 코드 주석 · 테스트 이름은 기존처럼 한국어.

## Review Focus

1. 창 고르기 중 그 창이 닫힘 → 그 창 결과만 지워지고 다른 창 아이콘은 그대로(Task 2 테스트 "창이 사라지면 기억을 지운다").
2. 드라이버가 아직 안 붙었을 때 물음 → null을 돌려주되 기억하지 않아, 붙은 뒤 다시 물으면 받는다(Task 2 테스트 "연결 전 null은 기억하지 않는다").
3. 예전 드라이버가 `appIcon`을 모름(오류 답) → null, 목록은 도트 그림(Task 2 "드라이버 오류는 null").
4. 예전 core라 `getAppIcon`이 거절됨 → 화면이 깨지지 않고 도트 그림(Task 5 "거절되면 도트 그림").
5. 큐브를 돌려 같은 목록이 다시 그려짐 → 이미 아는 창은 다시 묻지 않는다(Task 5 "아는 창은 다시 묻지 않는다").

---

### Task 1: protocol — 요청 · API 모양과 견본 (model: sonnet)

**Files:**

- Modify: `packages/protocol/src/win.ts` (`CoreToWin`)
- Modify: `packages/protocol/src/api.ts` (`CubeSpaceApi`, 창 화면 묶음 근처)
- Create: `packages/protocol/fixtures/win/appIcon.json`, `packages/protocol/fixtures/win/appIcon.result.json`
- Modify: `packages/protocol/test/fixtures.test.ts` (`TYPES.win`에 `"appIcon"`)
- Modify: `apps/core/src/api.ts` (`getAppIcon: () => Promise.resolve(null)` 임시 기본. Task 2가 드라이버에 잇는다)
- Modify: `apps/client/src/preload/index.ts` (`METHODS`에 `getAppIcon: true`)
- Modify: `apps/client/src/renderer/dev/fakeApi.ts` (`getAppIcon`)
- Modify: `drivers/mac-driver/Sources/Wire.swift` (`checkFixture`), `drivers/win-driver/Program.cs` (`CheckFixtures`)

**Interfaces:**

- Produces: `Envelope<"appIcon", { hwnd: string }>` in `CoreToWin`, 결과 `string | null`.
- Produces: `getAppIcon(window: WindowId): Promise<string | null>` in `CubeSpaceApi`. 주석: `// 창 고르기 목록의 OS 앱 아이콘(128px PNG data URL). 못 얻으면 null`.
- Produces: `createFakeApi`의 `getAppIcon`은 `windows`에 있는 창이면 1×1 투명 PNG data URL 상수 `FAKE_APP_ICON`(fakeApi.ts에서 export), 없으면 null.

- [ ] **Step 1:** 견본 두 개를 만든다. `appIcon.json`: `{"v":1,"type":"appIcon","id":"r9","ts":1760400000000,"payload":{"hwnd":"132456"}}`. `appIcon.result.json`: `{"v":1,"type":"result","id":"r9","ts":1760400000001,"payload":{"ok":true,"value":"<1×1 투명 PNG base64>"}}`.
- [ ] **Step 2:** `TYPES.win`에 `"appIcon"`을 더하고 `pnpm --filter @cubespace/protocol test`. Expected: 타입 추가 전엔 appIcon.json 실패, 추가 후 PASS.
- [ ] **Step 3:** `win.ts` · `api.ts` 타입을 더한다. `pnpm -r typecheck` → core `createApi`, preload `METHODS`, fakeApi에서 타입 오류가 난다. 셋을 채운다. Expected: PASS.
- [ ] **Step 4:** Swift `checkFixture`에 `case "appIcon": guard p["hwnd"] is String else { throw Bad(description: "appIcon") }`, result 분기에 `name.contains("appIcon")`이면 `p["value"]`가 String 또는 NSNull인지 확인. C# `CheckFixtures` switch에 `"appIcon" => ((string)p["hwnd"]!).Length` 와 `"result" when f.Contains("appIcon") => ((string?)v)?.Length ?? 0`.
- [ ] **Step 5:** `pnpm build:mac && pnpm check:mac`. Expected: 모든 견본 ok. (C#은 이 Mac에 dotnet이 없어 Windows CI `check:win`에서 확인.)
- [ ] **Step 6:** Commit `feat(protocol): 창 앱 아이콘 요청 appIcon · getAppIcon`.

### Task 2: core — 창별 아이콘 기억 (model: sonnet)

**Files:**

- Modify: `apps/core/src/winLink.ts` (반환 객체에 `appIcon`)
- Modify: `apps/core/src/api.ts` (`Side.appIcon`, `getAppIcon`)
- Modify: `apps/core/src/index.ts` (`appIcon: (w) => win.appIcon(w)`)
- Test: `apps/core/test/appIcon.test.ts` (`fakeConn`, `winMac.test.ts`의 `info` · `driver` 패턴 재사용)

**Interfaces:**

- Consumes: Task 1의 `appIcon` 요청.
- Produces: `createWinLink(...).appIcon(window: WindowId): Promise<string | null>`; `Side.appIcon?(window: WindowId): Promise<string | null>`; `api.getAppIcon`은 `side.appIcon?.(window) ?? Promise.resolve(null)`.

- [ ] **Step 1: 실패하는 테스트** (`apps/core/test/appIcon.test.ts`, 창 "w1" · "w2"가 붙은 winLink):
  - "같은 창을 두 번 물으면 드라이버 요청은 한 번": 순서대로 두 번 → `sent`의 `appIcon` 1개, 둘 다 `"data:image/png;base64,QUJD"`(드라이버가 `"QUJD"` 답).
  - "동시에 물어도 요청은 한 번": `Promise.all` 두 번 → 1개.
  - "창마다 따로 묻는다": w1 · w2 → 요청 2개, payload `{ hwnd: "w1" }`, `{ hwnd: "w2" }`.
  - "드라이버 null은 기억한다": 답 null → 결과 null, 다시 물어도 요청 1개.
  - "드라이버 오류는 null": 답 함수가 throw → null, 다시 물어도 요청 1개.
  - "창이 사라지면 기억을 지운다": w1 받은 뒤 다음 listWindows에서 w1이 빠지고 다시 나타남 → 다시 물으면 요청 2개째.
  - "없는 창 id는 묻지 않고 null": `"zz"` → null, 요청 0.
  - "연결 전 null은 기억하지 않는다": attach 전 물음 → null, attach 후 물음 → 요청 1개, data URL.
  - "다시 붙으면 기억을 비운다": w1 null 기억 → 새 fakeConn으로 attach(같은 w1) → 다시 물으면 새 연결에 요청 1개.
  - "windowClosed면 바로 지운다": w1 받음 → `emit("windowClosed", { hwnd: "w1" })` → 다음 폴링 전 w1이 `windowOpened`로 다시 들어옴 → 다시 물으면 요청 2개째.
- [ ] **Step 2:** `pnpm --filter @cubespace/core test appIcon` → FAIL (`appIcon` 없음).
- [ ] **Step 3:** `winLink.ts`에 `Map<WindowId, Promise<string | null>>` 기억을 둔다. 창이 `store.get().windows`에 없으면 null. `conn`이 없으면 null(기억 안 함). 요청은 `conn.request<string | null>("appIcon", { hwnd })`, 오류는 null. 기억 정리: 창 목록을 store에 옮기는 자리(`latest` 갱신 뒤)에서 `latest`에 없는 id를 지우고, `windowClosed` 처리에서 그 id를 바로 지우고, `attach`로 연결이 바뀌면 전부 비운다.
- [ ] **Step 4:** `api.ts` · `index.ts` 잇기. `pnpm --filter @cubespace/core test && pnpm -r typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(core): getAppIcon — 창별 OS 앱 아이콘을 한 번만 묻는다`.

### Task 3: Mac 드라이버 — `appIcon` (model: sonnet)

**Files:**

- Modify: `drivers/mac-driver/Sources/AppIcon.swift` (`static func png(_ image: NSImage, side: Int = 128) -> String?`)
- Modify: `drivers/mac-driver/Sources/main.swift` (`handle`에 `case "appIcon"`)
- Test: `drivers/mac-driver/Tests/main.swift`

**Interfaces:**

- Consumes: `AXProbe.pid(of:)` (창 번호 → pid).
- Produces: `appIcon` 답: `ax.pid(of: UInt32(hwnd))` → `NSRunningApplication(processIdentifier:)?.icon` → `AppIcon.png` base64. hwnd가 숫자가 아니거나 pid · 아이콘이 없으면 `Wire.ok(Optional<String>.none, ...)`.

- [ ] **Step 1: 실패하는 테스트:** 32×32 이미지(기존 테스트의 `image`)로 만든 `NSImage`를 `AppIcon.png`에 넣으면 base64를 풀었을 때 PNG 서명 `89 50 4E 47`로 시작하고, `NSBitmapImageRep`으로 읽은 크기가 128×128, 왼쪽 위 픽셀 알파가 0이 아니고 위 절반 아래쪽(투명 행) 픽셀 알파가 0. `check(..., "appIcon PNG는 128px이고 투명을 지킨다")`.
- [ ] **Step 2:** `pnpm test:mac` → FAIL(컴파일 오류).
- [ ] **Step 3:** 구현. 128×128 RGBA `NSBitmapImageRep`에 `NSGraphicsContext`로 그리고 `representation(using: .png, properties: [:])`. 기존 8×8 `read`는 건드리지 않는다.
- [ ] **Step 4:** `pnpm test:mac && pnpm build:mac && pnpm check:mac` → PASS.
- [ ] **Step 5:** Commit `feat(mac-driver): appIcon — 창 앱 아이콘 128px PNG`.

### Task 4: Windows 드라이버 — `appIcon` (model: opus)

**Files:**

- Modify: `drivers/win-driver/AppIcons.cs` (`public static string? Png(string path)`)
- Modify: `drivers/win-driver/Program.cs` (`Handle`에 `case "appIcon"`, `CheckFixtures` 첫머리 실제 아이콘 검사)
- Modify: `drivers/win-driver/Windows.cs` (필요하면 `ExePath`를 `internal`로)

**Interfaces:**

- Produces: `internal static (string Png, int Source)? Large(string path)` (Source = 뽑은 원본 한 변 px). `appIcon` 답: `(string)payload["hwnd"]` → `new IntPtr(long.Parse)` → 아이콘 경로 → `Large(path)?.Png`. 파싱 실패 · 경로 없음 → null.
- 아이콘 경로: 보통은 `ExePath(hwnd)`. 그 exe가 `applicationframehost.exe`(UWP 창 틀)면 자식 창 가운데 프로세스가 다른 것(실제 앱)의 exe 경로를 쓴다. 틀 경로로는 기억하지 않는다. 실제 앱을 못 찾으면 null.

- [ ] **Step 1: 실패하는 검사**(`CheckFixtures` 첫머리, 기존 shell32 8×8 검사 옆): `AppIcons.Large(Path.Combine(Environment.SystemDirectory, "shell32.dll"))`가 null 아님, `source >= 48`(32px를 키운 게 아님), `png`를 base64로 풀면 PNG 서명, 너비 · 높이 128, 알파가 모두 0은 아님. `AppIcons.Large("")`는 null. 실패면 `FAIL OS 큰 아이콘 읽기`.
- [ ] **Step 2: 구현.** 큰 아이콘(256 또는 48 이상)을 먼저 찾고, 없을 때만 32px. 128×128 32bpp DIB에 `DrawIconEx`(기존 `Render`의 검정 · 흰 바탕 알파 계산 재사용)로 그린 뒤 PNG로 인코딩. `Read`처럼 경로별 기억(128개), 네트워크 드라이브 건너뜀. 새 NuGet 패키지는 더하지 않는다(PNG 인코딩이 필요하면 직접 작성: IHDR · IDAT(zlib, `System.IO.Compression.ZLibStream`) · IEND, CRC32는 `System.IO.Hashing`이 없으면 직접 표).
- [ ] **Step 3: 확인.** 이 Mac에는 dotnet이 없다. `check.yml`은 `main` 푸시와 PR에서만 돈다. 그래서 브랜치 푸시 + PR(사용자 승인 뒤) 후 Windows CI `win-driver` 잡의 `pnpm build:win` · `pnpm check:win`이 PASS여야 한다. 실패하면 CI 로그로 고친다.
- [ ] **Step 4:** Commit `feat(win-driver): appIcon — exe 큰 아이콘 128px PNG`.

### Task 5: 화면 — 목록 칸에 진짜 아이콘 (model: sonnet)

**Files:**

- Create: `apps/client/src/renderer/hooks/useWindowIcons.ts`
- Modify: `apps/client/src/renderer/screens/PickerScreen.tsx`, `PickerScreen.css`
- Test: `apps/client/test/pickerScreen.test.tsx`

**Interfaces:**

- Consumes: `api.getAppIcon`, Task 1의 `FAKE_APP_ICON`.
- Produces: `useWindowIcons(api: CubeSpaceApi, snapshot: Snapshot | null): ReadonlyMap<WindowId, string | null>`. `snapshot.picker?.kind === "window"`일 때 `items` 중 `NONE`이 아니고 아직 모르는(묻는 중 포함) id만 묻는다. 거절은 null로 둔다. `snapshot.windows`에 없는 id는 지운다. 목록이 새로 뜰 때(picker가 null → 있음) null인 id는 한 번 다시 묻는다(core가 다시 붙었을 수 있다). 늦게 온 답은 그 id가 아직 `snapshot.windows`에 있고 그 요청이 그 id의 마지막 요청일 때만 반영한다.

- [ ] **Step 1: 실패하는 테스트** (`withList`의 w1–w3를 `OK.windows`에 있는 id로 맞추거나 snapshot `windows`에 넣는다):
  - "아이콘을 받은 칸은 img로 그린다": `waitFor`로 `img`가 나타날 때까지 기다린 뒤 `options[0]!.querySelector("img")!.getAttribute("src")).toBe(FAKE_APP_ICON)`, `alt`는 `""`(칸 `aria-label`이 이름을 준다).
  - "거절되면 도트 그림": 손으로 끝내는 약속을 돌려주는 `getAppIcon`을 두고, 거절시킨 뒤 `await act(...)`로 처리를 마치고 `img` 없음 · `.ledm` 있음. null로 끝낸 경우도 같은 검사.
  - "묶지 않음 칸은 묻지 않는다": 창 목록에서 `getAppIcon` `vi.fn` 호출 인자 목록이 정확히 `["w1","w2","w3"]`(순서 무관), `"none"` 없음.
  - "프리셋 고르기는 묻지 않는다": `kind: "usage"` 목록 → 호출 0.
  - "아는 창은 다시 묻지 않는다": 같은 picker로 snapshot을 두 번 밀어도 호출 3.
  - "목록이 다시 뜨면 null 창만 다시 묻는다": w2만 null → picker null로 닫고 다시 열면 추가 호출은 `["w2"]`뿐.
  - "닫힌 창의 늦은 답은 버린다": w1 답을 쥔 채 snapshot `windows`에서 w1을 빼고 답을 풀면, 다시 w1이 들어와도 그 답이 그려지지 않고 새로 묻는다.
- [ ] **Step 2:** `pnpm --filter @cubespace/client test pickerScreen` → FAIL.
- [ ] **Step 3:** 구현. `PickerScreen`의 `icon(item)`에서 `picker.kind === "window"`이고 기억에 문자열이 있으면 `<img className="papp" src={...} alt="" draggable={false} />`, 아니면 지금 코드. CSS `.picklist .ptiles .papp`는 `.aic`와 같은 크기(`calc(var(--tile) * 88 / 112)`), `object-fit: contain`, 선택 안 된 칸 `opacity: 0.86`은 `.aic`와 같게.
- [ ] **Step 4:** `pnpm --filter @cubespace/client test && pnpm -r typecheck && pnpm -r lint && pnpm format:check` → PASS.
- [ ] **Step 5:** Commit `feat(client): 창 고르기 목록에 OS 앱 아이콘`.

### Task 6: 전체 확인

- [ ] `pnpm -r --workspace-concurrency=1 test`, `pnpm -r typecheck`, `pnpm -r lint`, `pnpm format:check`, `pnpm test:mac`, `pnpm check:mac` 모두 PASS.
- [ ] Mac 실제 경로: 빌드한 MacDriver를 띄운 앱(실제 Mac 드라이버 사용, 가짜 창 `fakeWin`이 아님)에서 창 고르기 목록이 진짜 아이콘을 그리는지 본다. 패드는 pad-sim 가상 패드만 쓴다. 손 확인이 막히면 core 로그로 `listWindows`가 준 창 id에 `appIcon` 답이 PNG인지 확인한다.
- [ ] Windows: 사용자가 실제 PC에서 Chrome · 메모장 · 탐색기 · VS Code 칸을 눈으로 확인.
