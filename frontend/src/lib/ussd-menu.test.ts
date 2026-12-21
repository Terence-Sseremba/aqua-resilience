import { describe, expect, it } from "vitest";
import { chooseUssd, startUssd, ussdScreen } from "./ussd-menu";
import { crops, regions } from "./ussd-assessment";

const journey = (...inputs: string[]) => inputs.reduce(chooseUssd, startUssd());

describe("USSD demonstration", () => {
  it("opens the farmer menu and preserves the original maize and backup-water journeys", () => {
    expect(ussdScreen(startUssd()).options).toEqual(["Check crop planting", "Water preparedness"]);
    expect(ussdScreen(journey("1", "1", "1", "1"))).toMatchObject({ message: expect.stringContaining("GOOD PREPAREDNESS"), options: [] });
    expect(ussdScreen(journey("2", "3")).message).toContain("backup source");
  });

  it("handles every supported planting and water path within a compact message", () => {
    for (const [r, region] of regions.entries()) {
      for (const [c, crop] of crops.entries()) {
        for (const water of [1, 2, 3]) {
          const result = ussdScreen(journey("1", String(r + 1), String(c + 1), String(water)));
          expect(result.message).toContain(`${crop.name}, ${region.name}`);
          expect(result.message).toContain("Demo estimate only");
          expect(result.message.length).toBeLessThanOrEqual(160);
          expect(result.options).toEqual([]);
        }
      }
    }
    for (const water of ["1", "2", "3"]) expect(ussdScreen(journey("2", water)).options).toEqual([]);
    expect(ussdScreen(journey("1", "3", "6", "3")).message).toContain("HIGH WATER RISK");
    expect(ussdScreen(journey("1", "1", "1", "3")).message).toContain("CAUTION");
  });

  it("rejects blank, malformed, injected and out-of-range inputs at each menu while permitting retry", () => {
    for (const session of [startUssd(), journey("1"), journey("1", "1"), journey("1", "1", "1"), journey("2")]) {
      const screen = ussdScreen(session);
      for (const input of ["", " ", "0", "9", "01", "1*1", "1.0", "constructor", "__proto__", "Infinity"]) {
        const rejected = chooseUssd(session, input);
        expect(rejected.error).toContain("Choose a number");
        expect(rejected.choices).toEqual(session.choices);
        expect(ussdScreen(rejected)).toEqual(screen);
        expect(chooseUssd(rejected, " 1 ").error).toBeNull();
      }
    }
  });

  it("keeps completed sessions terminal until restarted", () => {
    const complete = journey("2", "1");
    expect(chooseUssd(complete, "1")).toEqual(complete);
    expect(startUssd()).toEqual({ choices: [], error: null });
  });
});
