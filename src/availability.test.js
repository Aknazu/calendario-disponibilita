import { buildGoogleCalendarUrl, dayIndicator, formatDayTitle, groupByDay, notificationFor } from "./availability";

const day = (disponibile, forse, assente) => ({
    Disponibile: Array(disponibile).fill("x"),
    Forse: Array(forse).fill("x"),
    Assente: Array(assente).fill("x")
});

describe("dayIndicator", () => {
    test.each([
        ["nessuna risposta", undefined, null],
        ["3 disponibili", day(3, 0, 0), null],
        ["4 disponibili", day(4, 0, 0), "gold-crown"],
        ["5 disponibili e 1 assente", day(5, 0, 1), "gold-crown"],
        ["2 disponibili e 2 forse", day(2, 2, 0), "silver-crown"],
        ["1 disponibile e 1 assente", day(1, 0, 1), "absence"]
    ])("%s", (_, input, expected) => expect(dayIndicator(input)).toBe(expected));
});

describe("notificationFor", () => {
    const base = { previousType: undefined, newType: "Disponibile", before: 4, after: 5, isSession: false };

    test.each([
        ["il quinto disponibile avvisa", {}, "five_players"],
        ["il sesto disponibile non avvisa", { before: 5, after: 6 }, null],
        ["chi era già disponibile non avvisa", { previousType: "Disponibile", before: 5, after: 5 }, null],
        ["ritiro da gruppo al completo", { previousType: "Disponibile", newType: "Forse", before: 5 }, "status_change"],
        ["ritiro sotto soglia, giorno normale", { previousType: "Disponibile", newType: "Assente", before: 4 }, null],
        ["ritiro sotto soglia, giorno sessione", { previousType: "Disponibile", newType: "Assente", before: 4, isSession: true }, "status_change"],
        ["risposta rimossa, giorno sessione", { previousType: "Forse", newType: null, before: 4, isSession: true }, "status_change"],
        ["prima risposta Assente, giorno sessione", { newType: "Assente", isSession: true }, null],
        ["da Assente a Forse, giorno sessione", { previousType: "Assente", newType: "Forse", isSession: true }, null]
    ])("%s", (_, change, expected) => expect(notificationFor({ ...base, ...change })).toBe(expected));
});

test("groupByDay accetta anche il vecchio tipo 'Disponibilità Limitata'", () => {
    const days = groupByDay([
        { date: "2026-12-30", nickname: "Simo", eventType: "Disponibile" },
        { date: "2026-12-30", nickname: "Marco", eventType: "Disponibilità Limitata" }
    ]);
    expect(days["2026-12-30"]).toEqual({ Disponibile: ["Simo"], Forse: ["Marco"], Assente: [] });
});

test("date leggibili e link Google Calendar", () => {
    const today = new Date(2026, 11, 25);
    expect(formatDayTitle("2026-12-30", today)).toBe("Mercoledì 30 dicembre");
    expect(formatDayTitle("2027-01-01", today)).toBe("Venerdì 1 gennaio 2027");
    expect(buildGoogleCalendarUrl("2026-12-30")).toContain("dates=20261230T210000/20261230T233000");
});
