import { describe, expect, it } from "vitest";
import { completeAccessAnswers } from "@/lib/installs/access-answers";
import { INSTALL_LENGTH_PLACEHOLDERS, estimateInstallDays } from "@/lib/installs/install-length";

const rates = { ...INSTALL_LENGTH_PLACEHOLDERS };

function upstairs(lift: "yes" | "no") {
  const answers = completeAccessAnswers({
    groundFloor: "no",
    floorLevel: 45,
    steps: 0,
    equipmentLift: lift,
    parking: "yes",
    distance: "10 m",
    paid: "no",
    accessPoint: "double_door",
    otherMode: "none",
  });
  if (!answers) throw new Error("fixture answers were incomplete");
  return answers;
}

describe("install length", () => {
  it("keeps the pricer day count when access adds nothing", () => {
    expect(estimateInstallDays({
      siteDays: 2,
      onSiteHours: 6,
      answers: null,
      longCarryThresholdM: 25,
      rates,
    })).toBe(2);
  });

  it("adds days for floors without a lift, and not when a lift is suitable", () => {
    const shared = { siteDays: 1, onSiteHours: 4, longCarryThresholdM: 25, rates };
    expect(estimateInstallDays({ ...shared, answers: upstairs("no") })).toBe(4);
    expect(estimateInstallDays({ ...shared, answers: upstairs("yes") })).toBe(1);
  });

  it("adds the long-carry placeholder once", () => {
    const answers = completeAccessAnswers({
      groundFloor: "yes",
      parking: "no",
      accessPoint: "double_door",
      otherMode: "none",
    });
    expect(estimateInstallDays({
      siteDays: 1,
      onSiteHours: 7.5,
      answers,
      longCarryThresholdM: 25,
      rates,
    })).toBe(2);
  });
});
