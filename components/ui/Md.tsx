import { Fragment } from "react";

/** Tiny markdown: **bold**, _italic_ / *italic*, `code`, "- " lists, blank-line paragraphs */
function inline(s: string, k: string) {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_|\*[^*]+\*)/g);
  return parts.map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k + i}>{p.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(p)) return <code key={k + i}>{p.slice(1, -1)}</code>;
    if (/^(_[^_]+_|\*[^*]+\*)$/.test(p)) return <em key={k + i} className="text-white/70">{p.slice(1, -1)}</em>;
    return <Fragment key={k + i}>{p}</Fragment>;
  });
}

export function Md({ text }: { text: string }) {
  const blocks: { type: "p" | "ul"; lines: string[] }[] = [];
  text.split("\n").forEach((line) => {
    const li = /^\s*[-•*]\s+/.test(line);
    const cur = blocks[blocks.length - 1];
    if (!line.trim()) { blocks.push({ type: "p", lines: [] }); return; }
    if (li) {
      if (cur?.type === "ul") cur.lines.push(line.replace(/^\s*[-•*]\s+/, ""));
      else blocks.push({ type: "ul", lines: [line.replace(/^\s*[-•*]\s+/, "")] });
    } else if (cur?.type === "p" && cur.lines.length) cur.lines.push(line);
    else blocks.push({ type: "p", lines: [line] });
  });
  return (
    <div className="prose-chat">
      {blocks.filter((b) => b.lines.length).map((b, i) =>
        b.type === "ul" ? (
          <ul key={i}>{b.lines.map((l, j) => <li key={j}>{inline(l, `${i}-${j}-`)}</li>)}</ul>
        ) : (
          <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l.replace(/^#+\s*/, ""), `${i}-${j}-`)}</Fragment>)}</p>
        )
      )}
    </div>
  );
}
