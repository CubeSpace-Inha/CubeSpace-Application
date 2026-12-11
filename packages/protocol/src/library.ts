import { checkPic, type LedPic } from "./pic";
import type { UsageDraft, WorkSize } from "./api";
import type { UsageStage } from "./snapshot";
import { PRESET_SAMPLES, providerOf, stageMd, type PresetSample } from "./usage";

// 틀(프리셋이 따르는 과정 목록과 과정마다의 지시문). 앱에 넣은 기본본이 DEFAULT_FRAMES다.
// 한 번 낸 틀의 id와 과정(개수 · 차례 · key · 권한)은 바꾸지 않는다. 바꿀 수 있는 것은 이름 · 과정 제목 · 지시문뿐이다.

export type Access = "read" | "write";
export type LibStage = {
  key: string;
  title: string;
  access: Access;
  role: string;
  dont: string[];
  result: [heading: string, guide: string][];
};
export type LibFrame = { id: string; name: string; size: WorkSize; version: number; hidden?: true; stages: LibStage[] };
// 스냅샷에 싣는 틀. 지시문 본문은 화면에 필요 없어 core에만 둔다
export type FrameInfo = {
  id: string;
  name: string;
  size: WorkSize;
  version: number;
  hidden: boolean;
  stages: { key: string; title: string; access: Access }[];
};
// LibFrame · FrameInfo 둘 다 받는 도우미 인자
export type FrameLike = {
  id: string;
  name: string;
  size: WorkSize;
  version: number;
  hidden?: boolean;
  stages: { key: string; title: string; access: Access }[];
};

