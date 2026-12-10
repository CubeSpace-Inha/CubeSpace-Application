import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StatusWidget } from "../src/renderer/status/StatusWidget";
import { deviceStatus } from "../src/main/deviceStatus";
import { OK } from "../src/renderer/dev/fixtures";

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
