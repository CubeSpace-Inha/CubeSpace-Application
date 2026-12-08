import { useEffect, useRef, useState } from "react";
import type { GroupProps } from "./GroupProps";

type Props = Pick<GroupProps, "api" | "toast" | "fail"> & {
  connected: boolean;
  cube?: { id: string; name: string };
};

export function DeviceSignal({ api, toast, fail, connected, cube }: Props) {
  const [pending, setPending] = useState(false);
  const generation = useRef(0);
  // 장치가 끊기거나 화면을 떠난 뒤에는 이전 요청의 알림을 띄우지 않는다.
  useEffect(
    () => () => {
      generation.current++;
    },
    [connected, cube?.id],
  );

  async function send() {
    const started = generation.current;
    setPending(true);
    try {
      if (cube) await api.findDevice(cube.id);
      else await api.rescanDevices();
      if (started === generation.current)
        toast(cube ? `큐브 ${cube.name}에 깜빡임을 요청했어요` : "큐브 검색을 요청했어요");
    } catch (e) {
      if (started === generation.current) fail(e);
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      className={cube ? "btn sm ghost" : "btn sm pri"}
      aria-label={cube ? `큐브 ${cube.name} 깜빡이기` : undefined}
      disabled={!connected || pending}
      onClick={() => void send()}
    >
      {cube ? "깜빡이기" : "전체 다시 찾기"}
    </button>
  );
}
