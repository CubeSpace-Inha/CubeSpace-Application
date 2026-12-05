// 한 줄 더하기 칸(시안 #pri-add · #t-add): 글을 적고 Enter. 한글을 조합하는 중의 Enter는 글자를 맺는 키라서 넘긴다.
// 받아들여졌을 때만(onAdd가 true) 비운다. 칸은 그대로 두고 값만 이쪽이 쥐므로, 스냅샷이 와도 글자와 초점이 남는다.
export function AddInput({
  label,
  placeholder,
  max,
  disabled = false,
  onAdd,
}: {
  label: string;
  placeholder: string;
  max: number;
  disabled?: boolean;
  onAdd: (text: string) => boolean;
}) {
  return (
    <input
      className="tin"
      maxLength={max}
      aria-label={label}
      placeholder={placeholder}
      disabled={disabled}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
        const el = e.currentTarget;
        if (el.value.trim() && onAdd(el.value)) el.value = "";
      }}
    />
  );
}
