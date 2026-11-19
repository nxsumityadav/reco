import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

/** Memory files and artifacts render as documents, not as raw markdown. Links are inert. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("selectable text-[15px] leading-[1.7]", className)}>
      <ReactMarkdown
        skipHtml
        components={{
          h1: ({ children }) => <div className="mb-4 font-serif text-[26px] leading-tight font-medium tracking-[-0.01em]">{children}</div>,
          h2: ({ children }) => <div className="mt-7 mb-2 text-[16px] font-semibold">{children}</div>,
          h3: ({ children }) => <div className="mt-5 mb-1.5 text-[15px] font-semibold">{children}</div>,
          p: ({ children }) => <p className="my-3">{children}</p>,
          ul: ({ children }) => <ul className="my-3 grid gap-2">{children}</ul>,
          ol: ({ children }) => <ol className="my-3 grid list-decimal gap-2 pl-5">{children}</ol>,
          li: ({ children }) => (
            <li className="relative pl-5 before:absolute before:top-[0.7em] before:left-1 before:size-1.5 before:rounded-full before:bg-muted-foreground/40">
              {children}
            </li>
          ),
          a: ({ children }) => <span className="font-medium text-primary">{children}</span>,
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          code: ({ children }) => <span className="rounded bg-secondary px-1 py-0.5 text-[0.92em]">{children}</span>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
