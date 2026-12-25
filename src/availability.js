// Logica pura su date, conteggi e soglie: niente React e niente Firebase,
// così si può testare da sola (vedi availability.test.js).

// Soglia oltre la quale scatta la notifica "gruppo al completo"
export const FULL_PARTY_SIZE = 5;

// Persone necessarie per la corona
const CROWN_SIZE = 4;

// Orario proposto quando si conferma una sessione, e usato per quelle salvate senza orario
export const DEFAULT_START_TIME = "21:00";
export const DEFAULT_END_TIME = "23:30";
// Niente "&" nel titolo: su mobile il link passa per una decodifica in più e "&"
// diventa un separatore di parametri, troncando il titolo a "Sessione D".
const SESSION_TITLE = "Sessione DnD";

// "Disponibilità Limitata" è un vecchio tipo rimasto su dati storici
export const normalizeType = (eventType) =>
    eventType === "Disponibilità Limitata" ? "Forse" : eventType;

// Converte una Date locale in "YYYY-MM-DD" senza passare da UTC
export const toDateStr = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const parseDateStr = (dateStr) => {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day);
};

// Giorni di calendario da oggi (l'arrotondamento assorbe il cambio dell'ora legale)
export const daysFromToday = (dateStr, today = new Date()) =>
    Math.round((parseDateStr(dateStr) - parseDateStr(toDateStr(today))) / 86400000);

// Formato usato nei messaggi Telegram: "mercoledì 30/12/2026"
export const formatItalianDate = (dateStr) =>
    new Intl.DateTimeFormat('it-IT', {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    }).format(parseDateStr(dateStr));

// Formato usato nell'interfaccia: "Mercoledì 30 dicembre" (con l'anno solo se non è quello corrente)
export const formatDayTitle = (dateStr, today = new Date()) => {
    const date = parseDateStr(dateStr);
    const text = new Intl.DateTimeFormat('it-IT', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(date.getFullYear() !== today.getFullYear() && { year: 'numeric' })
    }).format(date);
    return text.charAt(0).toUpperCase() + text.slice(1);
};

// Inizio e fine nel formato compatto dei calendari, "20261230T210000", in ora locale.
// Una fine non successiva all'inizio cade il giorno dopo (es. 21:00 - 00:30).
const sessionTimes = ({ date, startTime = DEFAULT_START_TIME, endTime = DEFAULT_END_TIME }) => {
    const endDate = parseDateStr(date);
    if (endTime <= startTime) endDate.setDate(endDate.getDate() + 1);
    const compact = (dateStr, time) => `${dateStr}T${time}00`.replace(/[-:]/g, '');
    return { start: compact(date, startTime), end: compact(toDateStr(endDate), endTime) };
};

export const formatSessionTime = ({ startTime = DEFAULT_START_TIME, endTime = DEFAULT_END_TIME }) =>
    `${startTime} - ${endTime}`;

export const buildGoogleCalendarUrl = (session) => {
    const { start, end } = sessionTimes(session);
    const details = session.note ? `&details=${encodeURIComponent(session.note)}` : "";
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(SESSION_TITLE)}&dates=${start}/${end}${details}`;
};

// File .ics per i calendari diversi da Google (iPhone, Outlook...)
export const buildIcs = (session, now = new Date()) => {
    const { start, end } = sessionTimes(session);
    const escape = (text) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Calendario Disponibilita//IT",
        "BEGIN:VEVENT",
        `UID:${session.date}@calendario-disponibilita`,
        `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        `SUMMARY:${SESSION_TITLE}`,
        ...(session.note ? [`DESCRIPTION:${escape(session.note)}`] : []),
        "END:VEVENT",
        "END:VCALENDAR",
        ""
    ].join("\r\n");
};

// ID del documento evento: uno per persona al giorno (imposto da firestore.rules)
export const eventDocId = (date, userId) => `${date}_${userId}`;

// Unisce più elenchi di eventi tenendo una sola risposta per persona al giorno.
// Tra un vecchio evento con ID casuale e quello nuovo vince il nuovo.
export const mergeEvents = (...lists) => {
    const merged = new Map();
    for (const event of lists.flat()) {
        const key = eventDocId(event.date, event.userId);
        if (!merged.has(key) || event.id === key) merged.set(key, event);
    }
    return [...merged.values()];
};

// Raggruppa gli eventi per data: { "2026-12-30": { Disponibile: ["Simo"], Forse: [], Assente: [] } }
export const groupByDay = (events) => {
    const days = {};
    for (const { date, nickname, eventType } of events) {
        days[date] = days[date] || { Disponibile: [], Forse: [], Assente: [] };
        const group = days[date][normalizeType(eventType)] || days[date].Assente;
        group.push(nickname);
    }
    return days;
};

// Indicatore del giorno. La corona dipende solo da chi c'è: un assente non la toglie
// a un gruppo che ha già raggiunto il numero.
export const dayIndicator = (day) => {
    if (!day) return null;
    if (day.Disponibile.length >= CROWN_SIZE) return "gold-crown";
    if (day.Disponibile.length + day.Forse.length >= CROWN_SIZE) return "silver-crown";
    return day.Assente.length > 0 ? "absence" : null;
};

const COMMITMENT = { Disponibile: 2, Forse: 1 };
const commitment = (eventType) => COMMITMENT[normalizeType(eventType)] || 0;

// Decide quale notifica Telegram inviare quando un giocatore cambia risposta.
// `before` e `after` sono i "Disponibile" di TUTTO il gruppo su quella data.
// `newType` è null quando la risposta viene rimossa.
export const notificationFor = ({ previousType, newType, before, after, isSession }) => {
    if (newType === "Disponibile") {
        // Solo quando si ATTRAVERSA la soglia, non a ogni salvataggio sopra di essa
        const crossed = commitment(previousType) < 2 && before < FULL_PARTY_SIZE && after >= FULL_PARTY_SIZE;
        return crossed ? "five_players" : null;
    }
    const steppedBack = commitment(newType) < commitment(previousType);
    const wasInFullParty = previousType === "Disponibile" && before >= FULL_PARTY_SIZE;
    return steppedBack && (isSession || wasInFullParty) ? "status_change" : null;
};

// Nickname di chi non ha ancora risposto per una data
export const missingPlayers = (players, events, date) => {
    const answered = new Set(events.filter(e => e.date === date).map(e => e.userId));
    return players
        .filter(player => !answered.has(player.id))
        .map(player => player.nickname)
        .sort((a, b) => a.localeCompare(b, 'it'));
};

// Prima sessione confermata da oggi in poi (le date "YYYY-MM-DD" si ordinano come testo)
export const nextSession = (sessionDays, today) =>
    sessionDays.filter(date => date >= today).sort()[0] || null;

// Le date future più promettenti: prima chi ha più disponibili, poi più forse, poi meno assenti,
// a parità la più vicina. Esclude i giorni già confermati e quelli senza alcun disponibile.
export const bestDates = (days, sessionDays, today, limit = 3) =>
    Object.keys(days)
        .filter(date => date >= today && !sessionDays.includes(date) && days[date].Disponibile.length > 0)
        .sort((a, b) =>
            days[b].Disponibile.length - days[a].Disponibile.length ||
            days[b].Forse.length - days[a].Forse.length ||
            days[a].Assente.length - days[b].Assente.length ||
            a.localeCompare(b))
        .slice(0, limit);
