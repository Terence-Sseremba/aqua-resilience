import { describe, expect, it } from "vitest";
import { buttonClassName } from "./button";

const classes = (value: string) => value.split(/\s+/);

describe("buttonClassName", () => {
  it("gives outline buttons a visible border without a competing transparent border", () => {
    const outline = classes(buttonClassName("outline"));
    expect(outline).toContain("border");
    expect(outline).toContain("border-border");
    expect(outline).not.toContain("border-transparent");
  });

  it("keeps filled variants borderless", () => {
    for (const variant of ["default", "secondary"] as const) {
      const filled = classes(buttonClassName(variant));
      expect(filled).toContain("border-transparent");
      expect(filled).not.toContain("border-border");
    }
  });
});
