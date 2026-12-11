import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { AiModel } from "@cubespace/protocol";
import { StageAi } from "../src/renderer/screens/presets/StageAi";
import { StagePipe } from "../src/renderer/screens/presets/StagePipe";

afterEach(cleanup);

const MODELS: AiModel[] = [
  {
    model: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    isDefault: true,
    defaultEffort: "medium",
    efforts: ["low", "medium", "high", "xhigh", "max"],
  },
  { model: "gpt-6.2-astra", name: "GPT-6.2 Astra", isDefault: false, defaultEffort: "low", efforts: ["low", "medium"] },
  {
    model: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    isDefault: false,
    defaultEffort: "medium",
    efforts: ["low", "medium", "high", "ultra"],
  },
  { model: "gpt-6.0-old", name: "GPT-6.0 Old", isDefault: false, defaultEffort: "medium", efforts: ["medium", "high"] },
];

function Harness({ start = {} }: { start?: { model?: string; effort?: string } }) {
  const [stage, setStage] = useState(start);
  return (
    <>
      <StageAi stage={stage} models={MODELS} locked={false} onChange={(p) => setStage({ ...stage, ...p })} />
      <output aria-label="값">{JSON.stringify(stage)}</output>
    </>
  );
}
const value = () => JSON.parse(screen.getByLabelText("값").textContent!) as unknown;

it("모델 줄을 누르면 목록이 열리고 고르면 단계 model이 바뀐다", () => {
  render(<Harness />);
  const line = screen.getByRole("button", { name: /GPT-6.2 Sol/ });
  expect(line.getAttribute("aria-haspopup")).toBe("listbox");
  fireEvent.click(line);
  const list = screen.getByRole("listbox");
  expect(within(list).getAllByRole("option")).toHaveLength(3);
  fireEvent.click(within(list).getByRole("button", { name: /이전 모델/ }));
  expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(4);
  fireEvent.click(screen.getByRole("option", { name: "GPT-6.2 Astra" }));
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(value()).toEqual({ model: "gpt-6.2-astra", effort: "medium" });
  expect(screen.getByRole("button", { name: /GPT-6.2 Astra/ })).toBeTruthy();
});

it("새 모델이 지금 세기를 지원하지 않으면 그 모델의 기본 세기로 바뀐다", () => {
  render(<Harness start={{ effort: "max" }} />);
  fireEvent.click(screen.getByRole("button", { name: /GPT-6.2 Sol/ }));
  fireEvent.click(screen.getByRole("option", { name: "GPT-6.2 Astra" }));
  expect(value()).toEqual({ model: "gpt-6.2-astra", effort: "low" });
});

it("막대를 옮기면 세기 글자만 바뀌고 단계 effort가 바뀐다", () => {
  render(<Harness />);
  const slider = screen.getByRole("slider", { name: "생각 세기" });
  expect(slider.getAttribute("aria-valuetext")).toBe("Medium");
  fireEvent.change(slider, { target: { value: "3" } });
  expect(slider.getAttribute("aria-valuetext")).toBe("Extra High");
  expect(screen.getByRole("button", { name: /GPT-6.2 Sol/ }).textContent).toContain("Extra High");
  expect(value()).toEqual({ effort: "xhigh" });
});

it("모델이 지원하지 않는 세기는 칸에 없다", () => {
  render(<Harness start={{ model: "gpt-6.1-terra" }} />);
  const slider = screen.getByRole("slider", { name: "생각 세기" });
  expect(slider.getAttribute("max")).toBe("2"); // low · medium · high만. ultra는 뺀다
  fireEvent.change(slider, { target: { value: "2" } });
  expect(slider.getAttribute("aria-valuetext")).toBe("High");
});

it("막대에 없는 세기는 실제 이름을 보이고 가까운 칸에 놓되 끌기 전에는 값을 바꾸지 않는다", () => {
  render(<Harness start={{ effort: "ultra" }} />);
  const slider = screen.getByRole("slider", { name: "생각 세기" }) as HTMLInputElement;
  expect(slider.getAttribute("aria-valuetext")).toBe("Ultra");
  expect(screen.getByRole("button", { name: /GPT-6.2 Sol/ }).textContent).toContain("Ultra");
  expect(slider.value).toBe("4"); // 가장 가까운 칸: Max
  expect(value()).toEqual({ effort: "ultra" });
  fireEvent.change(slider, { target: { value: "2" } });
  expect(value()).toEqual({ effort: "high" });
});

it("목록을 닫으면 이전 모델 펼침도 접힌다", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: /GPT-6.2 Sol/ }));
  fireEvent.click(screen.getByRole("button", { name: /이전 모델/ }));
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: /GPT-6.2 Sol/ }));
  expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(3);
});

it("과정 줄은 모델과 세기를 두 줄로 보인다", () => {
  const stages = [
    { key: "a", title: "기획", access: "read" as const, tasks: [], skills: [], model: "gpt-6.2-astra", effort: "low" },
    { key: "b", title: "구현", access: "write" as const, tasks: [], skills: [] },
  ];
  render(<StagePipe stages={stages} index={0} models={MODELS} base={{ effort: "high" }} onPick={() => {}} />);
  const a = screen.getByRole("button", { name: /기획/ });
  expect(within(a).getByText("6.2 Astra")).toBeTruthy();
  expect(within(a).getByText("Low")).toBeTruthy();
  const b = screen.getByRole("button", { name: /구현/ });
  expect(within(b).getByText("6.2 Sol")).toBeTruthy(); // 기본 모델
  expect(within(b).getByText("High")).toBeTruthy(); // 프리셋 값
});
