import type { CubeSpaceApi, Slot } from "@cubespace/protocol";
import type { ShellApi } from "../../shell";
import { useSnapshot } from "../hooks/useSnapshot";

// 큐브 칸에 뜨는 AI 창(?ai=<슬롯>). 자리만 잡아 둔 것으로, 본문은 뒤 태스크가 채운다
export function AiScreen({ api, slot }: { api: CubeSpaceApi; shell: ShellApi; slot: Slot }) {
  const { snapshot } = useSnapshot(api);
  const cube = snapshot?.cubes.find((c) => c.slot === slot);
  return <main className="ai">{cube?.name ?? ""}</main>;
}
