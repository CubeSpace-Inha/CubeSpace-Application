// 계정 줄의 연결됨 글(시안 ACC.on): 요금제 첫 글자를 대문자로, 요금제가 없으면 요금제 말 없이
export function planText(plan: string | null): string {
  return plan ? `${plan.charAt(0).toUpperCase()}${plan.slice(1)} 요금제로 연결됐어요` : "연결됐어요";
}
