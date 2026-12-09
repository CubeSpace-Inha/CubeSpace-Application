import "./dialogSetup";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { GuideItem } from "@cubespace/protocol";
import { GuideLibrary } from "../src/renderer/screens/presets/GuideLibrary";
import { createFakeApi } from "../src/renderer/dev/fakeApi";

afterEach(cleanup);

function guide(name: string, body: string, published = false): GuideItem {
  return { id: crypto.randomUUID(), name, body, published, imports: 2 };
}

async function open(mine: GuideItem[], active?: GuideItem) {
  const source = guide("자료 확인 가이드", "출처를 확인한다.\n\n작성일을 적는다.\n\n인용문을 보존한다.", true);
  const api = createFakeApi(undefined, { shelf: { mine, popular: [source] }, copies: {} }).api;
  if (active) await api.setDefaultGuide(active);
  render(<GuideLibrary api={api} defaultGuide={active} />);
  fireEvent.click(await screen.findByRole("button", { name: source.name }));
  fireEvent.click(screen.getByRole("button", { name: "내 지침에 적용" }));
  return { api, source };
}

it("기본 지침을 우선 선택하고 선택한 문단을 원문 순서로 덧붙인 결과를 보여 준다", async () => {
  const active = guide("검토 기준", "기존 기준", true);
  const other = guide("작성 기준", "다른 기준");
  const { api, source } = await open([other, active], active);
  expect((screen.getByRole("combobox", { name: "적용할 지침" }) as HTMLSelectElement).value).toBe(active.id);
  expect(screen.getByText("공개 중인 지침이라 적용하면 공유 본문도 바뀌어요.")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "선택한 문단 추가" }));
  const submit = () => screen.getByRole("button", { name: "적용하기" }) as HTMLButtonElement;
  expect(submit().disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "인용문을 보존한다." }));
  fireEvent.click(screen.getByRole("checkbox", { name: "출처를 확인한다." }));
  const expected = "기존 기준\n\n출처를 확인한다.\n\n인용문을 보존한다.";
  expect(screen.getByLabelText("적용 전").textContent).toBe("기존 기준");
  expect(screen.getByLabelText("적용 후").textContent).toBe(expected);
  fireEvent.click(submit());
  await screen.findByRole("heading", { name: active.name });
  expect((await api.getSnapshot()).defaultGuide?.body).toBe(expected);
  const result = await api.guideLibrary({ kind: "list" });
  expect(result.popular[0].body).toBe(source.body);
  expect(result.mine.find((g) => g.id === other.id)?.body).toBe("다른 기준");
});

it("적용 대상을 바꿔 미리 본 지침의 본문만 전체 교체한다", async () => {
  const first = guide("처음 지침", "유지");
  const target = guide("선택한 지침", "교체 전");
  const { api, source } = await open([first, target]);
  fireEvent.change(screen.getByRole("combobox", { name: "적용할 지침" }), { target: { value: target.id } });
  fireEvent.click(screen.getByRole("radio", { name: "본문 전체 교체" }));
  expect(screen.getByLabelText("적용 전").textContent).toBe("교체 전");
  expect(screen.getByLabelText("적용 후").textContent).toBe(source.body);
  fireEvent.click(screen.getByRole("button", { name: "적용하기" }));
  await screen.findByRole("heading", { name: target.name });
  expect((await api.guideLibrary({ kind: "list" })).mine.map((g) => g.body)).toEqual(["유지", source.body]);
});

it("새 지침을 적용하다 실패해도 이름과 대상을 유지하고 중복 요청을 막는다", async () => {
  const { api, source } = await open([]);
  fireEvent.change(screen.getByRole("textbox", { name: "새 지침 이름" }), { target: { value: "새 기준" } });
  fireEvent.click(screen.getByRole("radio", { name: "본문 전체 교체" }));
  let reject!: (reason: Error) => void;
  const calls = vi.spyOn(api, "guideLibrary").mockImplementationOnce(
    () =>
      new Promise((_resolve, r) => {
        reject = r;
      }),
  );
  const submit = screen.getByRole("button", { name: "적용하기" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(calls).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error("연결 실패")));
  expect(screen.getByRole("alert").textContent).toContain("연결 실패");
  fireEvent.click(submit);
  await screen.findByRole("heading", { name: "새 기준" });
  expect(calls.mock.calls[0]).toEqual(calls.mock.calls[1]);
  expect((await api.guideLibrary({ kind: "list" })).mine).toMatchObject([
    { name: "새 기준", body: source.body, published: false },
  ]);
});
