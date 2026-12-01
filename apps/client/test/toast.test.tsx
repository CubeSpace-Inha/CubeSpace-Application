import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Toast } from "../src/renderer/parts/Toast";
import { useToast } from "../src/renderer/hooks/useToast";

function Host() {
  const t = useToast();
  return (
    <>
      <button onClick={() => t.show("저장했어요")}>띄우기</button>
      {t.visible && <Toast text={t.text} leaving={t.leaving} />}
    </>
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function showToast() {
  render(<Host />);
  act(() => screen.getByRole("button", { name: "띄우기" }).click());
}

it("알림 글은 2.6초 뒤에 흐려지기 시작하고 0.15초 뒤에 사라진다", () => {
  showToast();
  expect(screen.getByRole("status").className).toBe("toast");
  act(() => void vi.advanceTimersByTime(2599));
  expect(screen.getByRole("status").className).toBe("toast");
  act(() => void vi.advanceTimersByTime(1));
  expect(screen.getByRole("status").className).toBe("toast leaving");
  act(() => void vi.advanceTimersByTime(149));
  expect(screen.getByRole("status")).toBeTruthy();
  act(() => void vi.advanceTimersByTime(1));
  expect(screen.queryByRole("status")).toBeNull();
});

it("움직임 줄이기를 켜면 2.6초에 바로 사라진다", () => {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q.includes("reduce"),
    addEventListener() {},
    removeEventListener() {},
  }));
  showToast();
  act(() => void vi.advanceTimersByTime(2600));
  expect(screen.queryByRole("status")).toBeNull();
});
