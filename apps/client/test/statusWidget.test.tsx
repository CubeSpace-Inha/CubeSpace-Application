import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StatusWidget } from "../src/renderer/status/StatusWidget";
import { deviceStatus, type DeviceStatus } from "../src/main/deviceStatus";
import { OK } from "../src/renderer/dev/fixtures";

// jsdom에는 PointerEvent가 없어 좌표와 단추가 빠진다: MouseEvent로 대신한다
window.PointerEvent ??= class extends MouseEvent {} as unknown as typeof PointerEvent;

it("큐브 아이콘으로 접고 펼치며 홈의 테마와 배터리 경고를 사용한다", () => {
  localStorage.setItem("cs-theme", "dark");
  try {
    const toggle = vi.fn();
    const compact = vi.fn();
    const status = deviceStatus({
      ...OK,
      cubes: [
        { ...OK.cubes[0]!, name: "A", battPct: 18 },
        { ...OK.cubes[1]!, name: "B", link: "down", downReason: "link", battPct: 32 },
      ],
    });
    const ui = render(<StatusWidget revision={0} compact={compact} status={status} expanded={false} toggle={toggle} />);
    expect(document.querySelectorAll(".slot-lights i")).toHaveLength(6);
    expect(document.querySelectorAll(".slot-lights i.on")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "장치 상태 보기" }));
    expect(toggle).toHaveBeenCalledOnce();
    expect(screen.queryByRole("img", { name: "A 모델" })).toBeNull();
    const models = document.getElementById("details");
    expect(models?.getAttribute("aria-hidden")).toBe("true");
    ui.rerender(<StatusWidget revision={0} compact={compact} status={status} expanded toggle={toggle} />);
    expect(document.getElementById("details")).toBe(models);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(screen.getByText("18%").classList.contains("low")).toBe(true);
    expect(screen.getByText("마지막 32%")).toBeTruthy();
    expect(screen.getByRole("img", { name: "패드 모델" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "A 모델" })).toBeTruthy();
    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.queryByText("패드 위")).toBeNull();
    expect(screen.getByText("연결 끊김")).toBeTruthy();
  } finally {
    localStorage.removeItem("cs-theme");
    delete document.documentElement.dataset.theme;
  }
});

it("옮길 수 있는 위젯은 끌면 위치만 옮기고 펼치지 않으며, 그냥 누르면 펼친다", () => {
  const toggle = vi.fn();
  const drag = vi.fn();
  render(
    <StatusWidget
      revision={0}
      compact={vi.fn()}
      status={deviceStatus(OK)}
      expanded={false}
      toggle={toggle}
      drag={drag}
    />,
  );
  const button = screen.getByRole("button", { name: "장치 상태 보기" });
  fireEvent.pointerDown(button, { button: 0, screenX: 10, screenY: 10 });
  fireEvent.pointerMove(button, { screenX: 40, screenY: 12 });
  fireEvent.pointerUp(button, { screenX: 40, screenY: 12 });
  fireEvent.click(button);
  expect(drag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "end"]);
  expect(toggle).not.toHaveBeenCalled();
  fireEvent.pointerDown(button, { button: 0, screenX: 10, screenY: 10 });
  fireEvent.pointerUp(button, { screenX: 11, screenY: 10 });
  fireEvent.click(button);
  expect(toggle).toHaveBeenCalledOnce();
});

it.each([
  ["up", deviceStatus(OK)],
  ["pad", deviceStatus({ ...OK, pad: { ...OK.pad, session: "lost" } })],
  ["service", deviceStatus(null)],
  ["wait", { title: "장치 확인 중", subtitle: "", state: "waiting", cubes: [] } as DeviceStatus],
])("큐브 마크 색으로 상태(%s)를 보여 준다", (kind, status) => {
  const { container } = render(
    <StatusWidget revision={0} compact={vi.fn()} status={status} expanded toggle={vi.fn()} />,
  );
  expect(container.querySelector<HTMLElement>(".widget-mark")?.dataset.state).toBe(kind);
});

it("위젯을 오른쪽 클릭하면 앱 메뉴를 연다", () => {
  const menu = vi.fn();
  const { container } = render(
    <StatusWidget
      revision={0}
      compact={vi.fn()}
      status={deviceStatus(OK)}
      expanded={false}
      toggle={vi.fn()}
      menu={menu}
    />,
  );
  fireEvent.contextMenu(within(container).getByRole("button", { name: "장치 상태 보기" }));
  expect(menu).toHaveBeenCalledOnce();
});

it("끌기가 취소되면 끝내고, 그 뒤 포인터를 움직여도 위젯이 따라오지 않는다", () => {
  cleanup();
  const drag = vi.fn();
  render(
    <StatusWidget
      revision={0}
      compact={vi.fn()}
      status={deviceStatus(OK)}
      expanded={false}
      toggle={vi.fn()}
      drag={drag}
    />,
  );
  const button = screen.getByRole("button", { name: "장치 상태 보기" });
  fireEvent.pointerDown(button, { button: 0, screenX: 10, screenY: 10 });
  fireEvent.pointerCancel(button);
  fireEvent.pointerMove(button, { screenX: 60, screenY: 10, buttons: 0 });
  expect(drag.mock.calls.map(([phase]) => phase)).toEqual(["start", "end"]);
});
