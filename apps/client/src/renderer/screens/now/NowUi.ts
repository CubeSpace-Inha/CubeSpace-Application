import { createContext } from "react";

// 지금 화면에서 같이 켜지는 것: 같은 큐브를 가리키는 칸들의 밝힘(hot), 창이 떠 있는 장치(sel), 찾는 중인 큐브(finding)
export type NowUiState = { hot: ReadonlySet<string>; sel: string | null; finding: string | null };

export const NowUi = createContext<NowUiState>({ hot: new Set(), sel: null, finding: null });
