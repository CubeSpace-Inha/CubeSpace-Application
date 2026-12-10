import type { Slot, Snapshot } from "@cubespace/protocol";
import { cubeView, type DevKind } from "../renderer/model/devices";

export type DeviceStatus = {
  title: string;
  subtitle: string;
  state: "up" | "down" | "waiting";
  cubes: { slot: Slot; name: string; kind: DevKind; text: string; pct: number | null; linked: boolean }[];
};
// 펼친 위젯 크기. 홈처럼 패드를 왼쪽에 두고 큐브는 한 줄에 3대까지, 넘으면 두 줄로 놓는다.
export function widgetSize(cubes: number) {
  const cols = Math.min(Math.max(cubes, 1), 3);
  const rows = cubes > 3 ? 2 : 1;
  return { cols, rows, width: Math.max(256, 64 + (1 + cols) * 92), height: rows === 2 ? 240 : 156 };
}
export const waitingStatus: DeviceStatus = { title: "장치 확인 중", subtitle: "", state: "waiting", cubes: [] };

export function deviceStatus(snapshot: Snapshot | null): DeviceStatus {
  if (!snapshot || snapshot.pad.session === "lost") {
    return { title: snapshot ? "패드 연결 끊김" : "서비스 연결 끊김", subtitle: "", state: "down", cubes: [] };
  }
  const cubes = snapshot.cubes.map((cube) => {
    const { kind, text } = cubeView(snapshot, cube);
    return { slot: cube.slot, name: cube.name, kind, text, pct: cube.battPct, linked: cube.link === "up" };
  });
  const connected = cubes.filter((c) => c.linked).length;
  return {
    title: "패드 연결",
    subtitle: cubes.length ? `큐브 ${connected}/${cubes.length}대 연결` : "등록된 큐브 없음",
    state: "up",
    cubes,
  };
}

export function trayStatus({ title, subtitle, cubes }: DeviceStatus): string[] {
  if (!cubes.length) return subtitle ? [title, subtitle] : [title];
  return [
    title + " · " + subtitle,
    ...cubes.map(({ name, kind, text, pct, linked }) => {
      if (!linked) return `${name} ${text}${pct === null ? "" : ` · 마지막 ${pct}%`}`;
      const charging = kind === "chg" || kind === "hold" ? text + " " : "";
      return `${name} ${charging}${pct === null ? "잔량 미확인" : `${pct}%`}`;
    }),
  ];
}
