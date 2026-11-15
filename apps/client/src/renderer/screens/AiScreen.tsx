import { useState } from "react";
import { useOutletContext } from "react-router";
import { USAGE_SAMPLES, type Cube, type Usage, type UsageDraft } from "@cubespace/protocol";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { TextArea } from "../components/TextArea";
import { Toast } from "../components/Toast";
import { useToast } from "../hooks/useToast";
import type { LayoutContext } from "../layout/AppLayout";
import { Board } from "../layout/Board";
import { Column } from "../layout/Column";
import type { Effort } from "../model/ai";
import { AdvPanel } from "./ai/AdvPanel";
import { AssignDialog } from "./ai/AssignDialog";
import { emptyBrief, type Brief } from "./ai/BriefTool";
import { SetBuilder } from "./ai/SetBuilder";
import { UsageList } from "./ai/UsageList";
import { UsagePreviewDialog } from "./ai/UsagePreviewDialog";
import "./AiScreen.css";

// AI 모드(시안 pad-home.html .aiv): 용도 글 · 저장한 용도(미리보기 · 큐브에 담기 · 지우기). 고급 설정을 펴면 오른쪽에 도구 카드가 붙는다.
// 큐브의 지금 세팅(current)은 큐브를 돌려서만 바뀌므로 이 화면에는 그것을 바꾸는 버튼이 없다.
export function AiScreen() {
  const { snapshot: s, api } = useOutletContext<LayoutContext>();
  const [goal, setGoal] = useState("");
  const [effort, setEffort] = useState<Effort>("balanced");
  const [target, setTarget] = useState<Usage | null>(null);
  const [preview, setPreview] = useState<Usage | null>(null);
  const [adv, setAdv] = useState(false);
  const [build, setBuild] = useState(0); // 세팅 만들기가 열려 있으면 0이 아닌 번호(다시 누르면 처음부터)
  const [brief, setBrief] = useState<Brief>(() => emptyBrief(""));
  const toast = useToast();
  const { show } = toast;
  // 작업 구체화는 용도 글이 바뀌면 처음부터(시안 ensureBrief)
  const b = brief.source === goal.trim() ? brief : emptyBrief(goal.trim());

  const add = (c: Cube, stage: string) => {
    if (!target) return;
    void api.addCubeSetting(c.slot, { usage: target.id, stage });
    show(`${target.name} · 큐브 ${c.name}`);
    setTarget(null);
  };

  const save = async (d: UsageDraft) => {
    try {
      await api.saveUsage(d);
      show(`‘${d.name}’ 묶음 저장 · 단계 파일 ${d.stages.length}개. 큐브에 담을 때 단계 하나 또는 전부를 골라요.`);
      setBuild(0);
    } catch (e) {
      show(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Board columns={adv ? "minmax(0, 620px) minmax(0, 1fr)" : "minmax(0, 760px)"}>
      <h1 className="sr-only">AI 모드</h1>
      <Column>
        <Card title="어떤 일에 쓸 세팅인가요?" className="ai-chat">
          <div className="composer">
            <TextArea
              aria-label="용도"
              rows={5}
              maxLength={2000}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="일의 종류를 적어요. 이번에 할 구체적인 일이 아니라, 같은 종류의 일에 계속 다시 쓸 세팅이에요. 예: React와 TypeScript로 만드는 웹 앱 개발"
            />
            <div className="chs">
              <button type="button" onClick={() => setGoal(USAGE_SAMPLES.dev.purpose)}>
                웹 앱 개발
              </button>
              <button type="button" onClick={() => setGoal(USAGE_SAMPLES.lecture.purpose)}>
                강의 슬라이드
              </button>
            </div>
          </div>
          {build > 0 && (
            <SetBuilder key={build} purpose={goal} onClose={() => setBuild(0)} onSave={(d) => void save(d)} />
          )}
          <section className="asec" aria-label="저장한 용도">
            <h3>저장한 용도</h3>
            <UsageList
              s={s}
              onPreview={setPreview}
              onAdd={setTarget}
              onDelete={(u) => {
                void api.deleteUsage(u.id);
                show(`${u.name}을(를) 지웠어요`);
              }}
            />
          </section>
          <div className="aibar" style={{ justifyContent: "flex-end" }}>
            <Button variant="primary" onClick={() => setBuild(build + 1)}>
              ✦ 세팅 만들기
            </Button>
          </div>
          <p className={`astatus ${goal.trim() ? "ok" : "wait"}`} role="status">
            {goal.trim() ? "준비됐어요 · ✦ 세팅 만들기를 눌러 주세요" : "어떤 종류의 일에 쓸 세팅인지 적어 주세요"}
          </p>
        </Card>
        <button type="button" className="advbtn" aria-expanded={adv} onClick={() => setAdv(!adv)}>
          {adv ? "고급 설정 접기 ▴" : "고급 설정 ▾"}
        </button>
      </Column>
      {adv && (
        <AdvPanel
          s={s}
          api={api}
          running={false}
          effort={effort}
          onEffort={setEffort}
          brief={b}
          onBrief={setBrief}
          show={show}
        />
      )}
      <UsagePreviewDialog key={`p${preview?.id ?? ""}`} usage={preview} onClose={() => setPreview(null)} />
      <AssignDialog key={`a${target?.id ?? ""}`} s={s} usage={target} onClose={() => setTarget(null)} onAdd={add} />
      <Toast text={toast.text} visible={toast.visible} />
    </Board>
  );
}
