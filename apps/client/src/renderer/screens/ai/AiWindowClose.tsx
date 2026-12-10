export function AiWindowClose({ onClose }: { onClose(): void }) {
  return (
    <button
      type="button"
      className="aiWindowClose"
      aria-label="AI 창 닫기"
      title="AI 창 닫기 · 큐브를 살짝 들었다 놓거나, 홈에서 큐브를 눌러 AI 창 열기로, 상태 위젯을 오른쪽 클릭한 메뉴에서 다시 열 수 있어요"
      onClick={onClose}
    >
      <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
