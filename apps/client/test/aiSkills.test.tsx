import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Snapshot } from "@cubespace/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeApi } from "../src/renderer/dev/fakeApi";
import { FIXTURES } from "../src/renderer/dev/fixtures";
import {
  appendMention,
  dollarToken,
  filterSkills,
  replaceToken,
  skillButtonLabel,
} from "../src/renderer/model/aiSkillToken";
import { AiScreen } from "../src/renderer/screens/AiScreen";
import type { ShellApi } from "../src/shell";

afterEach(cleanup);
const shell: ShellApi = {
  pickFolder: () => Promise.resolve(null),
  closeAiWindow: () => {},
  openAiWindow: () => Promise.resolve(),
  openMain: () => Promise.resolve(),
  openAccess: () => Promise.resolve(),
  openLink: () => Promise.resolve(false),
  openAiFile: () => Promise.resolve(),
  onGo: () => () => {},
};
const FD = "anthropics-skills-frontend-design";
const TF = "anthropics-skills-theme-factory";
const BG = "anthropics-skills-brand-guidelines";

// 끝난 작업이 있는 큐브 B의 다음 작업(지금 줄 u3 구현만의 첫 과정)에 스킬 ids를 붙인다(받은 것은 frontend-design뿐).
// 끝난 뒤의 입력칸 줄은 다음에 보내면 시킬 작업을 보인다
function scene(ids: string[], askInstall = true): Snapshot {
  const s = structuredClone(FIXTURES.aiDone!);
  const b = s.cubes.find((c) => c.slot === 1)!;
  const set = b.settings[b.current]!;
  s.usages.find((u) => u.id === set.usage)!.stages.find((x) => x.key === set.stage)!.skills = ids;
  s.settings.prefs.askInstall = askInstall;
  return s;
}
function mount(s: Snapshot) {
  const fake = createFakeApi(s);
  const install = vi.spyOn(fake.api, "installSkill");
  render(<AiScreen api={fake.api} shell={shell} slot={1} />);
  return { ...fake, install };
}
const box = () =>
  screen.findByRole("textbox", { name: /^(이번에 할 일|이어서 시킬 일)$/ }) as Promise<HTMLTextAreaElement>;
const type = (t: HTMLTextAreaElement, value: string) => {
  t.focus();
  t.setSelectionRange(value.length, value.length);
  fireEvent.change(t, { target: { value, selectionStart: value.length } });
};

it("$ 조각 찾기 · 바꾸기 · 끝에 붙이기 · 거르기 · 단추 글", () => {
  expect(dollarToken("$", 1)).toEqual({ start: 0, query: "" });
  expect(dollarToken("보고 $fro", 9)).toEqual({ start: 3, query: "fro" });
  expect(dollarToken("a$b", 3)).toBeNull();
  expect(dollarToken("$a b", 4)).toBeNull();
  expect(replaceToken("보고 $fro 하자", 7, { start: 3, query: "fro" }, "frontend-design")).toEqual({
    text: "보고 $frontend-design  하자",
    caret: 20,
  });
  expect(appendMention("", "x")).toEqual({ text: "$x ", caret: 3 });
  expect(appendMention("가", "x").text).toBe("가 $x ");
  const rows = [
    { id: "1", name: "frontend-design", ok: true },
    { id: "2", name: "theme-factory", ok: false },
  ];
  expect(filterSkills(rows, "THEME").map((r) => r.id)).toEqual(["2"]);
  expect(skillButtonLabel(rows)).toBe("스킬 2개 중 1개");
  expect(skillButtonLabel([rows[0]!])).toBe("스킬 1개");
  expect(skillButtonLabel([])).toBe("");
});

it("스킬이 없으면 단추가 없다, 하나만 받았으면 2개 중 1개, 다 받았으면 2개", async () => {
  mount(scene([]));
  await box();
  expect(screen.queryByRole("button", { name: /^스킬/ })).toBeNull();
  cleanup();
  mount(scene([FD, TF]));
  expect(await screen.findByRole("button", { name: "스킬 2개 중 1개" })).toBeTruthy();
  cleanup();
  const s = scene([FD, TF]);
  s.skills.find((k) => k.id === TF)!.installed = true;
  mount(s);
  expect(await screen.findByRole("button", { name: "스킬 2개" })).toBeTruthy();
});

