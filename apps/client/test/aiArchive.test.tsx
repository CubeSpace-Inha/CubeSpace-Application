import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { OK } from "../src/renderer/dev/fixtures";
import { AiArchive } from "../src/renderer/screens/ai/AiArchive";
afterEach(cleanup);

it("현재 작업과 큐브가 없어도 과거 작업의 질문과 답을 펼쳐 본다", async () => {
  const fake = createFakeApi(structuredClone(OK));
  await fake.api.startAi(1, "읽어 볼 문서");
  const id = (await fake.api.getSnapshot()).cubes[1]!.ai!.id!;
  const snapshot = await fake.api.getSnapshot();
  const request = snapshot.cubes[1]!.ai!.stages[0]!.tasks![0]!;
  snapshot.cubes[1]!.ai!.flow = [{ id: "partial", kind: "say", text: "자료를 살펴봤어요." }];
  fake.push(snapshot);
  await fake.api.askAi(1, id, "어느 단계예요?", [{ name: "질문 참고표.txt", base64: "YQ==" }]);
  await fake.api.stopAi(1);
  render(<AiArchive api={fake.api} />);
  fireEvent.click(screen.getByText("이전 작업 기록"));
  fireEvent.click(await screen.findByRole("button", { name: /읽어 볼 문서/ }));
  expect(await screen.findByText("어느 단계예요?")).toBeTruthy();
  expect(screen.getByText("질문 첨부 · 질문 참고표.txt")).toBeTruthy();
  expect(screen.getByText(/기획 단계의 질문에 대한 미리보기 답변/)).toBeTruthy();
  expect(screen.getByText(request)).toBeTruthy();
  expect(screen.getByText("중간 응답")).toBeTruthy();
  expect(screen.getByText("자료를 살펴봤어요.")).toBeTruthy();
});

it("작업이 많으면 한 페이지씩 읽고 이전 요청도 펼친다", async () => {
  const fake = createFakeApi(structuredClone(OK));
  for (let i = 0; i < 21; i++) {
    await fake.api.startAi(1, "실행 " + i);
    await fake.api.stopAi(1);
  }
  render(<AiArchive api={fake.api} />);
  fireEvent.click(screen.getByText("이전 작업 기록"));
  expect(await screen.findByRole("button", { name: /실행 20$/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /실행 0$/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "다음 페이지" }));
  fireEvent.click(await screen.findByRole("button", { name: /실행 0$/ }));
  expect(await screen.findByRole("article", { name: "작업 상세 기록" })).toBeTruthy();
});
