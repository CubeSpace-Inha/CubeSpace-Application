import type { Slot, Snapshot } from "@cubespace/protocol";
import { cubeView, type DevKind } from "../renderer/model/devices";

export type DeviceStatus = {
  title: string;
  subtitle: string;
  state: "up" | "down" | "waiting";
  cubes: { slot: Slot; name: string; kind: DevKind; text: string; pct: number | null; linked: boolean }[];
};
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