it("스킬 목록 줄에는 내부 판정문(desc) 대신 하는 일을 보인다", async () => {
  const s = scene([FD, TF]);
  const tf = s.skills.find((k) => k.id === TF)!;
  tf.purpose = "문서에 테마를 입힌다";
  tf.desc = "자동 검사 판정문";
  s.skills.find((k) => k.id === FD)!.desc = "자동 검사 판정문";
  mount(s);
  fireEvent.click(await screen.findByRole("button", { name: "스킬 2개 중 1개" }));
  const menu = screen.getByRole("menu", { name: "이 과정의 스킬" });
  expect(within(menu).getByText("문서에 테마를 입힌다")).toBeTruthy();
  expect(within(menu).queryByText("자동 검사 판정문")).toBeNull();
});

it("단추로 목록을 열고 받은 스킬을 누르면 글 끝에 $이름 이 들어가고 초점이 입력칸으로 간다", async () => {
  mount(scene([FD, TF]));
  const t = await box();
  type(t, "고쳐 줘");
  fireEvent.click(screen.getByRole("button", { name: "스킬 2개 중 1개" }));
  const menu = screen.getByRole("menu", { name: "이 과정의 스킬" });
  fireEvent.click(within(menu).getByRole("menuitem", { name: /frontend-design/ }));
  expect(t.value).toBe("고쳐 줘 $frontend-design ");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(t);
  expect(t.selectionStart).toBe(t.value.length);
});

it("철회된 스킬은 철회됨으로 보이고 받기 단추가 없다", async () => {
  const s = scene([FD, TF]);
  s.skills.find((k) => k.id === TF)!.state = "revoked";
  mount(s);
  await box();
  fireEvent.click(screen.getByRole("button", { name: /^스킬/ }));
  const row = screen.getByRole("group", { name: "theme-factory" });
  expect(within(row).getByText("철회됨")).toBeTruthy();
  expect(within(row).queryByText("아직 받지 않음")).toBeNull();
  expect(within(row).queryByRole("button", { name: "받기" })).toBeNull();
});

it("못 받은 스킬은 아직 받지 않음과 받기, 누르면 $가 들어가지 않는다", async () => {
  const { install } = mount(scene([FD, TF], false));
  const t = await box();
  fireEvent.click(screen.getByRole("button", { name: "스킬 2개 중 1개" }));
  const row = screen.getByRole("group", { name: "theme-factory" });
  expect(within(row).getByText("아직 받지 않음")).toBeTruthy();
  expect(screen.queryByRole("menuitem", { name: /theme-factory/ })).toBeNull();
  fireEvent.click(within(row).getByRole("button", { name: "받기" }));
  expect(install).toHaveBeenCalledWith(TF);
  expect(t.value).toBe("");
  // 받고 나면 쓸 수 있는 줄이 된다
  fireEvent.click(await screen.findByRole("menuitem", { name: /theme-factory/ }));
  expect(t.value).toBe("$theme-factory ");
});

it("askInstall이 켜져 있으면 출처와 라이선스를 보이는 확인을 거치고, 그만두면 받지 않는다", async () => {
  const { install } = mount(scene([FD, TF], true));
  await box();
  fireEvent.click(screen.getByRole("button", { name: "스킬 2개 중 1개" }));
  fireEvent.click(within(screen.getByRole("group", { name: "theme-factory" })).getByRole("button", { name: "받기" }));
  const dlg = screen.getByRole("dialog", { name: "스킬 받기" });
  expect(within(dlg).getByText("출처")).toBeTruthy();
  expect(within(dlg).getByText("라이선스")).toBeTruthy();
  fireEvent.click(within(dlg).getByRole("button", { name: "그만두기" }));
  expect(install).not.toHaveBeenCalled();
  expect(screen.getByRole("group", { name: "theme-factory" })).toBeTruthy();
  fireEvent.click(within(screen.getByRole("group", { name: "theme-factory" })).getByRole("button", { name: "받기" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "받기" }));
  expect(install).toHaveBeenCalledWith(TF);
  await screen.findByRole("menuitem", { name: /theme-factory/ });
});

