import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { expect, it, vi } from "vitest";
import { ThinSlider } from "../src/renderer/parts/ThinSlider";
import { useDialogFocus } from "../src/renderer/hooks/useDialogFocus";
it("막대 이름 · 값 변경 · 두 번 눌러 복원 · 잠금", () => {
  const props = {
    id: "s",
    label: "밝기",
    value: 10,
    min: -50,
    max: 50,
    display: "+10",
    changed: true,
    onChange: vi.fn(),
    onReset: vi.fn(),
  };
  const view = render(<ThinSlider {...props} />);
  const input = screen.getByRole("slider", { name: "밝기" });
  fireEvent.change(input, { target: { value: "11" } });
  expect(props.onChange).toHaveBeenCalledWith(11);
  fireEvent.doubleClick(input);
  expect(props.onReset).toHaveBeenCalledTimes(1);
  expect(screen.getByText("+10")).toBeTruthy();
  view.rerender(<ThinSlider {...props} disabled />);
  expect((input as HTMLInputElement).disabled).toBe(true);
  fireEvent.doubleClick(input);
  expect(props.onReset).toHaveBeenCalledTimes(1);
});
it("창이 포커스를 받고 순환하며 닫으면 복원한다", () => {
  const close = vi.fn();
  function Dialog() {
    const ref = useRef<HTMLDivElement>(null);
    useDialogFocus(ref, close);
    return (
      <div ref={ref}>
        <button>a</button>
        <button>b</button>
      </div>
    );
  }
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const view = render(<Dialog />);
  const a = screen.getByText("a"),
    b = screen.getByText("b");
  expect(document.activeElement).toBe(a);
  fireEvent.keyDown(a, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(b);
  fireEvent.keyDown(b, { key: "Tab" });
  expect(document.activeElement).toBe(a);
  fireEvent.keyDown(a, { key: "Escape" });
  expect(close).toHaveBeenCalled();
  view.unmount();
  expect(document.activeElement).toBe(opener);
  opener.remove();
});