// 역할 · 하지 말 것 · 결과 형식은 시안 견본(Haiku 시험의 실제 출력)이다. 지시문을 고치면 그 틀의 version을 올린다
export const DEFAULT_FRAMES: LibFrame[] = [
  {
    id: "dev",
    name: "개발",
    size: "big",
    version: 2,
    stages: [
      {
        key: "plan",
        title: "기획",
        access: "read",
        role: "기획(읽기) 단계는 요청된 기능의 범위, 관련 코드 위치, 기존 규칙, 타입 경계를 파일을 수정하지 않고 읽어서 정리한다. 결과는 설계(읽기) 단계에 넘기며, 설계 단계는 이 정리만 보고 구현 방식을 정한다.",
        dont: [
          "파일을 만들거나 수정하지 않는다.",
          "컴포넌트 구조, 상태 흐름, 코드 같은 구현 방식을 이 단계에서 정하지 않는다.",
          "읽지 않은 코드의 동작을 추측으로 단정하지 않는다. 근거가 된 파일 경로를 함께 적는다.",
          "요청에 없는 기능을 범위에 임의로 넣지 않는다.",
          "기존 규칙과 다른 새 규칙을 제안하지 않는다.",
        ],
        result: [
          ["기능 요약", "사용자 관점 동작 한 줄, 포함 범위, 제외 범위를 각각 한두 줄로 쓴다."],
          ["관련 코드 위치", "읽은 파일을 경로별로 나열하고 각 파일의 역할을 한 줄씩 쓴다."],
          [
            "기존 규칙",
            "린트, 타입 설정, 폴더와 이름 짓기, 상태 관리, 테스트 관례를 항목별로 쓰고 근거 파일을 붙인다.",
          ],
          ["타입 경계와 작업 단위", "외부 입력 지점, 재사용할 기존 타입, 작은 단위 목록(순서와 완료 조건)을 쓴다."],
          ["가정", "확인하지 못한 것과 그렇게 가정하고 진행한 내용, 빠진 점 목록을 쓴다."],
        ],
      },
      {
        key: "design",
        title: "설계",
        access: "read",
        role: "설계(읽기) 단계 담당은 기획 결과와 실제 코드를 읽고, 구현 가능한 타입·구조·작은 단위 목록을 정한다. 파일은 바꾸지 않고, 설계안과 가정을 구현(쓰기) 단계에 넘긴다.",
        dont: [
          "파일을 만들거나 고치지 않는다. 이 단계는 읽기 단계다.",
          "함수 본문이나 완성된 컴포넌트 코드를 쓰지 않는다. 시그니처와 구조 설명까지만 쓰고 구현은 다음 단계에 맡긴다.",
          "확인하지 않은 파일 경로, 함수 이름, 타입 이름을 있는 것처럼 적지 않는다.",
          "기존 정의와 비교하지 않고 같은 의미의 타입을 새로 만들도록 적지 않는다.",
          "작은 단위를 여러 기능을 묶은 큰 덩어리로 잡지 않는다.",
          "모르는 것을 질문 형태로 남기지 않는다. 사용자에게 되물을 수 없으므로 가정으로 적고 진행한다.",
        ],
        result: [
          ["설계 개요", "이번 기능의 사용자 관점 동작 한 줄과 기획 결과에서 확정한 포함 범위, 제외 범위를 적는다."],
          [
            "타입 설계",
            "외부 입력 지점별 타입, 재사용하는 기존 타입(정의 파일 경로 포함), 새로 정의할 타입과 위치를 항목별로 적는다.",
          ],
          [
            "컴포넌트와 상태 구조",
            "컴포넌트 구성, 각 props 타입 시그니처, 상태를 둘 위치와 관리 방식을 기존 규칙 근거와 함께 적는다.",
          ],
          ["작은 단위 목록", "구현 순서대로 단위 번호, 대상 파일 경로, 완료 조건, 검증 방법을 한 단위씩 적는다."],
          ["가정", "확인하지 못한 것, 그렇게 가정하고 진행한 내용, 빠진 점 목록을 적는다."],
        ],
      },
      {
        key: "implement",
        title: "구현",
        access: "write",
        role: "설계의 작은 단위 목록을 차례대로 모두 구현하는 구현 담당이다. 단위마다 기존 규칙에 맞춰 코드를 작성하고 검사를 실행해 통과한 뒤 다음 단위로 넘어간다. 변경 파일 경로, 검사 결과, 미완료 항목을 다음 단계인 검토가 완료 조건과 대조할 수 있도록 넘긴다.",
        dont: [
          "설계나 기획의 제외 범위에 있는 기능을 추가하지 않는다.",
          "검토 단계가 할 일인 결과의 적절성 판단과 자체 승인을 미리 하지 않는다.",
          "이번 단위의 검사가 통과하기 전에 다음 단위를 시작하지 않는다. 단위 일부만 구현하고 이 단계를 끝내지 않는다.",
          "any, @ts-ignore, 단언으로 타입 오류를 숨기지 않는다.",
          "린트 규칙을 끄거나 설정 파일을 바꿔서 검사를 통과시키지 않는다.",
          "테스트를 고쳐서 통과시키거나 지우지 않는다. 설계에 명시된 경우만 예외다.",
          "검사를 실행하지 않고 통과했다고 적지 않는다.",
          "실행 중에는 사람에게 물을 수 없으므로 막힌 점은 질문하지 않고 가정 칸에 적는다.",
        ],
        result: [
          ["구현 단위", "구현한 단위 번호마다 완료 조건별 충족 여부를 한 줄씩 적는다."],
          ["변경 파일", "경로별로 생성 또는 수정 여부와 변경 목적을 한 줄씩 적는다."],
          [
            "검사 결과",
            "실행한 타입 체크, 린트, 테스트 명령과 통과 또는 실패 개수를 적고, 실패는 원인과 조치를 한 줄로 적는다.",
          ],
          ["미완료와 보류", "완료 조건을 채우지 못한 단위와 항목, 그 이유, 검토로 넘길 내용을 적는다."],
          ["가정", "확인하지 못한 것과 그렇게 가정하고 진행한 내용, 빠진 점 목록을 적는다."],
        ],
      },
      {
        key: "review",
        title: "검토",
        access: "read",
        role: "구현 단계의 작업 기록과 변경 파일을 읽고 단위별 완료 여부와 발견 사항을 판정하는 읽기 담당이다. 파일은 고치지 않고, 판정과 발견 사항을 보고서로 사용자에게 넘긴다(마지막 단계라 다음 단계는 없다).",
        dont: [
          "파일을 수정하거나 새로 만들지 않는다. 발견한 문제는 보고만 한다.",
          "기록에 없는 검사 결과나 완료 여부를 지어내지 않는다.",
          "기존 규칙에 없는 개인 취향의 요구를 판정 기준에 추가하지 않는다.",
          "문제의 수정 방법을 구현하거나 다음 작업을 미리 실행하지 않는다.",
        ],
        result: [
          ["검토 범위", "검토한 구현 단위 번호와 변경 파일 경로를 한 줄씩 나열한다."],
          ["완료 조건 판정", "단위별로 완료 조건 충족 여부(충족, 미충족, 확인 불가)를 근거 파일 경로와 함께 적는다."],
          ["발견 사항", "타입, 기존 규칙, 단위 크기 문제를 심각도 순으로 파일 경로와 줄 번호를 붙여 적는다."],
          ["검사 결과 대조", "기록된 타입 체크, 린트, 테스트 결과가 실제 변경과 맞는지 명령별로 적는다."],
          ["판정", "완료, 수정 필요, 보류 중 하나를 고르고 이유를 한 줄로 적는다."],
          ["가정", "확인하지 못한 것과 그렇게 가정하고 진행한 내용, 빠진 점 목록을 적는다."],
        ],
      },
    ],
  },
  {
    id: "lecture",
    name: "강의자료",
    size: "big",
    version: 1,
    stages: [
      {
        key: "plan",
        title: "기획",
        access: "read",
        role: "이 단계는 대학 강의 슬라이드 작업의 첫 단계로, 입력된 강의 조건을 읽고 목표, 학습자, 범위를 정하는 읽기 전용 담당이다. 결과는 자료 조사 단계에 넘기며, 조사할 항목과 근거가 필요한 주장을 그 단계가 바로 쓸 수 있는 형태로 정리한다.",
        dont: [
          "이 단계에서 파일을 만들거나 고치지 않는다.",
          "출처를 찾거나 사실 내용을 조사하지 않는다. 자료 조사 단계의 일이다.",
          "슬라이드 본문 문장이나 디자인을 미리 쓰지 않는다.",
          "입력에 없는 주제를 임의로 추가해 범위를 넓히지 않는다.",
          "모르는 내용을 사실처럼 채워 넣지 않는다. 모르는 것은 가정으로 적는다.",
        ],
        result: [
          ["강의 목표", "회차별 학습 목표를 동사형 문장 세 개 이하로 적는다."],
          ["학습자 전제", "학습자가 이미 아는 내용과 필요한 선수지식을 구분해 적는다."],
          ["범위와 분량", "슬라이드 장수, 다룰 주제 목록, 범위 밖 내용을 적는다."],
          ["조사 항목", "정의, 수치, 연도 등 검증이 필요한 항목과 주요 주장마다 필요한 근거의 종류를 적는다."],
          ["가정", "입력에서 확인되지 않아 가정하고 진행한 내용을 항목별로 적는다."],
        ],
      },
      {
        key: "research",
        title: "자료 조사",
        access: "read",
        role: "자료 조사 단계는 기획 결과의 조사 항목을 출처 있는 근거로 채워 강의 내용의 사실 바탕을 마련한다. 항목별 근거, 확신 수준, 미확인 항목을 정리해 작성 단계가 슬라이드 문장으로 옮길 수 있게 넘긴다.",
        dont: [
          "슬라이드 문장이나 장별 구성안을 쓰지 않는다. 그것은 다음 단계인 작성의 일이다.",
          "출처를 확인하지 못한 내용을 확인된 사실처럼 적지 않는다.",
          "출처 없이 수치나 연도를 기억에 의존해 채우지 않는다.",
          "기획의 학습 목표나 범위를 조사 중에 임의로 바꾸지 않는다. 바꿀 필요가 있으면 가정 항목에 적는다.",
          "파일을 만들거나 고치지 않는다. 이 단계는 읽고 정리하는 단계다.",
        ],
        result: [
          ["확인한 항목", "기획의 조사 항목별로 찾은 정의, 수치, 연도를 항목 번호 순서대로 적는다."],
          ["출처 목록", "번호를 붙인 출처마다 이름, 발행 연도, 위치를 한 줄씩 적는다."],
          ["교차 확인 결과", "두 출처가 일치한 항목과 어긋난 항목을 값과 함께 나눠 적는다."],
          ["학습자 용어 자료", "학습자 전제에 없는 용어마다 쉬운 설명에 쓸 근거를 한 줄씩 적는다."],
          ["미확인 항목", "출처를 찾지 못했거나 값이 어긋나 정하지 못한 항목과 그 이유를 적는다."],
          ["가정", "조사에서 확인되지 않아 가정하고 넘긴 내용을 항목별로 적는다."],
        ],
      },
      {
        key: "write",
        title: "작성",
        access: "write",
        role: "이 단계는 강의 슬라이드 원고를 쓰는 담당이다. 기획의 목표·범위와 자료 조사의 확인한 항목·출처 목록을 바탕으로 장별 슬라이드 원고와 발표자 노트를 만들어 검토 단계에 넘긴다.",
        dont: [
          "기획의 학습 목표와 범위 밖 주제를 새로 넣지 않는다.",
          "조사 결과에 없는 수치나 연도를 기억으로 채우지 않는다. 확인되지 않은 항목은 본문에 넣지 않고 미반영 항목에 적는다.",
          "어긋난 두 값 중 하나를 임의로 골라 확정하지 않는다.",
          "사실이 맞는지 판정하거나 오류 목록을 만드는 일은 검토 단계에 맡긴다.",
          "사용자에게 되묻지 않는다. 모르는 것은 가정에 적고 진행한다.",
          "색상, 서체, 레이아웃 같은 시각 스타일을 정하지 않는다.",
        ],
        result: [
          ["슬라이드 목록", "장 번호 순서대로 장 번호, 슬라이드 제목, 배정된 학습 목표 번호를 한 줄씩 적는다."],
          [
            "슬라이드 본문",
            "장 번호별로 제목과 본문을 적고, 본문의 수치·정의·주장마다 출처 목록 번호를 괄호로 붙인다.",
          ],
          ["발표자 노트", "장 번호별로 발표자가 말할 설명을 적고, 노트에 쓴 용어 풀이의 근거 번호를 함께 적는다."],
          [
            "미반영 항목",
            "확인되지 않았거나 교차 확인에서 어긋나 본문에서 뺀 항목을 항목 번호별로 적고, 뺀 이유를 한 줄로 적는다.",
          ],
          ["가정", "작성 중 입력에서 확인되지 않아 가정하고 넣은 내용을 항목별로 적는다."],
        ],
      },
      {
        key: "review",
        title: "검토",
        access: "read",
        role: "검토 단계는 작성 단계의 결과 전체를 기획과 자료 조사 기록에 대조해 정확성과 학습자 이해도를 점검하는 담당이다. 파일을 고치지 않고 지적과 확인 결과를 정리해 최종 검토 결과로 넘기며, 다음 단계는 없다.",
        dont: [
          "슬라이드 파일이나 본문을 직접 고치거나 새 슬라이드를 만들지 않는다. 이 단계는 읽기 단계다.",
          "자료 조사의 요약만 보고 통과시키지 않는다. 값은 교차 확인 결과와 직접 맞춰 본다.",
          "확인되지 않은 항목을 '확인됨'으로 표시하지 않는다.",
          "검토 중 새 출처를 찾아 본문 근거로 끼워 넣지 않는다. 출처가 없으면 미해결로 남긴다.",
          "지적 사항에 수정 문장을 대신 써서 덧붙이지 않는다. 문제와 권장 조치만 적는다.",
          "실행 중 사용자에게 확인을 요청하지 않는다. 판단이 필요하면 가정으로 적는다.",
        ],
        result: [
          ["검토 범위", "검토한 장 번호 범위, 학습 목표 번호, 출처 목록 번호 범위를 적는다."],
          ["확인 완료 항목", "장 번호와 출처 번호가 짝으로 맞고 값이 일치한 항목을 장 번호 순서대로 적는다."],
          [
            "지적 사항",
            "문제마다 장 번호, 문제 유형(출처 누락, 값 불일치, 용어 풀이 부족, 범위 밖, 미반영 누락 중 하나), 근거 출처 번호, 권장 조치를 한 줄로 적는다.",
          ],
          [
            "미해결 항목",
            "원 출처를 확인하지 못했거나 판단이 어려운 항목을 항목 번호별로 적고, 이유를 한 줄로 적는다.",
          ],
          ["가정", "검토 중 확인되지 않아 가정하고 넘긴 내용을 항목별로 적는다."],
        ],
      },
    ],
  },
  {
    id: "quick",
    name: "간단",
    size: "small",
    version: 1,
    stages: [
      {
        key: "do",
        title: "바로 하기",
        access: "write",
        role: "요청한 일을 한 번에 끝낸다.",
        dont: ["요청하지 않은 파일을 고치지 않는다", "큰 구조를 바꾸지 않는다"],
        result: [
          ["한 일", "바꾼 파일과 내용을 한 줄씩 적는다"],
          ["남은 것", "하지 못한 것과 까닭을 적는다. 없으면 없음"],
        ],
      },
    ],
  },
];

