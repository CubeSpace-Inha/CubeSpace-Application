import { useCallback, useEffect, useState } from "react";
import type { AiModel, CubeSpaceApi } from "@cubespace/protocol";
import { errText } from "../model/errText";

// 모델 목록을 읽는다. 못 읽으면 빈 목록과 오류 글을 주고, reload로 다시 읽는다
export function useAiModels(api: CubeSpaceApi) {
  const [models, setModels] = useState<AiModel[]>([]);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let active = true;
    api.listAiModels(tries > 0).then(
      (rows) => {
        if (!active) return;
        setModels(rows);
        setError("");
      },
      (e: unknown) => {
        if (active) setError(errText(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api, tries]);
  const reload = useCallback(() => setTries((n) => n + 1), []);
  return { models, error, reload };
}
