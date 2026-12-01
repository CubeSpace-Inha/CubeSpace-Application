// 연결 줄의 PC 그림(시안 I.pc)
export function PcGlyph() {
  return (
    <svg className="pcg" viewBox="0 0 48 40" aria-hidden="true">
      <rect className="b" x="2" y="2" width="44" height="28" rx="4" />
      <rect className="s" x="5" y="5" width="38" height="22" rx="1.6" />
      <path className="b" d="M20 30h8l1.6 6H18.4z" />
      <rect className="b" x="13" y="35.2" width="22" height="2.8" rx="1.4" />
    </svg>
  );
}
