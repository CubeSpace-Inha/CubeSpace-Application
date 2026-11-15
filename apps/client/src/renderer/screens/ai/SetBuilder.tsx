import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { ACCESS_TEXT, FRAMES, USAGE_SAMPLES, type FrameId, type UsageDraft } from "@cubespace/protocol";
import { Button } from "../../components/Button";
import { SectionTitle } from "../../components/SectionTitle";
import { TextInput } from "../../components/TextInput";
import {
  NO_PURPOSE,
  NO_SAMPLE,
  addCheck,
  addPri,
  addRow,
  callCount,
  draftSteps,
  finish,
  moveRow,
  removeCheck,
  removePri,
  removeRow,
  renameRow,
  sampleFor,
  startEdit,
  type Chip,
  type Edit,
} from "../../model/setb";
import "./SetBuilder.css";

type Props = { purpose: string; onClose: () => void; onSave: (draft: UsageDraft) => void };
type Done = { stages: UsageDraft["stages"]; unapplied: { kw: string; why: string }[] };
type Step = "drafting" | "edit" | "preview";

// 세팅 만들기(시안 .sbinline): 초안 흉내 → 첨삭 → 미리보기 → 저장. AI는 아직 부르지 않고 견본 두 개만 쓴다.
export function SetBuilder({ purpose: first, onClose, onSave }: Props) {
  const [purpose, setPurpose] = useState(first.trim());
  const frame = sampleFor(purpose);
  const [step, setStep] = useState<Step>("drafting");
  const [prog, setProg] = useState(0);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [tab, setTab] = useState(0);
  const [name, setName] = useState<string | null>(null);
  const [chkOpen, setChkOpen] = useState(false);
  const [hl, setHl] = useState<string | null>(null);

  // 초안 단계: 한 줄씩 420 ms마다 넘긴 뒤 첨삭으로
  useEffect(() => {
    if (step !== "drafting" || !frame) return;
    const last = draftSteps(frame).length - 1;
    const t = setTimeout(() => {
      if (prog < last) setProg(prog + 1);
      else {
        setEdit(startEdit(frame, purpose));
        setStep("edit");
      }
    }, 420);
    return () => clearTimeout(t);
  }, [step, prog, frame, purpose]);

  const pick = (p: string) => {
    setPurpose(p);
    setProg(0);
    setStep("drafting");
  };

  const shell = (title: string, body: ReactNode) => (
    <section className="sbinline" aria-label="세팅 묶음 만들기">
      <div className="sbtop">
        <b>✦ {title}</b>
        <button type="button" className="sbx" aria-label="세팅 만들기 닫기" onClick={onClose}>
          ✕
        </button>
      </div>
      {body}
    </section>
  );

  if (!purpose || !frame) {
    return shell(
      "세팅 만들기",
      <>
        <p className="vmsg">{purpose ? NO_SAMPLE : NO_PURPOSE}</p>
        {purpose && (
          <div className="sugg">
            {(Object.keys(USAGE_SAMPLES) as FrameId[]).map((f) => (
              <button key={f} type="button" onClick={() => pick(USAGE_SAMPLES[f].purpose)}>
                {USAGE_SAMPLES[f].purpose}
              </button>
            ))}
          </div>
        )}
      </>,
    );
  }

  if (step === "drafting") {
    return shell(
      "초안 만드는 중",
      <>
        <p>
          ‘{purpose}’ → {FRAMES[frame].name} 틀. 단계마다 앞 단계 결과를 보고 차례로 써요.
        </p>
        <ol className="sbsteps">
          {draftSteps(frame).map((t, i) => (
            <li key={t} className={i < prog ? "cp" : i === prog ? "cu" : "wt"}>
              <span className="sn">{i < prog ? "✓" : i + 1}</span>
              <div>
                <b>{t}</b>
              </div>
            </li>
          ))}
        </ol>
      </>,
    );
  }

  if (step === "edit" && edit) {
    const calls = callCount(edit);
    const count = (n: string) => edit.stages.reduce((a, s) => a + s.rows.filter((r) => r.from === n).length, 0);
    const chip = (x: Chip, kind: "pri" | "chk") => {
      const n = kind === "pri" ? count(x.n) : 0;
      return (
        <span
          key={x.n}
          className={`kchip${x.mark === "new" ? " new" : ""}`}
          onMouseOver={() => setHl(x.n)}
          onMouseOut={() => setHl(null)}
          onFocus={() => setHl(x.n)}
          onBlur={() => setHl(null)}
        >
          {x.n}
          {n > 0 && <small>할 일 {n}</small>}
          <button
            type="button"
            aria-label={`${x.n} 빼기${n ? ` · 할 일 ${n}개도 같이 빠져요` : ""}`}
            onClick={() => (kind === "pri" ? setEdit(removePri(edit, x.n).edit) : setEdit(removeCheck(edit, x.n)))}
          >
            ✕
          </button>
        </span>
      );
    };
    // Enter로 더하고 칸을 비운다(칸에 머문다)
    const onEnter = (add: (v: string) => void) => (ev: KeyboardEvent<HTMLInputElement>) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      const v = ev.currentTarget.value.trim();
      if (!v) return;
      add(v);
      ev.currentTarget.value = "";
    };
    return shell(
      `첨삭 · ${edit.sample.name}`,
      <>
        <div className="sbhead">
          <span className="sbframe">{edit.sample.name}</span>
          {edit.stages.map((x, i) => (
            <span key={x.key}>
              {i > 0 && <i>→ </i>}
              {x.title}
              <em>{ACCESS_TEXT[x.access]}</em>
            </span>
          ))}
          <small>용도: {edit.purpose}</small>
        </div>
        <section className="sbsec">
          <SectionTitle hint="모든 단계에 걸려요 · 빼면 그 태도에서 나온 할 일(← 표시)도 같이 빠져요">
            중요하게 여기는 것
          </SectionTitle>
          <div className="kchips">
            {edit.pri.map((x) => chip(x, "pri"))}
            <TextInput
              className="kin"
              aria-label="태도 더하기"
              placeholder="＋ 태도 더하기"
              maxLength={16}
              onKeyDown={onEnter((v) => setEdit(addPri(edit, v)))}
            />
          </div>
        </section>
        <details className="sbsec sbchk" open={chkOpen} onToggle={(ev) => setChkOpen(ev.currentTarget.open)}>
          <summary>
            세부 사항 수정 <small>점검 항목 {edit.checks.length}개</small>
          </summary>
          <p className="muted">
            점검 항목은 확인할 수 있는 단계에만 들어가요. 예: 빌드 통과 확인 → 구현, 출처 표시 → 강의 네 단계
          </p>
          <div className="kchips">
            {edit.checks.map((x) => chip(x, "chk"))}
            <TextInput
              className="kin"
              aria-label="점검 항목 더하기"
              placeholder="＋ 점검 항목 더하기"
              maxLength={20}
              onKeyDown={onEnter((v) => {
                setEdit(addCheck(edit, v));
                setChkOpen(true);
              })}
            />
          </div>
        </details>
        <div className="sbcols">
          {edit.stages.map((x, si) => (
            <article key={x.key} className="sbcol">
              <h3>
                {x.title} <em>{ACCESS_TEXT[x.access]}</em>
              </h3>
              <ol>
                {x.rows.map((r, ri) => (
                  <li key={ri} className={`krow${r.mark !== "그대로" ? " ed" : ""}${hl && r.from === hl ? " hl" : ""}`}>
                    <input
                      key={r.kw}
                      className="kname"
                      aria-label={`${x.title} 할 일 ${ri + 1}`}
                      defaultValue={r.kw}
                      maxLength={16}
                      onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()}
                      onBlur={(ev) => {
                        const v = ev.currentTarget.value.trim();
                        if (!v) ev.currentTarget.value = r.kw;
                        else setEdit(renameRow(edit, si, ri, v));
                      }}
                    />
                    {r.from && (
                      <span className="kfrom" title="이 태도에서 나온 할 일">
                        ← {r.from}
                      </span>
                    )}
                    {r.mark !== "그대로" && <span className="kmark">{r.mark}</span>}
                    <span className="kops">
                      <button
                        type="button"
                        aria-label={`${r.kw} 위로`}
                        disabled={ri === 0}
                        onClick={() => setEdit(moveRow(edit, si, ri, -1))}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`${r.kw} 아래로`}
                        disabled={ri >= x.rows.length - 1}
                        onClick={() => setEdit(moveRow(edit, si, ri, 1))}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`${r.kw} 지우기`}
                        onClick={() => setEdit(removeRow(edit, si, ri))}
                      >
                        ✕
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
              <TextInput
                className="kin wide"
                aria-label={`${x.title}에 할 일 더하기`}
                placeholder="＋ 할 일 더하기"
                maxLength={16}
                onKeyDown={onEnter((v) => setEdit(addRow(edit, si, v)))}
              />
            </article>
          ))}
        </div>
        <div className="sbfoot">
          <span className="muted">
            {calls
              ? `완성 호출 ${calls}번 · 고친 키워드는 AI가 문장으로 바꿔요`
              : "바꾼 것이 없어요 · 초안 그대로 저장해요"}
          </span>
          <div className="da">
            <Button onClick={onClose}>취소</Button>
            <Button
              variant="primary"
              onClick={() => {
                setDone(finish(edit));
                setName((n) => n ?? purpose.slice(0, 40));
                setTab(0);
                setStep("preview");
              }}
            >
              {calls ? "완성하기" : "미리보기"}
            </Button>
          </div>
        </div>
      </>,
    );
  }

  // 미리보기
  if (!edit || !done) return null;
  const cur = done.stages[tab];
  return shell(
    `미리보기 · ${edit.sample.name}`,
    <>
      {done.unapplied.length > 0 && (
        <div className="sbwarn">
          <b>반영 못 함</b>
          {done.unapplied.map((u) => (
            <span key={u.kw + u.why}>
              {u.kw} <small>{u.why}</small>
            </span>
          ))}
        </div>
      )}
      <div className="sbtabs">
        {done.stages.map((x, i) => (
          <button
            key={x.key}
            type="button"
            className={`sbtab${i === tab ? " on" : ""}`}
            aria-pressed={i === tab}
            onClick={() => setTab(i)}
          >
            {x.title}
          </button>
        ))}
        <small>단계 파일(.md) {done.stages.length}개 · 고친 줄의 문장은 아직 흉내예요</small>
      </div>
      <pre className="sbmd" tabIndex={0} aria-label={`${cur?.title ?? ""} 단계 파일`}>
        {cur?.md}
      </pre>
      <label className="sbname" htmlFor="sb-name">
        묶음 이름
      </label>
      <TextInput
        id="sb-name"
        aria-label="묶음 이름"
        maxLength={40}
        value={name ?? ""}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="da">
        <Button onClick={() => setStep("edit")}>← 첨삭으로</Button>
        <Button
          variant="primary"
          onClick={() =>
            onSave({
              name: (name ?? "").trim() || purpose,
              purpose,
              frame: edit.frame,
              stages: done.stages,
              flags: ["unverified"],
            })
          }
        >
          저장
        </Button>
      </div>
    </>,
  );
}
