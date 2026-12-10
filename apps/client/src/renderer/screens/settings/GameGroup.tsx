import { useState } from "react";
import { GAME_LEVELS, PAD_GAMES, gameBestOf, gameLevelOf } from "@cubespace/protocol";
import { Seg } from "../../parts/Seg";
import { Row } from "./Row";
import type { GroupProps } from "./GroupProps";

// 게임: 패드 게임의 난이도와 최고 기록. 게임은 패드 옆 버튼을 두 번 빠르게 누르면 시작한다
export function GameGroup({ s, api, fail }: GroupProps) {
  const p = s.settings.prefs;
  const level = gameLevelOf(p.gameLevel);
  // 기록 지우기는 한 번 더 눌러야 한다
  const [armed, setArmed] = useState(false);
  const any = PAD_GAMES.some((g) => GAME_LEVELS.some((_, i) => gameBestOf(p.gameBest, g.id, i) > 0));
  return (
    <>
      <p className="note">
        패드 옆 버튼을 두 번 빠르게 누르면 게임 모드로 들어가고, 한 번 더 두 번 누르면 나와요. 들어가면 먼저 게임을
        고르는 화면이 떠요. 큐브를 돌려 게임을 넘기고, 옆 버튼을 한 번 눌러 확정하세요. 시작 화면에서 큐브를 한 번
        두드리면 시작하고, 세 번 두드리면 처음부터예요. 큐브를 밀어 움직이면 돼요.
      </p>
      <h3>난이도</h3>
      <Row title="난이도" desc="패들 크기와 공 속도가 달라져요. 게임 시작 화면에서 큐브를 돌려도 바꿀 수 있어요">
        <Seg
          label="난이도"
          options={GAME_LEVELS.map((name, i) => [String(i), name] as const)}
          value={String(level)}
          onChange={(v) => void api.setPrefs({ gameLevel: Number(v) }).catch(fail)}
        />
      </Row>
      {PAD_GAMES.map((g) => (
        <section key={g.id} aria-label={`${g.name} 최고 기록`}>
          <h3>{g.name} 최고 기록</h3>
          {GAME_LEVELS.map((name, i) => {
            const best = gameBestOf(p.gameBest, g.id, i);
            return <Row key={name} title={name} value={best > 0 ? `${best}${g.unit}` : "기록 없음"} />;
          })}
        </section>
      ))}
      <Row title="기록 지우기" desc="모든 게임의 최고 기록을 지워요">
        <button
          type="button"
          className={armed ? "btn sm danger" : "btn sm ghost"}
          disabled={!any}
          onBlur={() => setArmed(false)}
          onClick={() => {
            if (!armed) return setArmed(true);
            setArmed(false);
            void api.setPrefs({ gameBest: {} }).catch(fail);
          }}
        >
          {armed ? "지우기 확인" : "기록 지우기"}
        </button>
      </Row>
    </>
  );
}
