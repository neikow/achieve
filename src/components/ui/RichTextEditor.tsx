"use client";

import { useEffect } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List, ListOrdered } from "lucide-react";

type Props = {
  label?: string;
  content: string;
  onChange: (html: string) => void;
  wrapperClassName?: string;
};

function ToolbarButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      // Keep the editor's selection/focus intact — a normal click would blur it first.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`nodrag rounded px-1.5 py-1 transition-colors duration-100 ${
        active ? "bg-accent-500 text-accent-ink" : "text-ink-muted hover:bg-surface-overlay hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  return (
    <div className="flex items-center gap-0.5 border-b border-border px-1.5 py-1">
      <ToolbarButton
        label="Bold"
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={13} />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={13} />
      </ToolbarButton>
      <ToolbarButton
        label="Bullet list"
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={13} />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered size={13} />
      </ToolbarButton>
    </div>
  );
}

export default function RichTextEditor({ label, content, onChange, wrapperClassName = "" }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        link: false,
        underline: false,
      }),
    ],
    content,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "min-h-[110px] max-h-[260px] overflow-y-auto px-3 py-2 text-ink text-[0.8125rem] focus:outline-none",
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });

  useEffect(() => {
    if (!editor) return;
    if (content !== editor.getHTML()) editor.commands.setContent(content);
  }, [content, editor]);

  return (
    <div className={wrapperClassName}>
      {label && (
        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">{label}</label>
      )}
      <div className="rounded-md border border-border bg-surface-raised focus-within:border-accent-500 focus-within:ring-1 focus-within:ring-accent-500/40">
        {editor && <Toolbar editor={editor} />}
        <EditorContent editor={editor} className="nodrag" />
      </div>
    </div>
  );
}
