# 앱 아이콘 8×8 대조

기본 앱 51종의 참고 이미지와 이전 도안을 나란히 확인했다. 형상·방향·배경색 또는 제품 구분이 특히 달랐던 37종을 수정했고, 식별 특징이 남아 있는 14종은 기존 도안을 유지했다.

![참고 이미지, 이전 도안, 반영한 도안을 앱별로 배치한 비교표](previews/app-icon-audit.png)

설치본 20종은 앱 번들에 지정된 아이콘을 사용했다. 28종은 제작사 리소스, 앱스토어에 게시한 이미지, 또는 제품 사이트의 아이콘을 사용했다. ChatGPT는 사용자가 제공한 흑백 매듭 로고를 사용했다. 파일 탐색기와 설정의 컬러 그림은 Windows 11을 재현한 제3자 자료이며 참고용이다. Claude CLI 행은 공식 문서 사이트 아이콘에 해당한다. 플랫폼·버전에 따라 배경이나 색이 다를 수 있으며, 8×8에서는 작은 글자와 가는 곡선을 단순화했다.

| 앱               | 결과 | 대조한 특징                               | 참고 이미지 출처                                                                                                        |
| ---------------- | ---- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 메모장           | 수정 | 파란 표지와 위쪽 제본                     | [제품 이미지](https://apps.microsoft.com/detail/9MSMLRH6LZF3?hl=en-US&gl=US)                                            |
| 그림판           | 수정 | 파란 팔레트와 붓                          | [제품 이미지](https://apps.microsoft.com/detail/9PCFS5B6T72H?hl=en-US&gl=US)                                            |
| 파일 탐색기      | 수정 | 노란 폴더 아래 파란 손잡이                | [Windows 11 참고 자료](https://raw.githubusercontent.com/blueedgetechno/win11React/master/public/img/icon/explorer.png) |
| Everything       | 수정 | 손잡이 방향과 돋보기 중앙                 | [제품 이미지](https://www.voidtools.com/favicon.ico)                                                                    |
| VS Code          | 유지 | 파란 리본                                 | Visual Studio Code.app · 1.149.0 (com.microsoft.VSCode)                                                                 |
| Claude           | 수정 | 주황색 바탕의 밝은 방사형 기호            | Claude.app · 18.35363.2 (com.anthropic.claudefordesktop)                                                                |
| Claude CLI       | 수정 | 문서 아이콘의 어두운 바탕과 주황색 방사선 | [공식 문서 사이트](https://code.claude.com/docs/en/overview)                                                            |
| Windows Terminal | 수정 | 무채색 창과 밝은 명령 프롬프트            | [제품 이미지](https://apps.microsoft.com/detail/9N0DX20HK701?hl=en-US&gl=US)                                            |
| Chrome           | 유지 | 세 색의 원과 파란 중심                    | Google Chrome.app · 158.0.8127.108 (com.google.Chrome)                                                                  |
| Edge             | 수정 | 파랑에서 청록으로 이어지는 소용돌이       | [제품 이미지](https://apps.apple.com/us/app/microsoft-edge/id1288723196)                                                |
| 카카오톡         | 유지 | 노란 배경과 짙은 말풍선                   | KakaoTalk.app · 26.4.1 (com.kakao.KakaoTalkMac)                                                                         |
| Discord          | 수정 | 보라색 바탕, 흰 컨트롤러와 두 눈          | Discord.app · 0.0.419 (com.hnc.Discord)                                                                                 |
| Slack            | 수정 | 네 색의 막대와 점 위치                    | Slack.app · 4.51.180 (com.tinyspeck.slackmacgap)                                                                        |
| Spotify          | 유지 | 초록 원과 세 줄                           | [제품 이미지](https://apps.apple.com/us/app/spotify-music-and-podcasts/id324684580)                                     |
| Notion           | 수정 | 입체 테두리와 N                           | Notion.app · 7.44.1 (notion.id)                                                                                         |
| 옵시디언         | 수정 | 비대칭 보라색 결정의 면                   | Obsidian.app · 1.12.7 (md.obsidian)                                                                                     |
| Excel            | 수정 | 초록색 층과 왼쪽 X                        | Microsoft Excel.app · 16.96.1 (com.microsoft.Excel)                                                                     |
| Word             | 수정 | 파란 문서 층과 왼쪽 문자                  | Microsoft Word.app · 16.96.2 (com.microsoft.Word)                                                                       |
| PowerPoint       | 수정 | 원형 차트와 왼쪽 P                        | Microsoft PowerPoint.app · 16.96.1 (com.microsoft.Powerpoint)                                                           |
| Visual Studio    | 수정 | VS Code와 구분되는 보라색 리본            | [제품 이미지](https://visualstudio.microsoft.com/wp-content/uploads/2021/10/Product-Icon.svg)                           |
| IntelliJ IDEA    | 수정 | 여러 색상의 테두리와 검정 패널            | [제품 이미지](https://resources.jetbrains.com/storage/products/intellij-idea/img/meta/intellij-idea_logo_300x300.png)   |
| PyCharm          | 수정 | 초록·노랑 바탕과 검정 패널                | [제품 이미지](https://resources.jetbrains.com/storage/products/pycharm/img/meta/pycharm_logo_300x300.png)               |
| Android Studio   | 수정 | 안드로이드 머리, 파란 컴퍼스, 흰 배지     | [제품 이미지](https://developer.android.com/static/studio/images/new-studio-logo-1_1920.png)                            |
| Unity            | 수정 | 세 방향으로 나뉘는 입체 도형              | [제품 이미지](https://unity.com/)                                                                                       |
| Blender          | 수정 | 주황색 팔과 흰 테두리 안의 푸른 중심      | Blender.app · 5.1.0 (org.blenderfoundation.blender)                                                                     |
| GitHub Desktop   | 수정 | 보라색 배경과 원형 Octocat                | [제품 이미지](https://raw.githubusercontent.com/desktop/desktop/development/app/static/logos/prod/icon-logo.ico)        |
| Docker Desktop   | 수정 | 파란 바탕, 흰 고래와 컨테이너             | Docker.app · 4.56.0 (com.docker.docker)                                                                                 |
| Postman          | 유지 | 주황 원과 대각선 기호                     | [제품 이미지](https://voyager.postman.com/logo/postman-logo-icon-orange.svg)                                            |
| ChatGPT          | 수정 | 흰 바탕과 검은 매듭의 명암                | [제공된 로고와 8×8](previews/chatgpt-led.png)                                                                           |
| Gemini           | 수정 | 빨강·노랑·초록·파랑 네 방향의 별          | Gemini.app · 1.144.7.1478 (com.google.GeminiMacOS)                                                                      |
| Firefox          | 수정 | 꼬리와 보라색 중심의 색 대비              | [제품 이미지](https://raw.githubusercontent.com/mozilla-firefox/firefox/main/browser/branding/official/default128.png)  |
| YouTube          | 유지 | 빨간 영상 버튼과 흰 삼각형                | [제품 이미지](https://apps.apple.com/us/app/youtube/id544007664)                                                        |
| Netflix          | 수정 | 검정 바탕의 빨간 접힌 리본 N              | [제품 이미지](https://apps.apple.com/us/app/netflix/id363590051)                                                        |
| Twitch           | 수정 | 검정 테두리와 흰 말풍선, 두 눈            | [제품 이미지](https://apps.apple.com/us/app/twitch-live-streaming/id460177396)                                          |
| Steam            | 유지 | 원 안의 기계 연결부                       | [제품 이미지](https://store.steampowered.com/favicon.ico)                                                               |
| OBS Studio       | 수정 | 원 테두리와 세 갈래 회전 모양             | [제품 이미지](https://raw.githubusercontent.com/obsproject/obs-studio/master/cmake/bundle/windows/obs-studio.ico)       |
| VLC              | 유지 | 주황·흰색 교통 콘                         | [제품 이미지](https://raw.githubusercontent.com/videolan/vlc/master/share/icons/256x256/vlc.png)                        |
| Zoom             | 수정 | 설치본의 파란 배경과 가로형 워드마크      | zoom.us.app · 7.1.9 (88375) (us.zoom.xos)                                                                               |
| Teams            | 수정 | 왼쪽 T와 사람 실루엣                      | Microsoft Teams.app · 26261.303.5165.1465 (com.microsoft.teams2)                                                        |
| Outlook          | 수정 | 봉투의 접힌 면과 왼쪽 O                   | Microsoft Outlook.app · 16.113.4 (com.microsoft.Outlook)                                                                |
| OneNote          | 수정 | 보라색 노트의 면과 왼쪽 글자              | Microsoft OneNote.app · 16.113.4 (com.microsoft.onenote.mac)                                                            |
| 한글             | 수정 | 왼쪽 한글 기호와 오른쪽 파란 줄           | Hancom Office HWP.app · 12.30.0 (com.hancom.office.hwp12.mac.general)                                                   |
| Telegram         | 유지 | 청색 원과 종이비행기                      | [제품 이미지](https://apps.apple.com/us/app/telegram-messenger/id686449807)                                             |
| WhatsApp         | 유지 | 초록 말풍선과 전화기                      | [제품 이미지](https://apps.apple.com/us/app/whatsapp/id310633997)                                                       |
| Figma            | 유지 | 두 열에 쌓인 다섯 색                      | Figma.app · 126.9.11 (com.figma.Desktop)                                                                                |
| Photoshop        | 유지 | 짙은 청색 바탕의 Ps                       | [제품 이미지](https://main--cc--adobecom.aem.live/cc-shared/assets/img/product-icons/svg/photoshop-64.svg)              |
| Illustrator      | 유지 | 짙은 갈색 바탕의 Ai                       | [제품 이미지](https://main--cc--adobecom.aem.live/cc-shared/assets/img/product-icons/svg/illustrator-64.svg)            |
| Premiere Pro     | 유지 | 짙은 남색 바탕의 Pr                       | [제품 이미지](https://main--cc--adobecom.aem.live/cc-shared/assets/img/product-icons/svg/premiere-pro-64.svg)           |
| 계산기           | 수정 | 푸른 표시창과 오른쪽 연산 키              | [제품 이미지](https://apps.microsoft.com/detail/9WZDNCRFHVN5?hl=en-US&gl=US)                                            |
| 설정             | 수정 | 회색 톱니와 파란 중심                     | [Windows 11 참고 자료](https://raw.githubusercontent.com/blueedgetechno/win11React/master/public/img/icon/settings.png) |
| 캡처 도구        | 수정 | 점선 사각형과 파란 가위                   | [제품 이미지](https://apps.microsoft.com/detail/9MZ95KL8MR0L?hl=en-US&gl=US)                                            |
