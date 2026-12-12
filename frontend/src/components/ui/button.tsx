import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

// Native button with the contributor's shadcn variant styles, without @base-ui or cva.
// `cn` does not merge conflicting classes, so each variant sets its own border colour.
const base =
  "inline-flex shrink-0 items-center justify-center rounded-lg border bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const variants = {
  default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
  outline:
    "border-border bg-background hover:bg-muted hover:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
  secondary:
    "border-transparent bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
} as const;

const sizes = {
  default: "h-8 gap-1.5 px-2.5",
  touch: "h-11 gap-2 px-4",
} as const;

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function buttonClassName(
  variant: keyof typeof variants = "default",
  size: keyof typeof sizes = "default",
  className?: string,
): string {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({ className, variant = "default", size = "default", ...props }: ButtonProps) {
  return <button className={buttonClassName(variant, size, className)} {...props} />;
}
