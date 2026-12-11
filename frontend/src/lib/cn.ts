/** Joins class names, skipping falsy values (replaces the `cn` package used under Next.js). */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
