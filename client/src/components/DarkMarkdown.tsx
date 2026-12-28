import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface DarkMarkdownProps {
  content: string;
}

export function DarkMarkdown({ content }: DarkMarkdownProps) {
  return (
    <div className="text-sm leading-relaxed text-[var(--fg-secondary)] space-y-2.5 [&_p]:leading-relaxed [&_strong]:text-[#F5F2EB] [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_h1]:text-base [&_h1]:font-semibold [&_h1]:text-[#F5F2EB] [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-[#F5F2EB] [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-[#F5F2EB] [&_code]:font-mono [&_code]:text-xs [&_code]:text-[#F5F2EB] [&_code]:bg-white/8 [&_code]:px-1.5 [&_code]:py-0.5 [&_pre]:overflow-x-auto [&_pre]:border [&_pre]:border-[var(--line)] [&_pre]:bg-[#090909] [&_pre]:p-3.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_a]:text-[#F5F2EB] [&_a]:underline [&_table]:w-full [&_table]:text-xs [&_table]:border-collapse [&_th]:text-left [&_th]:font-semibold [&_th]:text-[#F5F2EB] [&_th]:border-b [&_th]:border-[var(--line-strong)] [&_th]:py-1.5 [&_th]:pr-3 [&_td]:border-b [&_td]:border-[var(--line)] [&_td]:py-1.5 [&_td]:pr-3">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