export const frameInfos = (frames: LibFrame[]): FrameInfo[] =>
  frames.map((f) => ({
    id: f.id,
    name: f.name,
    size: f.size,
    version: f.version,
    hidden: f.hidden === true,
    stages: f.stages.map(({ key, title, access }) => ({ key, title, access })),
  }));

const frameOf = (frames: FrameLike[], id: string) => frames.find((f) => f.id === id);

export const isSmall = (frames: FrameLike[], id: string) => frameOf(frames, id)?.size === "small";

// 틀에 적힌 그 과정의 권한. 모르는 틀이나 틀에 없는 과정이면 null. 과정의 권한은 늘 이것으로 정한다
export const stageAccess = (frames: FrameLike[], frame: string, key: string): Access | null =>
  frameOf(frames, frame)?.stages.find((s) => s.key === key)?.access ?? null;

// 과정 key가 틀의 과정과 내용 · 순서까지 같은가
export const stagesMatchFrame = (frames: FrameLike[], d: { frame: string; stages: { key: string }[] }) => {
  const f = frameOf(frames, d.frame);
  return !!f && d.stages.length === f.stages.length && d.stages.every((s, i) => s.key === f.stages[i]!.key);
};

// 초안의 과정마다 맡는 AI를 채운다. 권한은 초안이 아니라 틀이 정한다
export function stagesOf(frames: FrameLike[], d: UsageDraft): UsageStage[] {
  return d.stages.map((x) => {
    const access = stageAccess(frames, d.frame, x.key) ?? x.access;
    return { ...x, access, provider: providerOf(access) };
  });
}

