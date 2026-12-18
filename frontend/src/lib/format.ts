const litresFormat = new Intl.NumberFormat("en", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

const daysFormat = new Intl.NumberFormat("en", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
  useGrouping: true,
});

function finite(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Object.is(value, -0) ? 0 : value;
}

export function formatLitres(value: number | null | undefined): string {
  const number = finite(value);
  if (number === null) return "--";
  const rounded = Math.round(number);
  if (rounded === 0) return "0 L";
  return `${litresFormat.format(rounded)} L`;
}

export function litresLabel(value: number | null | undefined): string {
  const number = finite(value);
  if (number === null) return "Not available";
  const rounded = Math.round(number);
  const amount = litresFormat.format(rounded === 0 ? 0 : rounded);
  return `${amount} litres`;
}

export function formatDays(value: number | null | undefined): string {
  const number = finite(value);
  if (number === null) return "--";
  // Whole numbers need no rounding; scaling very large ones by 10 would lose precision or overflow to Infinity.
  const rounded = Number.isInteger(number) ? number : Math.round(number * 10) / 10;
  if (rounded === 0) return number > 0 ? "<0.1 days" : "0 days";
  const amount = daysFormat.format(rounded);
  return `${amount} ${rounded === 1 ? "day" : "days"}`;
}

export function daysLabel(value: number | null | undefined): string {
  const formatted = formatDays(value);
  if (formatted === "--") return "Not available";
  return formatted.startsWith("<") ? "less than 0.1 days" : formatted;
}
