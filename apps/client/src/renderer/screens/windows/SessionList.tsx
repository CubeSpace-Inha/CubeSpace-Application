import { useState, type CSSProperties } from "react";
import type { Snapshot } from "@cubespace/protocol";
import { Card } from "../../components/Card";
import { MonitorSwitch } from "../../components/MonitorSwitch";
import { PillTabs } from "../../components/PillTabs";
import { WindowRow } from "../../cube/WindowRow";
import { appIcon, cubeLine, NEUTRAL } from "../../model/home";
import { monitorName, sessionNote, sessionRows, sessionTabs, winTitle, type SessionTab } from "../../model/windows";
import "./SessionList.css";

type Props = { s: Snapshot; onMonitor: (d: number) => void };

// 창 세션: 열린 창을 보기만 한다. 창을 큐브에 묶는 일은 큐브를 돌려서 한다.
export function SessionList({ s, onMonitor }: Props) {
  const [tab, setTab] = useState<SessionTab>("all");
  const rows = sessionRows(s, tab);
  const none = sessionRows(s, "all").length === 0;
  return (
    <>
      <Card title="창 세션" scroll n={2} className="wsec sess">
        <div className="wtop">
          <span>대상 모니터</span>
          <MonitorSwitch
            label={monitorName(s.monitor.no)}
            onPrev={() => onMonitor(-1)}
            onNext={() => onMonitor(1)}
            disabled={s.monitor.count < 2}
          />
        </div>
        <PillTabs label="창 세션" options={sessionTabs(s)} value={tab} onChange={setTab} />
        {rows.length === 0 && (
          <p className="wnote">
            {none ? `${monitorName(s.monitor.no)}에 열린 창이 없어요.` : "모든 세션이 배정되어 있어요."}
          </p>
        )}
        {rows.map(({ w, cube }) => {
          const note = sessionNote(w, cube);
          const sub =
            note.tone === "cube" ? (
              <span className="b" style={{ "--c": cube ? (cubeLine(s, cube) ?? NEUTRAL) : NEUTRAL } as CSSProperties}>
                {note.text}
              </span>
            ) : note.tone === "warn" ? (
              <span className="warn">{note.text}</span>
            ) : (
              note.text
            );
          return (
            <WindowRow
              key={w.id}
              pixels={appIcon(w.app)}
              name={winTitle(w)}
              sub={sub}
              min={!cube && w.status === "minimized"}
            />
          );
        })}
      </Card>
      <p className="sess-hint">창은 큐브를 돌려서 골라요.</p>
    </>
  );
}
