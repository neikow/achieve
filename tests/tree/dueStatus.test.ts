import { describe, it, expect } from "vitest";
import { computeDueUrgency, formatDueLabel } from "@/app/tree/dueStatus";

const NOW = new Date("2026-01-15T12:00:00.000Z");

describe("computeDueUrgency", () => {
  it("is none with no due date", () => {
    expect(computeDueUrgency(null, null, NOW)).toBe("none");
  });

  it("is none for a completed node regardless of date", () => {
    expect(computeDueUrgency("2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z", NOW)).toBe("none");
  });

  it("is overdue for a past date", () => {
    expect(computeDueUrgency("2026-01-14T00:00:00.000Z", null, NOW)).toBe("overdue");
  });

  it("is not overdue for today", () => {
    expect(computeDueUrgency("2026-01-15T00:00:00.000Z", null, NOW)).toBe("soon");
  });

  it("is soon within the 3-day window", () => {
    expect(computeDueUrgency("2026-01-18T00:00:00.000Z", null, NOW)).toBe("soon");
  });

  it("is later beyond the soon window", () => {
    expect(computeDueUrgency("2026-01-19T00:00:00.000Z", null, NOW)).toBe("later");
  });
});

describe("formatDueLabel", () => {
  it("labels today and tomorrow specially", () => {
    expect(formatDueLabel("2026-01-15T00:00:00.000Z", NOW)).toBe("Due today");
    expect(formatDueLabel("2026-01-16T00:00:00.000Z", NOW)).toBe("Due tomorrow");
  });

  it("labels overdue with day count", () => {
    expect(formatDueLabel("2026-01-14T00:00:00.000Z", NOW)).toBe("Overdue 1d");
    expect(formatDueLabel("2026-01-10T00:00:00.000Z", NOW)).toBe("Overdue 5d");
  });

  it("labels a near-future date with day count", () => {
    expect(formatDueLabel("2026-01-18T00:00:00.000Z", NOW)).toBe("Due in 3d");
  });
});
