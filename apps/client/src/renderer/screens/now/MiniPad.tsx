import type { Zone } from "../../model/zones";
import { zoneRect } from "./zoneRect";

// 연결 줄의 작은 패드 그림(시안 miniPad()): 검정 판에 창 자리 테두리만
export function MiniPad({ zs }: { zs: Zone[] }) {
  return (
    <svg className="minipad" viewBox="0 0 223 140" aria-hidden="true">
      <rect width="223" height="140" rx="12" fill="url(#gBody)" />
      <rect x="4" y="3" width="215" height="134" rx="9" fill="#050506" />
      {zs.map((z, i) => {
        const r = zoneRect(z);
        return r && <rect key={i} {...r} fill="none" strokeWidth="5" style={{ stroke: z.color }} />;
      })}
    </svg>
  );
}
