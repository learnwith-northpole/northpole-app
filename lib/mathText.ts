// Cleans up the LaTeX that models write so remark-math + KaTeX can render it:
//  - \[…\] and \(…\) become $$…$$ and $…$
//  - display math ($$…$$) moves onto its own lines with no blank lines inside,
//    because a $$ opened mid-sentence or split by a blank line renders as raw text
//  - currency like $5, $1,200.50 or $3M is escaped so it isn't read as math
// Fenced code blocks are left untouched.

const CURRENCY = /(^|[\s(])\$(?=\d[\d,]*(?:\.\d+)?(?:[KMBkmb]|bn)?(?:[\s,.;:!?)%]|$))/gm;

function fix(s: string): string {
  // Models often emit narrow/no-break spaces and non-breaking hyphens; KaTeX has
  // no font metrics for them inside formulas (console: "No character metrics").
  s = s.replace(/[\u00A0\u2007\u2009\u202F]/g, " ").replace(/\u2011/g, "-");
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `$$${m}$$`);
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => `$${m.trim()}$`);
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m: string) => `\n\n$$\n${m.replace(/\n\s*\n/g, "\n").trim()}\n$$\n\n`);
  s = s.replace(CURRENCY, "$1\\$");
  return s.replace(/\n{3,}/g, "\n\n");
}

export function normalizeMath(md: string): string {
  if (!md.includes("$") && !md.includes("\\[") && !md.includes("\\(")) return md.replace(/\u2011/g, "-");
  // Odd indexes are fenced code blocks (including one still streaming in).
  return md
    .split(/(```[\s\S]*?(?:```|$))/g)
    .map((part, i) => (i % 2 ? part : fix(part)))
    .join("")
    .trim();
}
