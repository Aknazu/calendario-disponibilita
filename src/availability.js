// Logica pura su date, conteggi e soglie: niente React e niente Firebase,
// così si può testare da sola (vedi availability.test.js).

// Soglia oltre la quale scatta la notifica "gruppo al completo"
export const FULL_PARTY_SIZE = 5;

// Persone necessarie per la corona
const CROWN_SIZE = 4;

// Orario di default della sessione (usato sia per il link nel messaggio Telegram
// sia per il pulsante "Aggiungi a Google Calendar")
const SESSION_START_TIME = "210000";
const SESSION_END_TIME = "233000";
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

export const buildGoogleCalendarUrl = (dateStr) => {
    const compact = dateStr.replace(/-/g, '');
    const dates = `${compact}T${SESSION_START_TIME}/${compact}T${SESSION_END_TIME}`;
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(SESSION_TITLE)}&dates=${dates}`;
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
// `before` e `after` sono i "Disponibile" di TUTTO il gruppo su quella data, letti da
// Firestore: gli eventi in memoria coprono solo il mese visibile.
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