it("받기가 거절되면 까닭 글이 보이고 단추는 다시 쓸 수 있다", async () => {
  const { install } = mount(scene([FD, TF], false));
  await box();
  install.mockRejectedValueOnce(new Error("받은 파일이 목록과 달라요"));
  fireEvent.click(screen.getByRole("button", { name: "스킬 2개 중 1개" }));
  const row = screen.getByRole("group", { name: "theme-factory" });
  fireEvent.click(within(row).getByRole("button", { name: "받기" }));
  expect((await screen.findByRole("alert")).textContent).toBe("받은 파일이 목록과 달라요");
  await waitFor(() =>
    expect(
      (
        within(screen.getByRole("group", { name: "theme-factory" })).getByRole("button", {
          name: "받기",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
});

it("받는 동안 받기 단추가 잠긴다", async () => {
  const { install } = mount(scene([FD, TF], false));
  await box();
  let done!: () => void;
  install.mockImplementationOnce(() => new Promise<void>((r) => (done = r)));
  fireEvent.click(screen.getByRole("button", { name: "스킬 2개 중 1개" }));
  const b = within(screen.getByRole("group", { name: "theme-factory" })).getByRole("button", { name: "받기" });
  fireEvent.click(b);
  await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(true));
  act(() => done());
  await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
});

it("$를 치면 목록이 뜨고 $ 뒤 글로 거르고 고르면 그 $… 조각이 $이름 으로 바뀐다", async () => {
  mount(scene([FD, TF, BG]));
  const t = await box();
  type(t, "보고 $");
  expect(screen.getByRole("menu", { name: "이 과정의 스킬" })).toBeTruthy();
  expect(screen.getByRole("menu").querySelectorAll(".skr")).toHaveLength(3);
  type(t, "보고 $FRO");
  expect(screen.getByRole("menu").querySelectorAll(".skr")).toHaveLength(1);
  fireEvent.click(screen.getByRole("menuitem", { name: /frontend-design/ }));
  expect(t.value).toBe("보고 $frontend-design ");
  expect(document.activeElement).toBe(t);
  expect(t.selectionStart).toBe(t.value.length);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("단어 중간의 $는 목록을 열지 않는다, 맞는 이름이 없으면 안내", async () => {
  mount(scene([FD]));
  const t = await box();
  type(t, "a$");
  expect(screen.queryByRole("menu")).toBeNull();
  type(t, "$zzz");
  expect(screen.getByText("맞는 스킬이 없어요.")).toBeTruthy();
});

it("Esc와 바깥 누름으로 닫힌다", async () => {
  mount(scene([FD]));
  const t = await box();
  type(t, "$");
  fireEvent.keyDown(t, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "스킬 1개" }));
  expect(screen.getByRole("menu")).toBeTruthy();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("스냅샷이 와도 열린 목록 · 거른 글 · 입력 글 · 초점이 그대로다", async () => {
  const fake = mount(scene([FD, TF]));
  const t = await box();
  type(t, "가 $the");
  expect(screen.getByRole("menu")).toBeTruthy();
  const next = scene([FD, TF]);
  next.cubes.find((c) => c.slot === 1)!.ai!.flow.push({ id: "n1", kind: "say", text: "새 말" });
  act(() => fake.push(next));
  await screen.findByText("새 말");
  expect(screen.getByRole("menu")).toBeTruthy();
  expect(screen.queryByRole("menuitem", { name: /frontend-design/ })).toBeNull();
  expect(screen.getByRole("group", { name: "theme-factory" })).toBeTruthy();
  expect(t.value).toBe("가 $the");
  expect(document.activeElement).toBe(t);
});

it("단추로 연 목록은 초점이 단추에 있어도 Esc로 닫힌다", async () => {
  mount(scene([FD]));
  await box();
  const b = screen.getByRole("button", { name: "스킬 1개" });
  fireEvent.click(b);
  b.focus();
  expect(screen.getByRole("menu")).toBeTruthy();
  fireEvent.keyDown(b, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
});

it("받는 중에 목록을 닫았다 다시 열어도 그 스킬의 받기는 잠겨 있다", async () => {
  const { install } = mount(scene([FD, TF], false));
  await box();
  let done!: () => void;
  install.mockImplementationOnce(() => new Promise<void>((r) => (done = r)));
  const open = () => fireEvent.click(screen.getByRole("button", { name: "스킬 2개 중 1개" }));
  const get = () => within(screen.getByRole("group", { name: "theme-factory" })).getByRole("button", { name: "받기" });
  open();
  fireEvent.click(get());
  await waitFor(() => expect((get() as HTMLButtonElement).disabled).toBe(true));
  open(); // 닫기
  expect(screen.queryByRole("menu")).toBeNull();
  open();
  expect((get() as HTMLButtonElement).disabled).toBe(true);
  act(() => done());
  await waitFor(() => expect((get() as HTMLButtonElement).disabled).toBe(false));
});

// #33 보낼 때 이 작업에 쓸 스킬 중 못 받은 것이 있으면 묻는다
describe("보내기 전 못 받은 스킬", () => {
  const start = async (s: Snapshot) => {
    const m = mount(s);
    const startAi = vi.spyOn(m.api, "startAi");
    type(await box(), "할 일");
    fireEvent.click(screen.getByRole("button", { name: "보내기" }));
    return { ...m, startAi };
  };

  it("askInstall이 켜져 있으면 못 받은 스킬을 보이며 묻고, 받고 시작하면 받은 뒤 시작한다", async () => {
    const { install, startAi } = await start(scene([FD, TF, BG]));
    const dlg = await screen.findByRole("dialog", { name: "필요한 스킬 받기" });
    expect(within(dlg).getByText("theme-factory")).toBeTruthy();
    expect(within(dlg).getByText("brand-guidelines")).toBeTruthy();
    expect(within(dlg).queryByText("frontend-design")).toBeNull();
    expect(startAi).not.toHaveBeenCalled();
    fireEvent.click(within(dlg).getByRole("button", { name: "받고 시작" }));
    await waitFor(() => expect(startAi).toHaveBeenCalledWith(1, "할 일", undefined, undefined, expect.any(String)));
    expect(install.mock.calls).toEqual([[TF], [BG]]);
    expect(screen.queryByRole("dialog", { name: "필요한 스킬 받기" })).toBeNull();
  });

  it("받지 않고 시작하면 받지 않고 시작하고, 그만두면 아무것도 하지 않고 글이 남는다", async () => {
    const { install, startAi } = await start(scene([FD, TF]));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "필요한 스킬 받기" })).getByRole("button", {
        name: "그만두기",
      }),
    );
    expect(screen.queryByRole("dialog", { name: "필요한 스킬 받기" })).toBeNull();
    expect((await box()).value).toBe("할 일");
    expect(startAi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "보내기" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "필요한 스킬 받기" })).getByRole("button", {
        name: "받지 않고 시작",
      }),
    );
    await waitFor(() => expect(startAi).toHaveBeenCalledWith(1, "할 일", undefined, undefined, expect.any(String)));
    expect(install).not.toHaveBeenCalled();
  });

  it("askInstall이 꺼져 있으면 묻지 않고 받은 뒤 시작한다", async () => {
    const { install, startAi } = await start(scene([FD, TF], false));
    await waitFor(() => expect(startAi).toHaveBeenCalledWith(1, "할 일", undefined, undefined, expect.any(String)));
    expect(install).toHaveBeenCalledWith(TF);
    expect(screen.queryByRole("dialog", { name: "필요한 스킬 받기" })).toBeNull();
  });

  it("받기가 거절되면 까닭을 보이고 시작하지 않는다", async () => {
    const s = scene([FD, TF]);
    const m = mount(s);
    const startAi = vi.spyOn(m.api, "startAi");
    m.install.mockRejectedValueOnce(new Error("받은 파일이 목록과 달라요"));
    type(await box(), "할 일");
    fireEvent.click(screen.getByRole("button", { name: "보내기" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "필요한 스킬 받기" })).getByRole("button", {
        name: "받고 시작",
      }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe("받은 파일이 목록과 달라요");
    expect(startAi).not.toHaveBeenCalled();
  });

  it("다 받았거나 철회된 것뿐이면 묻지 않고 바로 시작한다", async () => {
    const s = scene([FD, TF]);
    s.skills.find((k) => k.id === TF)!.state = "revoked";
    const { install, startAi } = await start(s);
    await waitFor(() => expect(startAi).toHaveBeenCalledWith(1, "할 일", undefined, undefined, expect.any(String)));
    expect(install).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "필요한 스킬 받기" })).toBeNull();
  });
});
