import {
  aiCell,
  settingLabel,
  stageRunSettings,
  usageStageAccess,
  type PresetSettings,
  type AiPhase,
  type AiRun,
  type AiStageRef,
  type Cube,
  type Slot,
  type Snapshot,
} from "@cubespace/protocol";

// AI 창(?ai=<슬롯>)이 그릴 값. 스냅샷에서 셈만 하고 화면 글자는 컴포넌트가 붙인다.
export type AiState = "noCodex" | "noAccount" | "noPreset" | "ready" | AiPhase;
export type AiSkillRow = { id: string; name: string; ok: boolean }; // ok = 받아 둠
export type AiView = {
  cube: Cube | null;
  state: AiState;
  name: string; // 프리셋 이름. 작업이 있으면 작업에 담긴 것
  scope: string; // 범위 글("전체 과정", "기획만")
  pipe: { key: string; title: string; on: boolean; now: boolean; done: boolean }[];
  stage: AiStageRef | null; // 머리 · 안내가 보이는 과정: 작업이 있으면 그 작업의 지금 과정, 없으면 지금 줄의 첫 과정
  tasks: string[]; // 표시하는 과정의 할 일. 시작한 작업은 당시의 지시를 따른다
  canChooseProgression: boolean;
  small: boolean; // 단계 하나인 프리셋
  ai: AiRun | null;
  cell: string; // "화면 왼쪽 절반" 같은 칸 이름. 칸이 없으면 ""
  // 입력칸 줄이 보이는 과정: 일하는 동안(run · ask)은 하는 중인 과정, 아니면 다음에 보내면 시킬 작업(지금 줄)의 첫 과정
  input: AiStageRef | null;
  skills: AiSkillRow[]; // input에 붙은 스킬(스킬 단추 · 목록 · $ 고르기)
  // 일하지 않을 때 다음에 보내면 돌 모든 과정의 스킬 중 받을 수 있는데 아직 받지 않은 것(보내기 전에 묻는다)
  missing: { id: string; name: string }[];
  noPreset: boolean; // 일하지 않는데 지금 줄이나 그 프리셋이 없다: 보낼 수 없다
  runSettings?: PresetSettings;
  folder: string; // 작업 폴더의 마지막 이름(일하는 동안은 그 작업의 것, 그 밖은 다음 작업이 쓸 설정의 것). 없으면 ""
  effort: 0 | 1 | 2;
  effortEdit: boolean;
};

// 일하는 중이고 하는 중인 줄이 없으면(말이 나오기 직전) "생각하는 중"
export const thinking = (ai: AiRun): boolean =>
  ai.phase === "run" && !ai.flow.some((f) => (f.kind === "act" || f.kind === "skill") && f.busy);

const EPS = 1e-9;

// 정규화 사각형 [x0, y0, x1, y1]을 화면 칸 이름으로
export const cellName = ([x0, y0, x1, y1]: [number, number, number, number]): string => {
  const h = x0 <= EPS && x1 >= 1 - EPS ? "" : x1 <= 0.5 + EPS ? "왼쪽" : x0 >= 0.5 - EPS ? "오른쪽" : "가운데";
  const v = y0 <= EPS && y1 >= 1 - EPS ? "" : y1 <= 0.5 + EPS ? "위" : y0 >= 0.5 - EPS ? "아래" : "가운데";
  if (!h && !v) return "화면 전체";
  return `화면 ${[h, v].filter(Boolean).join(" ")} ${h && v ? "칸" : "절반"}`;
};

// 작업에 담긴 과정으로 만든 범위 글(settingLabel과 같은 모양)
const runScope = (a: AiRun): string =>
  a.stage === "all" ? (a.stages.length === 1 ? a.stages[0]!.title : "전체 과정") : `${a.stages[0]?.title ?? a.stage}만`;

