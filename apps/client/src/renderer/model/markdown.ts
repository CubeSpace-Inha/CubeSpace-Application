export type MdInline = { t: "text" | "b" | "code"; v: string } | { t: "a"; v: string; href: string };
export type MdBlock =
  | { t: "h"; level: 1 | 2 | 3; v: MdInline[] }
  | { t: "p"; v: MdInline[] }
  | { t: "ul" | "ol"; items: MdInline[][] }
  | { t: "code"; v: string }
  | { t: "quote"; v: MdInline[] }
  | { t: "table"; head: MdInline[][]; rows: MdInline[][][] };

// 줄 안 글: `코드` · **굵게** · ![대체 글](주소) · [글](주소). 그 밖(HTML 태그 포함)은 글자 그대로
const INLINE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(!?)\[([^\]\n]*)\]\(([^)\s]*)\)/g;

function inline(src: string): MdInline[] {
  const out: MdInline[] = [];
  const text = (v: string) => {
    if (!v) return;
    const last = out.at(-1);
    if (last?.t === "text") last.v += v;
    else out.push({ t: "text", v });
  };
  let at = 0;
  for (const m of src.matchAll(INLINE)) {
    text(src.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ t: "code", v: m[1] });
    else if (m[2] !== undefined) out.push({ t: "b", v: m[2] });
    else if (m[3])
      text(m[4]!); // 이미지는 불러오지 않고 대체 글만
    else if (/^https?:\/\//i.test(m[5]!)) out.push({ t: "a", v: m[4]!, href: m[5]! });
    else text(m[0]); // http(s)가 아닌 링크(javascript: 등)는 누를 수 없는 글자
  }
  text(src.slice(at));
  return out;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => inline(c.trim()));
const SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const UL = /^\s*[-*]\s+(.*)$/;
const OL = /^\s*\d+\.\s+(.*)$/;

export function parseMarkdown(text: string): MdBlock[] {
  const lines = text.split(/\r?\n/);
  const out: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ t: "p", v: inline(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]!); i++) body.push(lines[i]!);
      out.push({ t: "code", v: body.join("\n") }); // 닫는 울타리가 없으면 끝까지가 코드
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      out.push({ t: "h", level: h[1]!.length as 1 | 2 | 3, v: inline(h[2]!.trim()) });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && SEP.test(lines[i + 1]!) && lines[i + 1]!.includes("-")) {
      flush();
      const head = cells(line);
      const rows: MdInline[][][] = [];
      for (i += 2; i < lines.length && lines[i]!.includes("|"); i++) rows.push(cells(lines[i]!));
      i--;
      out.push({ t: "table", head, rows });
      continue;
    }
    const q = /^\s*>\s?(.*)$/.exec(line);
    if (q) {
      flush();
      const last = out.at(-1);
      if (last?.t === "quote")
        last.v.push(...inline(" " + q[1]!)); // 이어진 인용은 한 덩어리
      else out.push({ t: "quote", v: inline(q[1]!) });
      continue;
    }
    const li = UL.exec(line) ?? OL.exec(line);
    if (li) {
      flush();
      const t = UL.test(line) ? "ul" : "ol";
      const last = out.at(-1);
      if (last && last.t === t) last.items.push(inline(li[1]!));
      else out.push({ t, items: [inline(li[1]!)] });
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return out;
}