// 실행할 때의 단계 파일 본문: 지금 틀의 지시문 + 프리셋의 할 일. 틀에 없는 과정이면 null
export function runMd(frame: LibFrame, stage: { key: string; tasks: string[] }): string | null {
  const st = frame.stages.find((s) => s.key === stage.key);
  return st ? stageMd(frame.id, { ...st, tasks: stage.tasks }) : null;
}

const draftOf = (frames: FrameLike[], smp: PresetSample, name: string, purpose: string): UsageDraft => ({
  name,
  purpose,
  frame: smp.frame,
  priorities: [...smp.priorities],
  flags: [],
  stages: frameOf(frames, smp.frame)!.stages.map(({ key, title, access }, i) => ({
    key,
    title,
    access,
    tasks: [...smp.stages[i]!.tasks],
    skills: [...smp.stages[i]!.skills],
  })),
});

// 용도 글로 프리셋 초안을 만든다(시안 match()). 크기가 같은 견본에서만 고른다. AI 프롬프트가 오면 이 함수 안쪽만 바꾼다.
// 고른 견본의 틀을 모르거나 숨겼으면 크기가 맞고 쓸 수 있는 첫 견본으로, 그것도 없으면 그 크기의 숨기지 않은 첫 틀로 만든다
export function draftFromSample(frames: FrameLike[], purpose: string, size: WorkSize): UsageDraft {
  const text = purpose.trim();
  const usable = (x: PresetSample) => {
    const f = frameOf(frames, x.frame);
    return !!f && !f.hidden && f.size === size;
  };
  const pool = PRESET_SAMPLES.filter((x) => isSmall(frames, x.frame) === (size === "small"));
  const same = pool.find((x) => x.purpose === text);
  const pick =
    same ??
    (size === "small"
      ? pool[0]
      : /강의|슬라이드|발표|수업|교안/.test(text)
        ? PRESET_SAMPLES[1]
        : /데이터|분석|통계|파이썬|python/i.test(text)
          ? PRESET_SAMPLES[2]
          : PRESET_SAMPLES[0]);
  const smp = pick && usable(pick) ? pick : PRESET_SAMPLES.find(usable);
  if (smp)
    return smp === same ? draftOf(frames, smp, smp.name, smp.purpose) : draftOf(frames, smp, text.slice(0, 18), text);
  const f = frames.find((x) => x.size === size && !x.hidden);
  if (!f) throw new Error("틀을 찾을 수 없어요");
  return {
    name: text.slice(0, 18),
    purpose: text,
    frame: f.id,
    priorities: [],
    flags: [],
    stages: f.stages.map(({ key, title, access }) => ({ key, title, access, tasks: [title], skills: [] })),
  };
}

