import catalog from "./app-icons-v1.json";

// 사용자 그림에 쓰는 기존 앱 이름은 보존하고, 기본 도안을 찾을 때만 실행 파일·표시 이름의 차이를 맞춘다.
const names = new Map(Object.keys(catalog).map((name) => [name.toLowerCase(), name]));
const aliases = new Map(
  Object.entries({
    "google chrome": "Chrome",
    "microsoft edge": "Edge",
    "com.microsoft.edgemac": "Edge",
    kakaotalk: "카카오톡",
    obsidian: "옵시디언",
    githubdesktop: "GitHub Desktop",
    "docker desktop backend": "Docker Desktop",
    obs64: "OBS Studio",
    obs: "OBS Studio",
    zoom: "Zoom",
    "zoom.us": "Zoom",
    "ms-teams": "Teams",
    "microsoft teams": "Teams",
    "microsoft outlook": "Outlook",
    "microsoft onenote": "OneNote",
    "adobe photoshop": "Photoshop",
    "adobe illustrator": "Illustrator",
    "adobe premiere pro": "Premiere Pro",
    hwp: "한글",
    calculatorapp: "계산기",
    calculator: "계산기",
    systemsettings: "설정",
    snippingtool: "캡처 도구",
    screenclippinghost: "캡처 도구",
    firefox: "Firefox",
  }),
);
export function iconName(name: string): string {
  const key = name.toLowerCase();
  return names.get(key) ?? aliases.get(key) ?? name;
}
