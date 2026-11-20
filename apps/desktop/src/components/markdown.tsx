import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/** Memory files and artifacts render as documents, not as raw markdown. Links are inert. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("selectable text-[15px] leading-[1.7]", className)}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          ...gfmBlocks,
          h1: ({ children }) => <div className="mb-4 font-serif text-[26px] leading-tight font-medium tracking-[-0.01em]">{children}</div>,
          h2: ({ children }) => <div className="mt-7 mb-2 text-[16px] font-semibold">{children}</div>,
          h3: ({ children }) => <div className="mt-5 mb-1.5 text-[15px] font-semibold">{children}</div>,
          p: ({ children }) => <p className="my-3">{children}</p>,
          ul: ({ children }) => <ul className="my-3 grid gap-2">{children}</ul>,
          ol: ({ children }) => <ol className="my-3 grid list-decimal gap-2 pl-5">{children}</ol>,
          li: ({ children, className }) => (
            <li className={className?.includes("task-list-item") ? "relative" : "relative pl-5 before:absolute before:top-[0.7em] before:left-1 before:size-1.5 before:rounded-full before:bg-muted-foreground/40"}>
              {children}
            </li>
          ),
          a: ({ children }) => <span className="font-medium text-primary">{children}</span>,
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          code: ({ className, children }) =>
            /language-/.test(className ?? "") || String(children).includes("\n") ? <code>{children}</code> : <span className="rounded bg-secondary px-1 py-0.5 font-sans text-[0.9em]">{children}</span>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/**
 * GitHub-style blocks (tables, task lists, strikethrough, code) for artifacts and replies.
 * Tables sit in a rounded card that scrolls sideways; rows are told apart by a soft tint, not lines.
 */
export const gfmBlocks: Components = {
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto rounded-inner bg-secondary/40 p-1 font-sans">
      <table className="w-full border-separate border-spacing-0 text-left text-[13.5px] leading-snug">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="text-[12px] font-semibold text-muted-foreground">{children}</thead>,
  tbody: ({ children }) => <tbody className="[&>tr:nth-child(odd)>td]:bg-background/70">{children}</tbody>,
  tr: ({ children }) => <tr>{children}</tr>,
  th: ({ children, style }) => <th style={style} className="px-3 py-2 font-semibold whitespace-nowrap">{children}</th>,
  td: ({ children, style }) => <td style={style} className="px-3 py-2 align-top first:rounded-l-[8px] last:rounded-r-[8px]">{children}</td>,
  del: ({ children }) => <del className="text-muted-foreground">{children}</del>,
  input: ({ checked }) => (
    <span className={`mr-1.5 inline-flex size-3.5 translate-y-[2px] items-center justify-center rounded-[4px] ${checked ? "bg-primary" : "shadow-[inset_0_0_0_1.5px_var(--border)]"}`}>
      {checked ? <svg viewBox="0 0 12 12" className="size-2.5"><path d="M2.5 6.3l2.4 2.4 4.6-5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
    </span>
  ),
  pre: ({ children }) => <pre className="my-3 overflow-x-auto rounded-inner bg-secondary/60 px-4 py-3 font-mono text-[12.5px] leading-relaxed">{children}</pre>,
  blockquote: ({ children }) => <blockquote className="my-3 rounded-inner bg-secondary/50 px-4 py-2 text-muted-foreground">{children}</blockquote>,
};
