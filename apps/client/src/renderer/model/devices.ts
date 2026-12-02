import { LIFT_HOLD_SEC, type Cube, type Snapshot } from "@cubespace/protocol";
import { winOf } from "./cubeColor";

// 스냅샷 → 지금 화면의 큐브 자리 · 상태 · 판정 문장. 조건과 순서는 명세 13.7절의 두 표.

export const BATT_WARN = 30; // 배터리 경고 기준(%)

export type Place = "pad" | "dock" | "desk";
export type DevKind = "ok" | "lift" | "lost" | "unk" | "chg" | "hold"; // 시안의 상태 클래스 이름
export type CubeView = { cube: Cube; place: Place; kind: DevKind; text: string };

// 마지막으로 안 자리: xy가 있으면 패드, docked면 도크, 아니면 책상 위
function placeOf(c: Cube): Place {
  if (c.xy) return "pad";
  return c.docked ? "dock" : "desk";
}

export function cubeView(s: Snapshot, c: Cube): CubeView {
  const v = (place: Place, kind: DevKind, text: string): CubeView => ({ cube: c, place, kind, text });
  if (s.pad.session === "lost") return v(placeOf(c), "unk", "알 수 없음");
  if (c.link === "down") {
    // 끊긴 이유로 가린다: 실물 큐브는 도크에 올리면 바로 잠들고, 120초 쉬어도 잠들어 무선이 꺼진다
    if (c.downReason === "dock") return v("dock", "chg", c.battPct === 100 ? "충전 끝" : "충전 중");
    if (c.downReason === "sleep") return v("desk", "unk", "잠듦");
    if (c.downReason === "lowVolt") return v("desk", "lost", "배터리 없음");
    return v("desk", "lost", "연결 끊김");
  }
  if (c.state === "lifted") return v("pad", "lift", "살짝 뜸");
  if (c.xy) return v("pad", "ok", "패드 위");
  if (c.docked) {
    if (c.battPct === 100) return v("dock", "chg", "충전 끝");
    return c.charging ? v("dock", "chg", "충전 중") : v("dock", "hold", "충전 멈춤");
  }
  return v("desk", "ok", "책상 위");
}

export type Verdict = {
  level: "ok" | "warn" | "bad";
  title: string;
  body: string;
  tip?: string;
  action?: "register" | "access";
};

const names = (cs: Cube[]) => cs.map((c) => c.name);

