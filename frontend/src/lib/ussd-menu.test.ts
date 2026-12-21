import { describe, expect, it } from "vitest";
import { chooseUssd, startUssd, ussdScreen } from "./ussd-menu";
import { crops, regions } from "./ussd-assessment";

const dial = "*000#";
const journey = (...inputs: string[]) => [dial, ...inputs].reduce(chooseUssd, startUssd());
const result = (...inputs: string[]) => ussdScreen(journey(...inputs)).message;

describe("USSD farmer journey", () => {
  it("requires the demonstration code and offers three main menu choices", () => {
    expect(ussdScreen(startUssd()).message).toContain(dial);
    for (const invalid of ["", "1", "*123#", "*000#extra", "*000#".repeat(40)]) {
      expect(chooseUssd(startUssd(), invalid).error).toBeTruthy();
    }
    expect(ussdScreen(journey()).options).toEqual(["Assess planting conditions", "Prepare for water shortages", "About this service"]);
    expect(result("3")).toContain("simulated");
  });

  it("retains all 72 original crop, region and water combinations across known rainfall observations", () => {
    for (const [r, region] of regions.entries()) {
      for (const [c, crop] of crops.entries()) {
        for (const water of [1, 2, 3]) {
          for (const rain of [1, 2, 3]) {
            const screen = ussdScreen(journey("1", String(r + 1), String(c + 1), String(rain), String(water)));
            expect(screen.message).toContain(crop.name);
            expect(screen.message).toContain(region.name);
            expect(screen.message).toContain("Simulation limitation");
            expect(screen.message).toContain("Reason");
            expect(screen.message).toContain("Next action");
            expect(screen.options).toEqual([]);
          }
        }
      }
    }
    expect(result("1", "1", "1", "1", "1")).toContain("GOOD PREPAREDNESS");
    expect(result("1", "3", "6", "3", "3")).toContain("HIGH WATER RISK");
    expect(result("1", "1", "1", "2", "3")).toContain("CAUTION");
    expect(result("2", "3")).toContain("backup source");
  });

  it("preserves custom crop and rainfall and water descriptions without inventing an assessment", () => {
    const message = result("1", "2", "7", "  Matooke  ", "5", "Two short showers", "5", "Shared tank is often empty");
    for (const value of ["Matooke", "Two short showers", "Shared tank is often empty", "Insufficient information", "Simulation limitation"]) expect(message).toContain(value);
    expect(message).not.toContain("GOOD PREPAREDNESS");
    expect(result("1", "1", "1", "4", "1")).toContain("Insufficient information");
    expect(result("1", "1", "1", "1", "4")).toContain("Insufficient information");
    expect(result("1", "1", "7", "Maize", "1", "1")).toContain("Insufficient information");
    expect(result("2", "4")).toContain("Insufficient information");
    expect(result("2", "5", "A neighbour shares a well")).toContain("A neighbour shares a well");
  });

  it("rejects malformed numbered and excessive text input, keeping the active screen and context", () => {
    for (const session of [journey(), journey("1"), journey("1", "1"), journey("1", "1", "1"), journey("1", "1", "1", "1"), journey("2")]) {
      for (const input of ["", " ", "0", "9", "01", "1*1", "1.0", "constructor", "__proto__", "Infinity", "1".repeat(200)]) {
        const rejected = chooseUssd(session, input);
        expect(rejected.error).toBeTruthy();
        expect(ussdScreen(rejected)).toEqual(ussdScreen(session));
        expect(chooseUssd(rejected, " 1 ").error).toBeNull();
      }
    }
    for (const session of [journey("1", "1", "7"), journey("1", "1", "1", "5"), journey("2", "5")]) {
      for (const input of ["", "  ", "x".repeat(121), "bad\u0000text", "bad\u202etext"]) {
        expect(chooseUssd(session, input).error).toBeTruthy();
        expect(ussdScreen(chooseUssd(session, input))).toEqual(ussdScreen(session));
      }
      expect(chooseUssd(session, "A valid description").error).toBeNull();
    }
    expect(result("2", "5", "<img src=x onerror=alert(1)>")).toContain("<img src=x onerror=alert(1)>");
  });

  it("keeps completed sessions terminal until explicitly restarted", () => {
    const complete = journey("2", "5", "Private example context");
    expect(chooseUssd(complete, "1")).toEqual(complete);
    expect(ussdScreen(startUssd()).message).not.toContain("Private example context");
    expect(ussdScreen(startUssd()).message).toContain(dial);
  });
});
