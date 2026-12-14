import { useState } from "react";
import type { Cube, Snapshot } from "@cubespace/protocol";
import { Row } from "./Row";
import type { GroupProps } from "./GroupProps";

const short = (hash: string) => hash.slice(0, 8);
const two = (n: number) => String(n).padStart(2, "0");
// 12-14 15:32 (이 PC의 시각)
function stamp(ms: number) {
  const d = new Date(ms);
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const busy = (c: Cube) => c.ota?.state === "queued" || c.ota?.state === "sending" || c.ota?.state === "confirming";
const pct = (c: Cube) => (c.ota?.total ? Math.min(100, Math.floor(((c.ota.got ?? 0) / c.ota.total) * 100)) : 0);

function otaText(c: Cube) {
  switch (c.ota?.state) {
    case "queued":
      return "대기 중";
    case "sending":
      return `올리는 중 ${pct(c)}%`;
    case "confirming":
      return "확정 기다리는 중";
    case "confirmed":
      return "확정됨";
    case "rolledBack":
      return "이전 펌웨어로 돌아감";
    case "failed":
      return `실패: ${c.ota.reason ?? "알 수 없음"}`;
    default:
      return undefined;
  }
}

// 큐브 빌드 해시 · 해시 기록의 시각. 기록에 없으면 "처음 보는 빌드"(펌웨어 폴더가 없으면 기록도 없어 해시만)
function cubeBuild(s: Snapshot, c: Cube) {
  if (!c.fwHash) return "모름";
  if (!s.firmware) return short(c.fwHash);
  const at = s.firmware?.history?.[c.fwHash];
  return at === undefined ? `${short(c.fwHash)} (처음 보는 빌드)` : `${short(c.fwHash)} · ${stamp(at)}`;
}

// 설정 > 장치의 펌웨어 줄: 저장소 경로 · 최신 빌드 · 패드와 큐브의 빌드 해시 · 올리기
export function FirmwareRows({ s, api, fail }: GroupProps) {
  const saved = s.settings.prefs.firmwareDir;
  const [typed, setTyped] = useState(saved);
  const fw = s.firmware;
  const latest = fw?.hash;
  const ok = fw?.ok === true;
  const targets = s.cubes.filter((c) => c.link === "up" && c.fwHash && c.fwHash !== latest && !busy(c));
  return (
    <>
      <h3>펌웨어</h3>
      <Row title="펌웨어 저장소" desc="비워 두면 최신 빌드와 비교하지 않아요">
        <input
          type="text"
          className="path"
          aria-label="펌웨어 저장소 경로"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button
          type="button"
          className="btn sm"
          disabled={typed === saved}
          onClick={() => void api.setPrefs({ firmwareDir: typed.trim() }).catch(fail)}
        >
          바꾸기
        </button>
      </Row>
      {fw && (
        <Row
          title="최신 빌드"
          value={
            fw.ok && fw.hash
              ? `${short(fw.hash)}${fw.mtime ? ` · ${stamp(fw.mtime)}` : ""}`
              : `올바르지 않음: ${fw.reason ?? "알 수 없음"}`
          }
        />
      )}
      <Row title="패드 펌웨어" value={`${s.pad.fw}${s.pad.hash ? ` · ${short(s.pad.hash)}` : ""}`} />
      {s.cubes.map((c) => {
        const text = otaText(c);
        return (
          <Row
            key={c.mac4}
            title={`큐브 ${c.name} 펌웨어`}
            desc={
              <>
                {cubeBuild(s, c)}
                {text && <> · {text}</>}
                {c.ota?.state === "sending" && (
                  <progress max={100} value={pct(c)} aria-label={`큐브 ${c.name} 올리기 진행`} />
                )}
              </>
            }
            value={fw ? (c.fwHash && c.fwHash === latest ? "✓ 최신" : "최신 아님") : undefined}
          >
            {fw && !(c.fwHash && c.fwHash === latest) && (
              <button
                type="button"
                className="btn sm"
                disabled={!ok || c.link !== "up" || busy(c)}
                onClick={() => void api.updateCube(c.slot).catch(fail)}
              >
                올리기
              </button>
            )}
          </Row>
        );
      })}
      {fw && (
        <Row title="한꺼번에 올리기" desc="붙어 있고 최신이 아닌 큐브를 차례로 올려요">
          <button
            type="button"
            className="btn sm"
            disabled={!ok || targets.length === 0}
            onClick={() => void api.updateAllCubes().catch(fail)}
          >
            최신 아닌 큐브 모두 올리기
          </button>
        </Row>
      )}
    </>
  );
}
