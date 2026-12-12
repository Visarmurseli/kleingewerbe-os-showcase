import { describe, expect, it } from "vitest";
import { actionDate, addMonthsToDate, deadlineState, nextDue } from "./deadlines";

describe("Fristen", () => {
  it("rechnet Monate mit Monatsende", () => {
    expect(addMonthsToDate("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonthsToDate("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsToDate("2026-12-31", -3)).toBe("2026-09-30");
    expect(addMonthsToDate("2026-11-15", 12)).toBe("2027-11-15");
  });

  it("nimmt bei Kündigungsfrist den letzten Tag zum Kündigen", () => {
    expect(actionDate({ dueOn: "2027-12-31", noticeMonths: 3 })).toBe("2027-09-30");
    expect(actionDate({ dueOn: "2027-04-30", noticeMonths: 0 })).toBe("2027-04-30");
  });

  it("schiebt wiederkehrende Fristen nach dem Erledigen weiter", () => {
    expect(nextDue({ dueOn: "2026-12-31", repeatMonths: 12 }, "2026-12-20")).toBe("2027-12-31");
    // lange liegengeblieben: so lange weiter, bis sie in der Zukunft liegt
    expect(nextDue({ dueOn: "2025-03-01", repeatMonths: 12 }, "2026-12-06")).toBe("2027-03-01");
    expect(nextDue({ dueOn: "2026-12-31", repeatMonths: 0 }, "2026-12-20")).toBeNull();
  });

  it("zeigt die Ampel", () => {
    const base = { noticeMonths: 0, repeatMonths: 0, remindDays: 30 };
    expect(deadlineState({ ...base, dueOn: "2026-12-01" }, "2026-12-06").state).toBe("overdue");
    expect(deadlineState({ ...base, dueOn: "2026-12-20" }, "2026-12-06")).toEqual({ state: "due", actionOn: "2026-12-20", days: 14 });
    expect(deadlineState({ ...base, dueOn: "2027-02-01" }, "2026-12-06").state).toBe("upcoming");
    expect(deadlineState({ ...base, dueOn: "2027-12-01" }, "2026-12-06").state).toBe("later");
    // Kfz-Versicherung zum 31.12., einen Monat Kündigungsfrist: am 06.12. ist der Kündigungstermin verpasst
    expect(deadlineState({ ...base, dueOn: "2026-12-31", noticeMonths: 1 }, "2026-12-06")).toEqual({ state: "overdue", actionOn: "2026-11-30", days: -6 });
  });
});
