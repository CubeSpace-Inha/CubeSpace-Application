import { iconName, SCENES } from "@cubespace/protocol";
import type { LedPick } from "./ledList";

const uses: [string, string[]][] = [
  ["문서·생산성", ["메모장", "Notion", "옵시디언", "Excel", "Word", "PowerPoint", "OneNote", "한글"]],
  ["소통·회의", ["카카오톡", "Discord", "Slack", "Zoom", "Teams", "Outlook", "Telegram", "WhatsApp"]],
  [
    "개발",
    [
      "VS Code",
      "Windows Terminal",
      "Visual Studio",
      "IntelliJ IDEA",
      "PyCharm",
      "Android Studio",
      "Unity",
      "GitHub Desktop",
      "Docker Desktop",
      "Postman",
    ],
  ],
  ["AI", ["Claude", "Claude CLI", "ChatGPT", "Gemini"]],
  ["디자인·제작", ["그림판", "Blender", "Figma", "Photoshop", "Illustrator", "Premiere Pro", "OBS Studio"]],
  ["웹 브라우저", ["Chrome", "Edge", "Firefox"]],
  ["미디어·게임", ["Spotify", "YouTube", "Netflix", "Twitch", "Steam", "VLC"]],
  ["시스템·도구", ["파일 탐색기", "Everything", "계산기", "설정", "캡처 도구"]],
];
const appUses = new Map(uses.flatMap(([group, apps]) => apps.map((app) => [app, group] as const)));
export const appUse = (app: string) => appUses.get(iconName(app)) ?? "기타 앱";
const aliases: Record<string, string> = {
  Chrome: "구글 크롬 Google Chrome",
  Edge: "마이크로소프트 엣지 Microsoft Edge",
  Firefox: "파이어폭스",
  카카오톡: "KakaoTalk 카톡",
  옵시디언: "Obsidian",
  "VS Code": "Visual Studio Code 비주얼 스튜디오 코드",
  Discord: "디스코드",
  Slack: "슬랙",
  YouTube: "유튜브",
  Netflix: "넷플릭스",
  ChatGPT: "챗지피티 챗GPT",
  Gemini: "제미나이",
  Claude: "클로드",
  "Claude CLI": "클로드 CLI",
  Figma: "피그마",
  Notion: "노션",
  Zoom: "줌",
  Teams: "팀즈",
  Spotify: "스포티파이",
  Excel: "엑셀",
  Word: "워드",
  PowerPoint: "파워포인트",
  Twitch: "트위치",
  Steam: "스팀",
  Photoshop: "포토샵",
  Telegram: "텔레그램",
  WhatsApp: "왓츠앱",
  메모장: "Notepad",
  그림판: "Paint",
  "파일 탐색기": "Explorer",
  계산기: "Calculator",
};
const sceneGroups = ["연결", "움직임", "두드림", "배터리", "그 밖"];
const searchable = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·]+/g, "");

export function ledCatalog(kind: LedPick["kind"], apps: string[], query: string, filter: string) {
  const isApp = kind === "app";
  const items = isApp
    ? apps.map((name) => ({ name, group: appUse(name), pick: { kind, app: name } as const }))
    : SCENES.map(({ name, group, scene }) => ({ name, group, pick: { kind, scene } as const }));
  const groups = (isApp ? [...uses.map(([g]) => g), "기타 앱"] : sceneGroups).filter(
    (g) => g === filter || items.some((i) => i.group === g),
  );
  const words = query.trim().split(/\s+/).map(searchable);
  const results = groups
    .filter((g) => !filter || filter === g)
    .map((group) => ({
      group,
      items: items.filter(({ name, group: g }) => {
        if (g !== group) return false;
        const extra = isApp && Object.hasOwn(aliases, name) ? aliases[name] : "";
        const value = searchable([name, group, extra].join(" "));
        return words.every((word) => value.includes(word));
      }),
    }))
    .filter((g) => g.items.length);
  return { groups, results };
}
