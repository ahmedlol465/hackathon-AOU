import { Fragment, type ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong>
      : part.startsWith("`") && part.endsWith("`") ? <code key={i}>{part.slice(1, -1)}</code> : <Fragment key={i}>{part}</Fragment>);
}

/** Small, safe renderer for model prose. Never interprets HTML or executes code. */
export function AiText({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!.trim();
    if (!line) { i++; continue; }
    if (line.startsWith("```")) {
      const code: string[] = []; i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) code.push(lines[i++]!);
      i++; blocks.push(<pre key={i} dir="ltr"><code>{code.join("\n")}</code></pre>); continue;
    }
    if (/^#{1,6}\s/.test(line)) { blocks.push(<h4 key={i}>{inline(line.replace(/^#{1,6}\s+/, ""))}</h4>); i++; continue; }
    const unordered = /^[-*•]\s+/.test(line), ordered = /^\d+[.)]\s+/.test(line);
    if (unordered || ordered) {
      const items: ReactNode[] = []; const pattern = unordered ? /^[-*•]\s+/ : /^\d+[.)]\s+/;
      while (i < lines.length && pattern.test(lines[i]!.trim())) { items.push(<li key={i}>{inline(lines[i]!.trim().replace(pattern, ""))}</li>); i++; }
      blocks.push(unordered ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>); continue;
    }
    blocks.push(<p key={i}>{inline(line)}</p>); i++;
  }
  return <div className={`ai-text ${className}`} dir="auto">{blocks}</div>;
}
