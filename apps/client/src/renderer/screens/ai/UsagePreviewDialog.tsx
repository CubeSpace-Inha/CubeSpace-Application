import { useState } from "react";
import type { Usage } from "@cubespace/protocol";
import { Dialog } from "../../components/Dialog";
import { Tabs } from "../../components/Tabs";
import "./UsagePreviewDialog.css";

type Props = { usage: Usage | null; onClose: () => void };

// 저장한 용도 미리보기: 단계 탭 + 그 단계 파일 본문
export function UsagePreviewDialog({ usage: u, onClose }: Props) {
  const [pick, setPick] = useState<{ id: string; i: number }>({ id: "", i: 0 });
  const i = u && pick.id === u.id ? pick.i : 0;
  return (
    <Dialog open={!!u} onClose={onClose} title={u ? `${u.name} · 미리보기` : ""}>
      {u && (
        <>
          <Tabs
            label="단계"
            options={u.stages.map((x) => x.title)}
            value={i}
            onChange={(n) => setPick({ id: u.id, i: n })}
          />
          <pre className="upre">{u.stages[i]?.md}</pre>
        </>
      )}
    </Dialog>
  );
}
