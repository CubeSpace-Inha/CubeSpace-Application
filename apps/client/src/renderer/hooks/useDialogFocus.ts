import { useEffect, useRef, type RefObject } from "react";
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const opener = document.activeElement;
    const controls = () =>
      Array.from(
        root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]'),
      ).filter((el) => !el.closest("[hidden]") && el.tabIndex >= 0);
    controls()[0]?.focus();
    function trap(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const all = controls(),
        from = document.activeElement;
      if (!root?.contains(from) || (e.shiftKey ? from === all[0] : from === all.at(-1))) {
        e.preventDefault();
        (e.shiftKey ? all.at(-1) : all[0])?.focus();
      }
    }
    document.addEventListener("keydown", trap, true);
    return () => {
      document.removeEventListener("keydown", trap, true);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [ref]);
}