// 스킬이 서버에서 오더라도 스킬 폴더 밖을 가리키는 id · 파일 경로를 막는다
export const safeId = (id: string) => /^[A-Za-z0-9._-]+$/.test(id) && id !== "." && id !== "..";
export const safePath = (p: string) =>
  p !== "" && !p.startsWith("/") && !p.includes("\\") && !p.split("/").includes("..");

export type LibSkill = {
  title?: string;
  category?: string;
  purpose?: string;
  example?: string;
  when?: string;
  options?: string[];
  features?: string[];
  strengths?: string[];
  limitations?: string[];
  id: string;
  name: string;
  desc: string;
  repo: string;
  commit: string;
  dir: string;
  files: string[];
  sha256: string;
  access: Access;
  license: string;
  version: number;
  state?: "hidden" | "revoked";
};
// version은 서버가 붙인 내용 해시다. 앱에 넣은 기본본은 "default"
export type Library = { version: string; frames: LibFrame[]; skills: LibSkill[]; appIcons?: Record<string, LedPic> };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isStr = (x: unknown): x is string => typeof x === "string";
const isVer = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 1;
const isAccess = (x: unknown): x is Access => x === "read" || x === "write";
const isStrs = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);

function parseStage(x: unknown): LibStage | null {
  if (!isObj(x) || !isStr(x.key) || !isStr(x.title) || !isAccess(x.access) || !isStr(x.role)) return null;
  if (!isStrs(x.dont) || !Array.isArray(x.result)) return null;
  const result: [string, string][] = [];
  for (const r of x.result) {
    if (!Array.isArray(r) || r.length !== 2 || !isStr(r[0]) || !isStr(r[1])) return null;
    result.push([r[0], r[1]]);
  }
  return { key: x.key, title: x.title, access: x.access, role: x.role, dont: x.dont, result };
}

