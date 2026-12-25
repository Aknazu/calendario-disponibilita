import { describe, expect, test } from "vitest";
import { bestDates, buildGoogleCalendarUrl, buildIcs, dayIndicator, daysFromToday, formatDayTitle, groupByDay, mergeEvents, missingPlayers, nextSession, notificationFor } from "./availability";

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

test("daysFromToday conta i giorni di calendario anche a cavallo dell'ora legale", () => {
    expect(daysFromToday("2026-12-26", new Date(2026, 11, 25, 23, 59))).toBe(1);
    expect(daysFromToday("2027-03-29", new Date(2027, 2, 27, 12))).toBe(2);
});

test("date leggibili e link Google Calendar", () => {
    const today = new Date(2026, 11, 25);
    expect(formatDayTitle("2026-12-30", today)).toBe("Mercoledì 30 dicembre");
    expect(formatDayTitle("2027-01-01", today)).toBe("Venerdì 1 gennaio 2027");
    expect(buildGoogleCalendarUrl({ date: "2026-12-30" })).toContain("dates=20261230T210000/20261230T233000");
});

test("mergeEvents tiene una risposta a testa e preferisce il nuovo ID", () => {
    const legacy = { id: "abc", date: "2026-12-30", userId: "u1", eventType: "Forse" };
    const current = { id: "2026-12-30_u1", date: "2026-12-30", userId: "u1", eventType: "Assente" };
    const other = { id: "2026-12-30_u2", date: "2026-12-30", userId: "u2", eventType: "Forse" };
    expect(mergeEvents([current, other], [legacy, other])).toEqual([current, other]);
    expect(mergeEvents([legacy], [current])).toEqual([current]);
});

test("missingPlayers elenca chi non ha risposto quel giorno", () => {
    const players = [{ id: "u1", nickname: "Simo" }, { id: "u2", nickname: "Marco" }, { id: "u3", nickname: "Giulia" }];
    const events = [{ date: "2026-12-30", userId: "u1" }, { date: "2026-12-31", userId: "u2" }];
    expect(missingPlayers(players, events, "2026-12-30")).toEqual(["Giulia", "Marco"]);
});

test("nextSession ignora le sessioni passate e conta quella di oggi", () => {
    expect(nextSession(["2027-01-10", "2026-12-01", "2026-12-25"], "2026-12-25")).toBe("2026-12-25");
    expect(nextSession(["2026-12-01"], "2026-12-25")).toBeNull();
});

test("bestDates ordina per disponibili, forse, assenti e vicinanza", () => {
    const days = {
        "2026-12-20": day(6, 0, 0), // passata
        "2026-12-26": day(3, 0, 0),
        "2026-12-27": day(3, 1, 1),
        "2026-12-28": day(3, 1, 0),
        "2026-12-29": day(5, 0, 1),
        "2026-12-30": day(6, 0, 0), // già sessione
        "2026-12-31": day(0, 4, 0)  // nessun disponibile
    };
    expect(bestDates(days, ["2026-12-30"], "2026-12-25")).toEqual(["2026-12-29", "2026-12-28", "2026-12-27"]);
    expect(bestDates({}, [], "2026-12-25")).toEqual([]);
});

test("una sessione che finisce dopo mezzanotte termina il giorno dopo", () => {
    const session = { date: "2026-12-31", startTime: "20:30", endTime: "00:30", note: "Da Marco & Giulia" };
    const url = buildGoogleCalendarUrl(session);
    expect(url).toContain("dates=20261231T203000/20270101T003000");
    expect(url).toContain("details=Da%20Marco%20%26%20Giulia");
});

test("buildIcs scrive orari, note con caratteri speciali e righe CRLF", () => {
    const ics = buildIcs(
        { date: "2026-12-30", startTime: "21:00", endTime: "23:30", note: "Portare dadi, schede;\nda Marco" },
        new Date(Date.UTC(2026, 11, 25, 10, 5, 3))
    );
    const lines = ics.split("\r\n");
    expect(lines).toContain("DTSTAMP:20261225T100503Z");
    expect(lines).toContain("DTSTART:20261230T210000");
    expect(lines).toContain("DTEND:20261230T233000");
    expect(lines).toContain("DESCRIPTION:Portare dadi\\, schede\\;\\nda Marco");
    expect(buildIcs({ date: "2026-12-30" })).not.toContain("DESCRIPTION");
});
