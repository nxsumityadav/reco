import { Markdown } from "@tiptap/markdown";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Edit a markdown file as a formatted document, in place. ⌘B bold, ⌘I italic, "# " heading,
 * "- " list, and the rest of the usual shortcuts. Saves back to markdown.
 */
export function DocEditor({
  value,
  onChange,
  className,
  autoFocus,
  placeholder = "Write something Reco should remember…",
  editable = true,
}: {
  value: string;
  onChange: (markdown: string) => void;
  className?: string;
  autoFocus?: boolean;
  placeholder?: string;
  editable?: boolean;
}) {
  const changed = useRef(onChange);
  changed.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false }, codeBlock: false }),
      Markdown,
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    contentType: "markdown",
    editable,
    autofocus: autoFocus ? "end" : false,
    editorProps: { attributes: { class: "reco-doc outline-none", spellcheck: "true" } },
    onUpdate: ({ editor }) => changed.current(editor.getMarkdown()),
  });

  // A different file was selected: replace the content without firing onChange.
  useEffect(() => {
    if (editor && editor.getMarkdown() !== value) editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [value, editor]);

  return <EditorContent editor={editor} className={cn("selectable", className)} />;
}
