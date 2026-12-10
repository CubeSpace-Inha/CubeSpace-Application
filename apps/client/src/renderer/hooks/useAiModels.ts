import { useEffect, useState } from "react";
import type { AiModel, CubeSpaceApi } from "@cubespace/protocol";

// 모델 목록을 한 번 읽는다. 읽지 못하면 빈 목록이라 화면은 모델 id를 그대로 보여 준다
export function useAiModels(api: CubeSpaceApi): AiModel[] {
  const [models, setModels] = useState<AiModel[]>([]);
  useEffect(() => {
    let active = true;
    api.listAiModels().then(
      (rows) => {
        if (active) setModels(rows);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [api]);
  return models;
}
