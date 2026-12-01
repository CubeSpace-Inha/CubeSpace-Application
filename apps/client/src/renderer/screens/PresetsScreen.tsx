import { useEffect, useRef, useState } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import type { LayoutContext } from "../layout/AppLayout";
import { presetGroups } from "../model/presets";
import { rise } from "../parts/motion";
import { PresetLib } from "./presets/PresetLib";
import { Sheet } from "./presets/Sheet";
import "./PresetsScreen.css";

// 프리셋(시안 lib() · talk() · sheet()): 목록 | 대화 | 프리셋 세 칸. 열어 둔 프리셋(id)과 고른 범위를 이 화면이 쥔다.
// 지금 화면의 프리셋 바에서 ?open=<id>로 오면 그 프리셋이 열려 있다. 대화 칸은 한 줄 안내만 있다.
export function PresetsScreen() {
  const { snapshot: s, api, toast } = useOutletContext<LayoutContext>();
  const [params] = useSearchParams();
  const open = params.get("open");
  const [picked, setPicked] = useState<string | null>(open);
  const [scope, setScope] = useState("all");
  const root = useRef<HTMLDivElement>(null);
  // 이미 이 화면에 있을 때 ?open=이 바뀌어도 따라간다
  const [seen, setSeen] = useState(open);
  if (open !== seen) {
    setSeen(open);
    if (open) setPicked(open);
  }

  const u = s.usages.find((x) => x.id === picked) ?? null;
  // 화면이 열릴 때는 목록 · 대화 · 프리셋 칸이 차례로 올라오고, 다른 프리셋을 열면 대화와 프리셋 칸만 올라온다
  const first = useRef(true);
  const id = u?.id;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const nav = first.current;
    first.current = false;
    if (nav) rise(el.querySelectorAll(".lib > *"), 0, 30);
    rise(el.querySelectorAll(".msgs > *"), nav ? 80 : 0, 40);
    rise(el.querySelectorAll(".sheet > *"), nav ? 120 : 60, 40);
  }, [id]);

  const afterDelete = () => {
    const { used, unused } = presetGroups(s);
    setPicked([...used, ...unused].find((r) => r.u.id !== picked)?.u.id ?? null);
  };

  return (
    <>
      <h1 className="sr-only">프리셋</h1>
      <div ref={root} className="aiv">
        <PresetLib s={s} selected={u?.id ?? null} onSelect={setPicked} />
        <section className="talk" aria-label="대화">
          <div className="msgs">
            {u && (
              <div className="a">
                <p>
                  ‘{u.name}’ {u.version}판을 열었어요. 스킬은 오른쪽에서 바로 넣고 뺄 수 있어요. 할 일을 고치려면 아래에
                  말로 적어 주세요.
                </p>
              </div>
            )}
          </div>
        </section>
        {u ? (
          <Sheet
            key={u.id}
            s={s}
            api={api}
            toast={toast}
            preset={u}
            scope={scope}
            onScope={setScope}
            onDeleted={afterDelete}
          />
        ) : (
          <aside className="sheet" aria-label="프리셋">
            <p className="note">왼쪽에서 저장한 프리셋을 골라 보세요.</p>
          </aside>
        )}
      </div>
    </>
  );
}
