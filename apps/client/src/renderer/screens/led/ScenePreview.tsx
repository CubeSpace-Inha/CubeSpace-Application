import type { LedPic } from "@cubespace/protocol";
import { PicView } from "../../parts/PicView";

export function ScenePreview({ pic, frame }: { pic: LedPic; frame: number }) {
  return (
    <div className="ledPreviewCube">
      <PicView
        pic={{ ...pic, frames: [pic.frames[frame]] }}
        size={52}
        look="tile"
        glow={4}
        label="큐브에 보이는 모습"
      />
    </div>
  );
}
