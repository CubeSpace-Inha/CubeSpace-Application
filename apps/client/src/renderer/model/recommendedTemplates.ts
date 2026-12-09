import type { AiTemplate } from "@cubespace/protocol";

type Recommendation = { name: string; purpose: string; steps: [title: string, instruction: string][] };

const recommendations: Recommendation[] = [
  {
    name: "자료 요약",
    purpose: "긴 자료에서 핵심 내용과 확인할 점을 추린다.",
    steps: [
      ["핵심 찾기", "자료에서 가장 중요한 주장을 고르고 각각의 근거를 원문에서 찾아 줘."],
      ["요약하기", "처음 읽는 사람도 이해할 수 있도록 핵심을 세 문장으로 정리해 줘."],
      ["대조하기", "요약을 원문과 대조하고, 근거가 부족하거나 빠진 내용을 표시해 줘."],
    ],
  },
  {
    name: "선택지 비교",
    purpose: "같은 기준으로 대안을 비교하고 선택에 필요한 근거를 남긴다.",
    steps: [
      ["기준 정하기", "이번 선택의 목표와 꼭 지켜야 할 조건을 정리해 줘."],
      ["비교하기", "각 선택지를 같은 기준으로 비교하고, 확인되지 않은 항목은 비워 둬."],
      ["판단 정리", "어떤 조건에서 어느 선택지가 적합한지 이유와 함께 정리해 줘."],
    ],
  },
  {
    name: "실행 계획",
    purpose: "목표를 실행할 순서와 완료 조건으로 바꾼다.",
    steps: [
      ["목표 정리", "목표를 한 문장으로 적고, 무엇을 보면 달성했다고 판단할지 정해 줘."],
      ["순서 정하기", "할 일을 작은 단위로 나누고 먼저 끝나야 하는 일부터 배열해 줘."],
      ["첫 행동 정하기", "바로 시작할 행동 하나와 그다음 단계로 넘어갈 조건을 적어 줘."],
    ],
  },
  {
    name: "초안 다듬기",
    purpose: "전달하려는 뜻을 유지하면서 초안의 구성과 표현을 다듬는다.",
    steps: [
      ["의도 확인", "누가 읽을 글인지, 읽고 나서 무엇을 알거나 해야 하는지 정리해 줘."],
      ["초안 수정", "원문의 뜻을 유지하며 핵심이 먼저 오도록 순서를 바꾸고 중복을 줄여 줘."],
      ["최종 점검", "수정본에서 사실이나 뉘앙스가 달라진 곳을 찾아 원문과 대조해 줘."],
    ],
  },
];

export function recommendedTemplates(frame: string): AiTemplate[] {
  return recommendations.map(({ name, purpose, steps }) => ({
    name,
    purpose,
    frame,
    priorities: [],
    stages: steps.map(([title, task], i) => ({
      key: `step-${i + 1}`,
      title,
      access: "read",
      tasks: [task],
      skills: [],
    })),
  }));
}
