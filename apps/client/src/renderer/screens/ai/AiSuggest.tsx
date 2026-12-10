// 입력칸 바로 위 한 줄(시안 .sugBar). 추천을 받는 중이면 안내만, 받았으면 알약. 고르면 입력칸에 채우고 보내지는 않는다
export function AiSuggest({ suggestions, onPick }: { suggestions: string[] | "wait"; onPick: (text: string) => void }) {
  if (suggestions === "wait")
    return (
      <p className="sugWait" role="status">
        다음 할 일을 고르는 중
      </p>
    );
  if (!suggestions.length) return null;
  return (
    <div className="sugBar" role="group" aria-label="다음에 할 일">
      <span className="lbl">다음</span>
      {suggestions.map((s, i) => (
        <button key={s} type="button" className="pill" onClick={() => onPick(s)}>
          {s}
          {i === 0 && (
            <kbd className="kbd" aria-hidden="true">
              Tab
            </kbd>
          )}
        </button>
      ))}
    </div>
  );
}
