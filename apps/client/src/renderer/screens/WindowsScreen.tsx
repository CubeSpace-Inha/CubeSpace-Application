import { useState } from "react";
import { useOutletContext } from "react-router";
import { Card } from "../components/Card";
import { CubeDetail } from "../cube/CubeDetail";
import { CubeList } from "../cube/CubeList";
import type { LayoutContext } from "../layout/AppLayout";
import { Board } from "../layout/Board";
import { Column } from "../layout/Column";
import { onPad } from "../model/home";
import { cubeInfo, MAX_ON, monitorName, PROGRAMS } from "../model/windows";
import { SessionList } from "./windows/SessionList";
import "./WindowsScreen.css";

// 창(시안 pad-home.html 창 페이지): 왼쪽 큐브(패드 위 · 패드 밖 · 맡은 창 · 고정 프로그램), 오른쪽 창 세션(보기만).
export function WindowsScreen() {
  const { snapshot: s, api } = useOutletContext<LayoutContext>();
  const [sel, setSel] = useState<number | null>(null);
  const c = s.cubes.find((x) => x.slot === sel) ?? s.cubes.find(onPad) ?? s.cubes[0];
  const count = Math.max(1, s.monitor.count);
  const turn = (d: number) => void api.setMonitor(((s.monitor.no - 1 + d + count) % count) + 1);
  const placed = s.cubes.filter(onPad);
  const info = (x: NonNullable<typeof c>) => cubeInfo(s, x);
  const set = c && s.settings.cubes.find((x) => x.slot === c.slot);

  return (
    <Board columns="minmax(320px, 360px) minmax(0, 1fr)">
      <h1 className="sr-only">창</h1>
      <Column>
        <Card title="큐브" meta={c ? `패드 ${placed.length}/${MAX_ON}` : undefined} scroll n={1}>
          {c ? (
            <div className="wcubes">
              <CubeList
                placed={placed.map(info)}
                tray={s.cubes.filter((x) => !onPad(x)).map(info)}
                slots={MAX_ON}
                selected={String(c.slot)}
                onSelect={(id) => setSel(Number(id))}
              />
              <CubeDetail
                cube={info(c)}
                monitor={monitorName(s.monitor.no)}
                fix={set?.fix ?? undefined}
                programs={PROGRAMS}
                onFix={(fix) => void api.setCubeSettings(c.slot, { fix: fix ?? null })}
              />
            </div>
          ) : (
            <p className="wnote">등록된 큐브가 없어요. 설정에서 장치를 추가해 주세요.</p>
          )}
        </Card>
      </Column>
      <Column>
        <SessionList s={s} onMonitor={turn} />
      </Column>
    </Board>
  );
}