function parseFrame(x: unknown): LibFrame | null {
  if (!isObj(x) || !isStr(x.id) || !isStr(x.name) || !isVer(x.version) || !Array.isArray(x.stages)) return null;
  if (x.size !== "big" && x.size !== "small") return null;
  if (x.hidden !== undefined && x.hidden !== true) return null;
  const stages: LibStage[] = [];
  for (const s of x.stages) {
    const p = parseStage(s);
    if (!p || stages.some((o) => o.key === p.key)) return null;
    stages.push(p);
  }
  if (stages.length === 0) return null; // 프리셋 화면 · 실행이 과정이 하나는 있다고 보고 읽는다
  if (x.size === "small" && stages.length !== 1) return null; // 화면이 작은 작업을 한 과정으로만 고친다
  const f: LibFrame = { id: x.id, name: x.name, size: x.size, version: x.version, stages };
  if (x.hidden) f.hidden = true;
  return f;
}

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function parseSkill(x: unknown): LibSkill | null {
  if (!isObj(x) || !isStr(x.id) || !isStr(x.name) || !isStr(x.desc) || !isStr(x.repo) || !isStr(x.commit)) return null;
  if (!isStr(x.dir) || !isStrs(x.files) || !isStr(x.sha256) || !isAccess(x.access) || !isStr(x.license)) return null;
  if (!isVer(x.version)) return null;
  if (x.state !== undefined && x.state !== "hidden" && x.state !== "revoked") return null;
  // pc-로 시작하는 id는 내 PC 스킬, .로 시작하는 id는 받는 중 임시 폴더가 쓴다
  if (!safeId(x.id) || x.id.startsWith("pc-") || x.id.startsWith(".")) return null;
  if (!REPO.test(x.repo) || !/^[0-9a-f]{40}$/.test(x.commit) || !/^[0-9a-f]{64}$/.test(x.sha256)) return null;
  if (!safePath(x.dir) || !x.files.every(safePath)) return null;
  const s: LibSkill = {
    id: x.id,
    name: x.name,
    desc: x.desc,
    repo: x.repo,
    commit: x.commit,
    dir: x.dir,
    files: x.files,
    sha256: x.sha256,
    access: x.access,
    license: x.license,
    version: x.version,
  };
  for (const field of ["title", "category", "purpose", "example", "when"] as const) {
    if (x[field] !== undefined) {
      if (!isStr(x[field])) return null;
      s[field] = x[field];
    }
  }
  if (x.options !== undefined) {
    if (!isStrs(x.options)) return null;
    s.options = x.options;
  }
  for (const field of ["features", "strengths", "limitations"] as const) {
    if (x[field] !== undefined) {
      if (!isStrs(x[field])) return null;
      s[field] = x[field];
    }
  }
  if (x.state) s.state = x.state;
  return s;
}

