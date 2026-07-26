import { type TextareaHTMLAttributes, forwardRef } from "react";

export type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  wrapperClassName?: string;
};

const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, wrapperClassName = "", className = "", id, ...props },
  ref
) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, "-");
  return (
    <div className={wrapperClassName}>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={inputId}
        className={`w-full resize-none rounded-md border border-border bg-surface-raised px-3 py-1.5 leading-relaxed text-ink placeholder-ink-faint transition-colors duration-150 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500/40 ${className}`}
        {...props}
      />
    </div>
  );
});

export default TextArea;
