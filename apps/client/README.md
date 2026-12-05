# client

CUBE SPACE 화면과 트레이. Electron + React + TypeScript. 설치 · 실행은 루트 [README](../../README.md).

| 명령               | 하는 일                                                                       |
| ------------------ | ----------------------------------------------------------------------------- |
| `pnpm dev`         | 개발 모드로 앱 실행(core를 미리 빌드해 둬야 해서 보통 루트 `pnpm dev`를 쓴다) |
| `pnpm build`       | `out/`에 빌드                                                                 |
| `pnpm preview`     | 빌드한 앱을 실행                                                              |
| `pnpm preview:web` | 화면만 브라우저에서 연다(가짜 API, `http://127.0.0.1:5199/`)                  |
| `pnpm check`       | lint · typecheck · test                                                       |

화면은 셋(지금 `/home` · 프리셋 `/presets` · 설정 `/settings`)이다. 같은 화면 묶음을 `?picker=1`로 열면 큐브를 돌릴 때 뜨는 고르기 바, `?ai=<칸>`으로 열면 AI 큐브의 AI 창이 된다.

## 폴더

```
src/main/        Electron 메인: core 띄우기 · 중계(ipc) · 트레이 · 고르기 바 창 · AI 창
src/preload/     renderer에 여는 window.cubeSpace(화면 API) · window.cubeShell(앱 main이 맡는 일)
src/renderer/    React 화면
  screens/       화면(NowScreen · PresetsScreen · SettingsScreen · PickerScreen · AiScreen)과
                 now/ · presets/ · settings/ · ai/ 의 화면 전용 부품
  model/         스냅샷 → 화면 값 계산(순수 함수)
  cube/          큐브 · 패드 LED 도안과 부품
  parts/         Seg · Switch · Toast · Pop · 큐브 얼굴 등 공용 부품
  layout/        AppLayout · TopBar · 탭(nav.ts)
  hooks/         useSnapshot · useTheme · useToast · 끌기 · 움직임 …
  styles/        토큰(색 · 다크/라이트) · 글꼴 · 기본 · 공용 부품 CSS
  dev/           가짜 API · 견본 상태(테스트와 preview:web이 쓴다)
test/            Vitest 테스트
```

화면 시안은 루트 `docs/app-screens.html`(지금 · 프리셋 · 설정 · AI 창)이다. 고르기 바는 `docs/pad-home.html`을 따른다.
