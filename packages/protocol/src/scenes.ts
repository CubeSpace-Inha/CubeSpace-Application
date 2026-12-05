// 큐브 장면 번호. 펌웨어 pic.h와 같고 한 번 정하면 바꾸지 않는다.
export type SceneInfo = { scene: number; name: string; group: "연결" | "움직임" | "두드림" | "배터리" | "그 밖" };

export const LIVE_SCENE = 0; // 지금 그림(저장 안 함)
export const ALL_SCENES = 255; // 지우기 명령에서만 쓴다

// 저장하는 장면 29개
export const SCENES: SceneInfo[] = [
  { scene: 1, name: "부팅", group: "연결" },
  { scene: 2, name: "깨어남", group: "연결" },
  { scene: 3, name: "오프라인(공중)", group: "연결" },
  { scene: 4, name: "오프라인(놓임)", group: "연결" },
  { scene: 5, name: "연결됨", group: "연결" },
  { scene: 6, name: "미지정", group: "연결" },
  { scene: 8, name: "찾는 중", group: "연결" },
  { scene: 9, name: "들림", group: "움직임" },
  { scene: 10, name: "잃음", group: "연결" },
  { scene: 11, name: "다이얼 왼 1", group: "움직임" },
  { scene: 12, name: "다이얼 왼 2", group: "움직임" },
  { scene: 13, name: "다이얼 오 1", group: "움직임" },
  { scene: 14, name: "다이얼 오 2", group: "움직임" },
  { scene: 22, name: "잠", group: "그 밖" },
  { scene: 23, name: "에러", group: "그 밖" },
  { scene: 24, name: "센서 오류", group: "그 밖" },
  { scene: 25, name: "흔들기", group: "움직임" },
  { scene: 26, name: "놓기", group: "움직임" },
  { scene: 30, name: "두드림 1", group: "두드림" },
  { scene: 31, name: "두드림 2", group: "두드림" },
  { scene: 32, name: "두드림 3", group: "두드림" },
  { scene: 33, name: "공중 두드림 2", group: "두드림" },
  { scene: 34, name: "공중 두드림 3", group: "두드림" },
  { scene: 35, name: "공중 두드림 4", group: "두드림" },
  { scene: 40, name: "배터리 1칸", group: "배터리" },
  { scene: 41, name: "배터리 2칸", group: "배터리" },
  { scene: 42, name: "배터리 3칸", group: "배터리" },
  { scene: 43, name: "배터리 4칸", group: "배터리" },
  { scene: 44, name: "배터리 5칸", group: "배터리" },
];

export function isStoredScene(n: number): boolean {
  return SCENES.some((s) => s.scene === n);
}
