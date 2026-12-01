// @vitest-environment node
import { expect, it } from "vitest";
import { remoteMessage } from "../src/preload/remoteMessage";

it("Electron이 ipc 거절에 붙이는 앞말을 떼고 core의 글만 남긴다", () => {
  expect(
    remoteMessage("Error invoking remote method 'core:call': Error: 같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요"),
  ).toBe("같은 이름의 프리셋이 있어요. 이름을 바꿔 주세요");
  expect(remoteMessage("Error invoking remote method 'core:call': 지금은 받을 수 없어요")).toBe(
    "지금은 받을 수 없어요",
  );
  expect(remoteMessage("없는 프리셋이에요")).toBe("없는 프리셋이에요");
});
