// 글자를 고르고 복사할 수 있는 A4 PDF를 브라우저 안에서 만든다.
// 파일 구조와 글꼴 넣는 방식은 기존 앱의 dist/finote-report-pdf.js를 따른다.
export type Face = { font: Uint8Array; metrics: Uint8Array; length: number };
export type Fonts = { body: Face };
export type Color = readonly [number, number, number];
export const rgb = (hex: string): Color =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Color;

const te = new TextEncoder();
const enc = (s: string) => te.encode(s);
const join = (list: Uint8Array[]) => {
  const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of list) { out.set(b, at); at += b.length; }
  return out;
};
const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, "0");
const num = (n: number) => Number(n.toFixed(3));
type Glyphs = Map<number, [number, number]>;
const glyphs = (b: Uint8Array): Glyphs => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), m: Glyphs = new Map();
  for (let i = 0; i + 6 <= v.byteLength; i += 6) m.set(v.getUint16(i), [v.getUint16(i + 2), v.getUint16(i + 4)]);
  return m;
};

export const PAGE_W = 595.28, PAGE_H = 841.89;
type Page = { ops: string[]; links: ({ rect: number[] } & ({ url: string } | { page: number; top: number }))[] };

export function createPdf(fonts: Fonts) {
  const body = glyphs(fonts.body.metrics);
  const used: Glyphs = new Map();
  const missing = new Set<string>();
  const pages: Page[] = [];
  let cur: Page = { ops: [], links: [] };

  // The embedded font lacks the single-character cubic metre symbol.
  // Substitute before both line measurement and glyph encoding.
  const printable = (s: string) => s.replaceAll("㎥", "세제곱미터");
  const chars = (s: string) => [...printable(s).normalize("NFC")];
  const glyph = (m: Glyphs, c: string) => m.get(c.codePointAt(0)!) ?? m.get(63)!;
  function width(s: string, size: number) {
    return chars(s).reduce((n, c) => n + (glyph(body, c)[1] * size) / 1000, 0);
  }
  function wrap(s: string, size: number, max: number) {
    const out: string[] = [];
    for (const row of printable(s).split("\n")) {
      let line = "";
      const words = row.trim().split(/\s+/);
      for (let i = 0; i < words.length; i++) {
        let word = words[i];
        // A monetary unit belongs to the number. In a narrow table cell the
        // regular character fallback still applies to oversized tokens.
        if (/\d[조억]$/.test(word) && /^원/.test(words[i+1] ?? "")) {
          const joined = word+" "+words[i+1];
          if (width(joined,size)<=max) { word=joined; i++; }
        }
        const next = line ? line + " " + word : word;
        if (width(next, size) <= max) { line = next; continue; }
        if (line) out.push(line);
        line = "";
        for (const c of word) {
          if (line && width(line + c, size) > max) { out.push(line); line = c; } else line += c;
        }
      }
      out.push(line);
    }
    return out;
  }
  function text(x: number, y: number, s: string, size: number, color: Color, o: { bold?: boolean; right?: boolean } = {}) {
    if (!s) return;
    if (o.right) x -= width(s, size);
    const code = chars(s).map((c) => {
      const k = body.has(c.codePointAt(0)!) ? c.codePointAt(0)! : 63;
      if (k === 63 && c !== "?") missing.add(c);
      used.set(k, body.get(k)!);
      return hex(k);
    }).join("");
    const c = color.map(num).join(" "), bold = o.bold;
    cur.ops.push(`q ${c} rg ${c} RG ${bold ? num(size * 0.028) + " w " : ""}BT /F1 ${size} Tf ${bold ? 2 : 0} Tr 1 0 0 1 ${num(x)} ${num(PAGE_H - y)} Tm <${code}> Tj ET Q`);
  }
  const rect = (x: number, y: number, w: number, h: number, c: Color) =>
    cur.ops.push(`q ${c.map(num).join(" ")} rg ${num(x)} ${num(PAGE_H - y - h)} ${num(w)} ${num(h)} re f Q`);
  // Report graphics use the same top-down coordinate space as the type.
  function polygon(points: number[][], color: Color) {
    if (points.length < 3 || points.some(([x,y])=>!Number.isFinite(x+y))) return;
    const path = points.map(([x,y],i)=>num(x)+" "+num(PAGE_H-y)+(i?" l":" m")).join(" ");
    cur.ops.push("q "+color.map(num).join(" ")+" rg "+path+" h f Q");
  }
  const rule = (x: number, y: number, x2: number, c: Color, w = 0.5) =>
    cur.ops.push(`q ${c.map(num).join(" ")} RG ${w} w ${num(x)} ${num(PAGE_H - y)} m ${num(x2)} ${num(PAGE_H - y)} l S Q`);
  const link = (x: number, y: number, x2: number, size: number, url: string) => {
    if (url.startsWith("https://")) cur.links.push({ rect: [x, PAGE_H - y - 3, x2, PAGE_H - y + size], url });
  };
  const jump = (x:number, y:number, x2:number, page:number, top:number) => {
    if (!pages[page]) throw new RangeError("Missing report section");
    cur.links.push({rect:[x,PAGE_H-y-8,x2,PAGE_H-y+15],page,top});
  };
  const addPage = () => { cur = { ops: [], links: [] }; pages.push(cur); };
  const onPage = (i: number, draw: () => void) => { const keep = cur; cur = pages[i]; draw(); cur = keep; };

  function finish(title: string) {
    const objects: Uint8Array[] = [];
    const reserve = () => objects.push(new Uint8Array()) as number;
    const set = (id: number, s: string | Uint8Array) => { objects[id - 1] = typeof s === "string" ? enc(s) : s; return id; };
    const add = (s: string | Uint8Array) => set(reserve(), s);
    const stream = (b: Uint8Array, attrs = "") => add(join([enc(`<< /Length ${b.length} ${attrs} >>\nstream\n`), b, enc("\nendstream")]));
    const root = reserve(), tree = reserve();
    const addFont = (name: string, face: Face, used: Glyphs) => {
      if (!used.size) used.set(63, glyph(body, "?"));
      const file = stream(face.font, `/Filter /FlateDecode /Length1 ${face.length}`);
      const list = [...used].sort((a, b) => a[0] - b[0]);
      const map = new Uint8Array((list.at(-1)![0] + 1) * 2), view = new DataView(map.buffer);
      for (const [u, [g]] of list) view.setUint16(u * 2, g);
      let cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /${name}Unicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n`;
      for (let i = 0; i < list.length; i += 95) {
        const part = list.slice(i, i + 95);
        cmap += `${part.length} beginbfchar\n${part.map(([u]) => `<${hex(u)}> <${hex(u)}>`).join("\n")}\nendbfchar\n`;
      }
      cmap += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
      const gid = stream(map), uni = stream(enc(cmap));
      const desc = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [-1100 -1100 3100 2920] /ItalicAngle 0 /Ascent 1160 /Descent -288 /CapHeight 720 /StemV 80 /FontFile2 ${file} 0 R >>`);
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [${list.map(([u, [, w]]) => `${u} [${w}]`).join(" ")}] /CIDToGIDMap ${gid} 0 R >>`);
      return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${uni} 0 R >>`);
    };
    const f1 = addFont("NaruNotes", fonts.body, used);
    // Reserve page references before writing links to later sections.
    const kids = pages.map(() => reserve());
    pages.forEach((p,i) => {
      const content = stream(enc(p.ops.join("\n")));
      const annots = p.links.map(l => {
        const action = "page" in l
          ? `/Dest [${kids[l.page]} 0 R /XYZ 0 ${num(PAGE_H-l.top)} null]`
          : `/A << /S /URI /URI (${l.url.replace(/[\\()]/g, (c) => "\\" + c)}) >>`;
        return add(`<< /Type /Annot /Subtype /Link /Rect [${l.rect.map(num).join(" ")}] /Border [0 0 0] ${action} >>`);
      });
      set(kids[i], `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R >> >> /Contents ${content} 0 R ${annots.length ? `/Annots [${annots.map((a) => a + " 0 R").join(" ")}]` : ""} >>`);
    });
    set(root, `<< /Type /Catalog /Pages ${tree} 0 R /Lang (ko-KR) /ViewerPreferences << /DisplayDocTitle true >> >>`);
    set(tree, `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`);
    const info = add(`<< /Title <FEFF${[...title].map((c) => hex(c.charCodeAt(0))).join("")}> >>`);
    const parts = [enc("%PDF-1.7\n"), new Uint8Array([37, 226, 227, 207, 211, 10])], offsets: number[] = [];
    let at = parts[0].length + parts[1].length;
    objects.forEach((o, i) => {
      const b = join([enc(`${i + 1} 0 obj\n`), o, enc("\nendobj\n")]);
      offsets.push(at); at += b.length; parts.push(b);
    });
    parts.push(enc(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${at}\n%%EOF\n`));
    return join(parts);
  }
  return { width, wrap, text, rect, polygon, rule, link, jump, addPage, onPage, finish, missing, count: () => pages.length };
}
