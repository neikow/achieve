import { type ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "sm" | "md";

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-accent-500 text-accent-ink hover:bg-accent-400 disabled:bg-surface-overlay disabled:text-ink-faint",
  secondary:
    "border border-border bg-surface-raised text-ink hover:border-border-strong hover:bg-surface-overlay disabled:border-border disabled:text-ink-faint disabled:hover:bg-surface-raised",
  danger:
    "border border-danger-500/40 text-danger-400 hover:bg-danger-500/10 hover:border-danger-500/70 disabled:border-border disabled:text-ink-faint",
  ghost: "text-ink-muted hover:bg-surface-raised hover:text-ink disabled:text-ink-faint disabled:hover:bg-transparent",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "px-2.5 py-1 text-xs",
  md: "px-3.5 py-1.5 text-[0.8125rem]",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className = "", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    />
  );
});

export default Button;
