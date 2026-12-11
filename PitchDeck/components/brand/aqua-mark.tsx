"use client";

import { useId } from "react";

const DROP_PATH =
  "M128 22C128 22 46 118 46 166a82 82 0 0 0 164 0C210 118 128 22 128 22Z";
const LEVEL_LINES = [
  "M30 154c22-18 44-18 66 0s44 18 66 0 44-18 66 0",
  "M30 198c22-18 44-18 66 0s44 18 66 0 44-18 66 0",
];

/**
 * AquaResilience brand mark — a water drop with its level lines: the water on
 * hand and the water in daily use that together decide readiness.
 */
export function AquaMark({ className }: { className?: string }) {
  const clipId = `aqua-drop-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <svg viewBox="0 0 256 256" className={className} role="img" aria-label="AquaResilience">
      <defs>
        <clipPath id={clipId}>
          <path d={DROP_PATH} />
        </clipPath>
      </defs>
      <path fill="currentColor" fillOpacity={0.4} d={DROP_PATH} />
      <g clipPath={`url(#${clipId})`} fill="none" stroke="currentColor" strokeWidth={16}>
        {LEVEL_LINES.map((line) => (
          <path key={line} d={line} />
        ))}
      </g>
    </svg>
  );
}