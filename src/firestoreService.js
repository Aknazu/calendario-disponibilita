import { db } from "./firebaseConfig";
import {
    collection,
    getDocs,
    getDocsFromCache,
    deleteDoc,
    deleteField,
    doc,
    query,
    where,
    getDoc,
    serverTimestamp,
    setDoc,
    writeBatch,
    onSnapshot
} from "firebase/firestore";
import { eventDocId } from "./availability";

// Tipi di disponibilità ammessi (devono restare allineati a firestore.rules)
export const EVENT_TYPES = ["Disponibile", "Forse", "Assente"];

// Senza rete Firestore non dà errore: tiene la scrittura in coda e la promessa resta in attesa.
// true = confermata dal server, false = in coda sul dispositivo. Un rifiuto resta un errore.
export const isSynced = (write) => Promise.race([
    write.then(() => true),
    new Promise(resolve => setTimeout(resolve, navigator.onLine ? 4000 : 0, false))
]);

// 🔹 Ascolta in tempo reale gli eventi di un intervallo di date (estremo finale escluso).
// Sostituisce il polling: Firestore invia solo le modifiche, non l'intera collection.
export const subscribeToEvents = (startDate, endDate, onChange, onError) => {
    const q = query(
        collection(db, "events"),
        where("date", ">=", startDate),
        where("date", "<", endDate)
    );
    return onSnapshot(
        q,
        (snapshot) => onChange(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
        (error) => {
            console.error("Errore nell'ascolto degli eventi:", error);
            if (onError) onError(error);
        }
    );
};

// 🔹 Ascolta in tempo reale i giorni sessione: { date, startTime?, endTime?, note? }
export const subscribeToSessionDays = (onChange, onError) => {
    return onSnapshot(
        collection(db, "sessionDays"),
        (snapshot) => onChange(snapshot.docs.map(d => ({ ...d.data(), date: d.id }))),
        (error) => {
            console.error("Errore nell'ascolto dei giorni sessione:", error);
            if (onError) onError(error);
        }
    );
};

// 🔹 Ascolta in tempo reale i profili degli iscritti: { id, nickname }
export const subscribeToPlayers = (onChange, onError) => {
    return onSnapshot(
        collection(db, "users"),
        (snapshot) => onChange(snapshot.docs
            // I profili delle prime versioni avevano un ID casuale e il campo "userId": sono doppioni
            .filter(d => d.data().nickname && !d.data().userId)
            .map(d => ({ id: d.id, nickname: d.data().nickname }))),
        (error) => {
            console.error("Errore nell'ascolto dei giocatori:", error);
            if (onError) onError(error);
        }
    );
};

// 🔹 Ascolta gli uid approvati dal Master. Riceve null finché le regole pubblicate
// sono quelle vecchie, senza la collection "members": in quel caso nessun filtro.
export const subscribeToMembers = (onChange) =>
    onSnapshot(
        collection(db, "members"),
        (snapshot) => onChange(new Set(snapshot.docs.map(d => d.id))),
        (error) => {
            console.warn("Elenco membri non disponibile:", error.code);
            onChange(null);
        }
    );

// 🔹 Ascolta la propria approvazione: appena il Master approva, l'app si apre da sola.
export const subscribeToOwnMembership = (userId, onChange) =>
    onSnapshot(
        doc(db, "members", userId),
        { includeMetadataChanges: true },
        (snapshot) => {
            // Un "non esiste" letto dalla copia locale non è una risposta
            if (snapshot.exists() || !snapshot.metadata.fromCache) onChange(snapshot.exists());
        },
        // Regole vecchie, senza "members": si entra come prima. Il blocco vero lo fanno le regole.
        () => onChange(true)
    );

// 🔹 Approva o rimuove un giocatore (scrittura consentita solo ai Master dalle rules)
export const setMembers = async (userIds, isMember) => {
    const batch = writeBatch(db);
    for (const userId of userIds) {
        const ref = doc(db, "members", userId);
        if (isMember) batch.set(ref, { approvedAt: serverTimestamp() });
        else batch.delete(ref);
    }
    await batch.commit();
};

const ownEventsQuery = (userId, ...filters) =>
    query(collection(db, "events"), where("userId", "==", userId), ...filters);

// 🔹 Salva la disponibilità dell'utente su una o più date in un'unica scrittura atomica.
// Restituisce le risposte precedenti (Map data -> eventType) e la promessa `committed`,
// che si risolve quando il server conferma: senza rete può volerci molto, vedi isSynced.
export const saveAvailability = async (userId, dates, eventType) => {
    if (!dates || dates.length === 0) {
        throw new Error("Nessuna data selezionata.");
    }
    if (!EVENT_TYPES.includes(eventType)) {
        throw new Error("Seleziona un tipo di disponibilità.");
    }

    // Dalla copia locale: le date selezionabili sono state mostrate, quindi ci sono già
    const snapshot = await getDocsFromCache(ownEventsQuery(userId));
    const batch = writeBatch(db);
    const previousTypes = new Map();

    snapshot.forEach(d => {
        const { date, eventType: previousType } = d.data();
        const isCurrent = d.id === eventDocId(date, userId);
        if (isCurrent || !previousTypes.has(date)) previousTypes.set(date, previousType);
        // I vecchi eventi (ID casuale, nickname incluso) restano leggibili e si convertono
        // uno alla volta, quando il proprietario cambia risposta
        if (!isCurrent && dates.includes(date)) batch.delete(d.ref);
    });
    for (const date of dates) {
        batch.set(doc(db, "events", eventDocId(date, userId)), { userId, date, eventType });
    }

    return { previousTypes, committed: batch.commit() };
};

// 🔹 Rimuove la risposta dell'utente per una data (la proprietà è verificata da firestore.rules)
export const removeAvailability = async (userId, date) => {
    const snapshot = await getDocsFromCache(ownEventsQuery(userId, where("date", "==", date)));
    const batch = writeBatch(db);
    snapshot.forEach(d => batch.delete(d.ref));
    return { committed: batch.commit() };
};

const availableOnDateQuery = (date) => query(
    collection(db, "events"),
    where("date", "==", date),
    where("eventType", "==", "Disponibile")
);

// Set: tra i vecchi eventi può esserci un doppione
const uniqueUserIds = (snapshot) => [...new Set(snapshot.docs.map(d => d.data().userId))];

// 🔹 Uid di chi risulta "Disponibile" in una data, chiesti al server
export const availableOnDate = async (date) => uniqueUserIds(await getDocs(availableOnDateQuery(date)));

// 🔹 Come sopra ma dalla copia locale: immediato, e completo per le date da oggi in poi
// (Calendar le ascolta tutte)
export const cachedAvailableOnDate = async (date) =>
    uniqueUserIds(await getDocsFromCache(availableOnDateQuery(date)));

// 🔹 Salva il nickname nel profilo. deleteField toglie l'email che le vecchie versioni
// scrivevano qui, dove era leggibile da tutti gli iscritti.
export const saveUserProfile = async (userId, nickname) => {
    await setDoc(doc(db, "users", userId), { nickname, email: deleteField() }, { merge: true });
};

// 🔹 Recupera il profilo dell'utente, null se non esiste. Un errore di rete resta un errore:
// scambiarlo per "nessun profilo" farebbe richiedere il nickname a chi ce l'ha già.
export const getUserProfile = async (userId) => {
    const userDoc = await getDoc(doc(db, "users", userId));
    return userDoc.exists() ? userDoc.data() : null;
};

// 🔹 Verifica se il nickname è già in uso da un altro utente
export const isNicknameTaken = async (nickname, excludeUserId) => {
    try {
        const snapshot = await getDocs(query(collection(db, "users"), where("nickname", "==", nickname)));
        return snapshot.docs.some(d => d.id !== excludeUserId);
    } catch (error) {
        // Chi aspetta l'approvazione non può leggere i profili: il doppione lo vede il Master
        if (error.code === "permission-denied") return false;
        throw error;
    }
};

// 🔹 Conferma o aggiorna un giorno sessione, oppure lo rimuove con `details` null
// (scrittura consentita solo ai Master dalle rules)
export const setSessionDay = async (date, details) => {
    const ref = doc(db, "sessionDays", date);
    await (details ? setDoc(ref, { ...details, date }) : deleteDoc(ref));
};

// 🔹 Verifica se l'utente è un Master.
// L'elenco vive nella collection "masters" e si modifica solo dalla console Firebase:
// le rules impediscono qualsiasi scrittura dal browser.
export const isUserMaster = async (userId) => {
    try {
        const masterDoc = await getDoc(doc(db, "masters", userId));
        return masterDoc.exists();
    } catch (error) {
        console.error("Errore nella verifica dei permessi Master:", error);
        return false;
    }
};