export function verdict(s: Snapshot): Verdict {
  if (s.cubes.length === 0) {
    return { level: "warn", title: "등록한 큐브가 없어요", body: "설정에서 큐브를 등록해 주세요.", action: "register" };
  }
  if (s.pad.session === "lost") {
    return {
      level: "bad",
      title: "패드가 PC와 연결돼 있지 않아요",
      body: "USB 선을 확인해 주세요. 창은 마지막 배치 그대로 멈춰 있어요.",
    };
  }
  if (s.winIssue === "access") {
    return {
      level: "bad",
      title: "창을 옮기려면 손쉬운 사용 권한이 필요해요",
      body: "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 요청 창에 나온 항목(앱을 띄운 터미널이나 Electron일 수 있어요)을 켜 주세요. 켜면 몇 초 안에 창 목록이 떠요.",
      action: "access",
    };
  }
  if (s.winIssue === "unsupported") {
    return { level: "bad", title: "이 macOS에서는 창을 옮길 수 없어요", body: "창 번호를 얻는 기능을 찾지 못했어요." };
  }
  // 도크에서 잠듦 · 쉬다 잠듦은 문제가 아니다. 이유를 모르는 끊김은 무선 끊김으로 본다
  const down = s.cubes.filter((c) => c.link === "down");
  const lost = down.filter((c) => (c.downReason ?? "link") === "link");
  if (lost.length > 0) {
    const last = lost.length === 1 ? lost[0]!.battPct : null;
    return {
      level: "bad",
      title: `큐브 ${names(lost).join(", ")}와 연결이 끊겼어요`,
      body:
        last === null
          ? "도크에 올리면 충전되면서 다시 연결돼요."
          : `마지막 배터리가 ${last}%였어요. 도크에 올리면 충전되면서 다시 연결돼요.`,
    };
  }
  const empty = down.filter((c) => c.downReason === "lowVolt");
  if (empty.length > 0) {
    return {
      level: "bad",
      title: `큐브 ${names(empty).join(", ")}의 배터리가 다 됐어요`,
      body: "도크에 올리면 충전돼요. 맡고 있던 창은 그대로 두고 배정만 풀었어요.",
    };
  }
  const asking = s.cubes.filter((c) => c.ai?.phase === "ask");
  if (asking.length > 0) {
    return {
      level: "warn",
      title: `큐브 ${names(asking).join(", ")}의 GPT가 묻고 있어요`,
      body: `${asking[0]!.ai!.ask!.q} 큐브를 한 번 두드리면 예, 두 번 두드리면 아니오예요.`,
    };
  }
  const failed = s.cubes.filter((c) => c.ai?.phase === "fail");
  if (failed.length > 0) {
    return {
      level: "bad",
      title: `큐브 ${names(failed).join(", ")}의 작업이 실패로 멈췄어요`,
      body: "큐브 윗면에 에러 눈이 보여요. 다시 시키면 꺼져요.",
    };
  }
  const views = s.cubes.map((c) => cubeView(s, c));
  const hold = views.filter((v) => v.kind === "hold").map((v) => v.cube.name);
  if (hold.length > 0) {
    const who = hold.length === 1 ? hold[0]! : `${hold.slice(0, -1).join(", ")}와 ${hold[hold.length - 1]}`;
    return {
      level: "warn",
      title: "도크가 충전을 멈췄어요",
      body: `큐브 ${who}가 도크에 있는데 충전되지 않아요. 도크 어댑터를 확인해 주세요.`,
    };
  }
  const lifted = s.cubes.filter((c) => c.state === "lifted");
  if (lifted.length > 0) {
    // AI 모드 큐브의 창은 내려 둔 채 기억만 하므로 창 이름을 말하지 않는다
    const w = lifted.length === 1 && lifted[0]!.mode === "window" ? winOf(s, lifted[0]!) : null;
    return {
      level: "warn",
      title: `큐브 ${names(lifted).join(", ")}가 살짝 떴어요`,
      body: `${LIFT_HOLD_SEC}초 안에 다시 닿으면 ${w ? `${w.app} 창이 그대로 있어요.` : "그대로예요."}`,
    };
  }
  const count = (p: Place) => views.filter((v) => v.place === p).length;
  const where = (
    [
      ["패드 위에", "pad"],
      ["도크에", "dock"],
      ["책상 위에", "desk"],
    ] as const
  )
    .filter(([, p]) => count(p) > 0)
    .map(([label, p]) => `${label} ${count(p)}개`);
  const asleep = down.filter((c) => c.downReason === "sleep");
  const low = s.cubes.filter((c) => c.battPct !== null && c.battPct <= BATT_WARN && !c.docked);
  const out: Verdict = {
    level: "ok",
    title:
      asleep.length > 0
        ? `패드와 큐브 ${s.cubes.length - asleep.length}개가 연결됐어요`
        : `패드와 큐브 ${s.cubes.length}개 모두 연결됐어요`,
    body:
      `${where.join(", ")} 있어요.` +
      (asleep.length > 0 ? ` 큐브 ${names(asleep).join(", ")}는 잠들어 있어요. 집으면 깨어나요.` : ""),
  };
  if (low.length === 1) {
    out.tip = `큐브 ${low[0]!.name}는 배터리가 ${low[0]!.battPct}%예요. 도크에 올려 두세요.`;
  } else if (low.length > 1) {
    out.tip = `큐브 ${names(low).join(", ")}는 배터리가 ${BATT_WARN}% 이하예요. 도크에 올려 두세요.`;
  }
  return out;
}
