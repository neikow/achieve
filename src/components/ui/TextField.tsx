import { type InputHTMLAttributes, forwardRef } from "react";

export type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  wrapperClassName?: string;
};

const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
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
      <input
        ref={ref}
        id={inputId}
        className={`h-[34px] w-full rounded-md border border-border bg-surface-raised px-3 text-ink placeholder-ink-faint transition-colors duration-150 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500/40 ${className}`}
        {...props}
      />
    </div>
  );
});

export default TextField;
