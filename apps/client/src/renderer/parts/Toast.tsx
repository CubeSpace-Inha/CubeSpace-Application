// 알림 글(시안 .toast): 앱 창 아래 가운데에 뜬다. 언제 사라질지는 띄운 쪽(useToast, 2.6초)이 정한다.
export function Toast({ text }: { text: string }) {
  return (
    <div className="toast" role="status">
      {text}
    </div>
  );
}