export function aiView(s: Snapshot, slot: Slot): AiView {
  const cube = s.cubes.find((c) => c.slot === slot) ?? null;
  const ai = cube?.ai ?? null;
  const set = cube?.settings[cube.current];
  const nu = set && s.usages.find((x) => x.id === set.usage); // 지금 줄의 프리셋: 다음에 보내면 시킬 작업
  const u = ai ? s.usages.find((x) => x.id === ai.usage) : nu; // 작업이 있으면 그 작업의 프리셋만(지워졌으면 없음)
  const cur = ai ? undefined : nu; // 작업이 없을 때 쓰는 지금 줄의 프리셋
  const range = nu && set ? nu.stages.filter((x) => set.stage === "all" || x.key === set.stage) : [];
  const first = range[0];
  const next: AiStageRef | null =
    nu && first
      ? {
          key: first.key,
          title: first.title,
          access: usageStageAccess(nu, first, s.frames) ?? first.access,
          skills: [...first.skills],
          ...stageRunSettings(first),
        }
      : null;

  let state: AiState;
  if (ai) state = ai.phase;
  else if (s.account.state === "none") state = "noCodex";
  else if (s.account.state !== "on") state = "noAccount";
  else if (!cur || !set) state = "noPreset";
  else state = "ready";

  let pipe: AiView["pipe"] = [];
  let stage: AiStageRef | null = null;
  let tasks: string[] = [];
  if (ai) {
    const keys = ai.stages.map((x) => x.key);
    const nowKey = ai.stages[Math.min(ai.at, ai.stages.length - 1)]?.key;
    const fin = ai.phase === "done";
    const all = ai.stage !== "all" && u?.stages.some((x) => x.key === ai.stage) ? u.stages : ai.stages;
    pipe = all.map((x) => {
      const k = keys.indexOf(x.key);
      const on = k >= 0;
      return {
        key: x.key,
        title: ai.stages[k]?.title ?? x.title,
        on,
        now: on && !fin && x.key === nowKey,
        done: on && (fin || k < ai.at),
      };
    });
    stage = ai.stages[Math.min(ai.at, ai.stages.length - 1)] ?? null;
    tasks = stage?.tasks ?? [];
  } else if (cur && set) {
    pipe = cur.stages.map((x) => ({
      key: x.key,
      title: x.title,
      on: range.includes(x),
      now: x === first,
      done: false,
    }));
    if (first) {
      stage = next;
      tasks = [...first.tasks];
    }
  }

  // 끝난 작업의 모습은 남아도, 입력칸 줄은 다음에 보내면 시킬 작업을 보인다(끝난 작업의 과정 · 스킬이 아니다)
  const working = ai?.phase === "run" || ai?.phase === "ask";
  const input = working ? stage : next;
  const skills = (input?.skills ?? [])
    .filter((id) => !s.settings.prefs.blockedSkills?.includes(id))
    .map((id) => {
      const sk = s.skills.find((x) => x.id === id);
      return { id, name: sk?.name ?? id, ok: !!sk?.installed };
    });
  const blocked = s.settings.prefs.blockedSkills ?? [];
  const missing = working
    ? []
    : [...new Set(range.flatMap((x) => x.skills))]
        .filter((id) => !blocked.includes(id))
        .flatMap((id) => {
          const k = s.skills.find((x) => x.id === id);
          return k && !k.installed && k.state !== "revoked" ? [{ id: k.id, name: k.name }] : [];
        });
  const place = cube ? s.layout.find((p) => p.window === aiCell(cube.mac4)) : undefined;
  // 폴더 표지도 입력칸 줄이라 일하는 동안만 그 작업의 폴더다
  const runSettings = working ? ai?.runSettings : nu?.runSettings;
  const folder =
    (working && ai ? ai.workDir : (runSettings?.workDir ?? s.settings.prefs.workDir))
      .split(/[\\/]/)
      .filter(Boolean)
      .at(-1) ?? "";

  return {
    cube,
    state,
    name: ai?.name ?? cur?.name ?? "",
    scope: ai ? runScope(ai) : cur && set ? settingLabel(cur, set.stage) : "",
    pipe,
    stage,
    tasks,
    canChooseProgression: set?.stage === "all" && range.length > 1,
    small: ai?.stage === "all" ? ai.stages.length === 1 : u?.stages.length === 1,
    ai,
    cell: place ? cellName(place.rect) : "",
    input,
    skills,
    missing,
    noPreset: !working && !nu,
    ...(runSettings && { runSettings }),
    folder,
    effort: cube?.effort ?? 1,
    effortEdit: !!cube?.effortEdit,
  };
}
