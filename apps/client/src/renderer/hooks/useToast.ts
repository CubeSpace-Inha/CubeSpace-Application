import { useCallback, useEffect, useRef, useState } from "react";

const FADE_MS = 150;

// 화면 아래 알림 한 줄. show(글자)로 띄우면 ms 뒤에 흐려지기 시작해 0.15초 뒤에 사라진다.
// 움직임 줄이기를 켠 사람에게는 흐려지지 않고 바로 사라진다.
export function useToast(ms = 2600) {
  const [text, setText] = useState("");
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback(
    (next: string) => {
      setText(next);
      setVisible(true);
      setLeaving(false);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return setVisible(false);
        setLeaving(true);
        timer.current = setTimeout(() => setVisible(false), FADE_MS);
      }, ms);
    },
    [ms],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return { text, visible, leaving, show };
}
