import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

interface DarkCodeProps {
  value: unknown;
  language?: "json" | "bash";
  label: string;
  maxHeightClass?: string;
}

export function DarkCode({
  value,
  language = "json",
  label,
  maxHeightClass = "max-h-[460px]",
}: DarkCodeProps) {
  const [copied, setCopied] = useState(false);
  const text =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {

    }
  };

  return (
    <div className="border border-[var(--line)] bg-[#0A0A0A]">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--line)] text-xs font-mono text-[var(--fg-muted)]">
        <span>{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-[var(--fg-secondary)] hover:text-[#F5F2EB] transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#8FD694]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className={`${maxHeightClass} overflow-auto`}>
        <SyntaxHighlighter
          language={language}
          style={oneDark}
          customStyle={{
            margin: 0,
            padding: "1rem",
            background: "transparent",
            fontSize: "0.75rem",
            lineHeight: "1.65",
            fontFamily: "var(--font-mono)",
          }}
          codeTagProps={{ style: { fontFamily: "var(--font-mono)" } }}
        >
          {text}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}