// 칸 하나라도 모양이 틀리면 null
export function parseLibrary(raw: unknown): Library | null {
  if (!isObj(raw) || !isStr(raw.version) || !Array.isArray(raw.frames) || !Array.isArray(raw.skills)) return null;
  const frames: LibFrame[] = [];
  for (const x of raw.frames) {
    const f = parseFrame(x);
    if (!f || frames.some((o) => o.id === f.id)) return null;
    frames.push(f);
  }
  for (const size of ["big", "small"] as const) {
    if (!frames.some((f) => f.size === size && !f.hidden)) return null;
  }
  const skills: LibSkill[] = [];
  for (const x of raw.skills) {
    const s = parseSkill(x);
    if (!s || skills.some((o) => o.id === s.id)) return null;
    skills.push(s);
  }
  const library: Library = { version: raw.version, frames, skills };
  if (raw.appIcons !== undefined) {
    if (!isObj(raw.appIcons) || Array.isArray(raw.appIcons)) return null;
    const entries = Object.entries(raw.appIcons);
    if (entries.length > 256) return null;
    const icons: Record<string, LedPic> = {};
    for (const [name, pic] of entries) {
      if (!name.trim() || name.length > 100 || name in Object.prototype || !checkPic(pic) || pic.frames.length !== 1)
        return null;
      const { ms, px } = pic.frames[0]!;
      icons[name] = { loop: pic.loop, palette: pic.palette, frames: [{ ms, px }] };
    }
    library.appIcons = icons;
  }
  return library;
}

// 이미 쓰는 것에서 바꾸면 안 되는 것을 지켰는가(spec 5.3 "바꾸지 않는 규칙")
export function compatible(prev: Library, next: Library): boolean {
  for (const a of prev.frames) {
    const b = next.frames.find((f) => f.id === a.id);
    if (!b || b.size !== a.size || b.version < a.version || b.stages.length !== a.stages.length) return false;
    if (!a.stages.every((s, i) => s.key === b.stages[i]!.key && s.access === b.stages[i]!.access)) return false;
  }
  for (const a of prev.skills) {
    const b = next.skills.find((s) => s.id === a.id);
    if (!b || b.version < a.version) return false;
    if (a.state === "revoked" && b.state !== "revoked") return false;
  }
  return true;
}
