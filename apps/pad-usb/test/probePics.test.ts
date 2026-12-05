import { describe, expect, it } from "vitest";
import { checkPic, encodePic, PIC_MAX } from "../../../packages/protocol/src/pic";
import { probePics } from "../src/probePics";

describe("probePics", () => {
  it("큰 그림은 593바이트, 작은 그림은 4 + 3 + 2 + 32바이트이고 둘 다 올바른 그림", () => {
    const [big, small] = probePics();
    expect(probePics().every((p) => checkPic(p.pic))).toBe(true);
    expect(encodePic(big!.pic).length).toBe(PIC_MAX);
    expect(encodePic(small!.pic).length).toBe(41);
  });
});
