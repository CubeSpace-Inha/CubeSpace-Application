import { useState } from "react";
import { errText } from "../../model/errText";
import { planText } from "../../model/planText";
import { Row } from "./Row";
import type { GroupProps } from "./GroupProps";

const TITLE = "ChatGPT 계정";

// 설정 AI 묶음의 계정 줄(시안 ACC). 로그인 주소는 앱 main이 열므로 화면은 connectAccount만 부른다.
// wait는 브라우저가 열렸는지와 상관없이 늘 기다림 글과 취소를 보인다
export function AccountRow({ s, api, toast, fail }: GroupProps) {
  const [busy, setBusy] = useState(false);
  const { state, plan } = s.account;
  const connect = () => {
    setBusy(true);
    api.connectAccount().then(
      () => setBusy(false),
      (e: unknown) => {
        setBusy(false);
        toast(errText(e));
      },
    );
  };
  const disconnect = () => void api.disconnectAccount().catch(fail);
  if (state === "none")
    return <Row title={TITLE} desc="이 PC에 Codex가 없어서 연결할 수 없어요. Codex를 깐 뒤 앱을 다시 열어 주세요." />;
  if (state === "wait")
    return (
      <Row
        title={TITLE}
        desc={
          <>
            브라우저에서 로그인을 기다리고 있어요
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </>
        }
      >
        <button type="button" className="btn sm ghost" onClick={disconnect}>
          취소
        </button>
      </Row>
    );
  if (state === "on")
    return (
      <Row title={TITLE} desc={planText(plan)}>
        <button type="button" className="btn sm ghost" onClick={disconnect}>
          연결 끊기
        </button>
      </Row>
    );
  return (
    <Row title={TITLE} desc="연결하면 쓰고 있는 ChatGPT 요금제로 일해요. 로그인은 브라우저의 OpenAI 페이지에서 해요.">
      <button type="button" className="btn sm pri" disabled={busy} onClick={connect}>
        연결
      </button>
    </Row>
  );
}
