import { db } from "./firebaseConfig";
import {
    collection,
    getDocs,
    deleteDoc,
    deleteField,
    doc,
    query,
    where,
    getDoc,
    setDoc,
    writeBatch,
    onSnapshot
} from "firebase/firestore";
import { eventDocId } from "./availability";

// Tipi di disponibilità ammessi (devono restare allineati a firestore.rules)
export const EVENT_TYPES = ["Disponibile", "Forse", "Assente"];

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

// 🔹 Ascolta in tempo reale i giorni sessione
export const subscribeToSessionDays = (onChange, onError) => {
    return onSnapshot(
        collection(db, "sessionDays"),
        (snapshot) => onChange(snapshot.docs.map(d => d.id)),
        (error) => {
            console.error("Errore nell'ascolto dei giorni sessione:", error);
            if (onError) onError(error);
        }
    );
};

// 🔹 Ascolta in tempo reale i profili dei giocatori: { id, nickname }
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

const ownEventsQuery = (userId, ...filters) =>
    query(collection(db, "events"), where("userId", "==", userId), ...filters);

// 🔹 Salva la disponibilità dell'utente su una o più date in un'unica scrittura atomica.
// Restituisce le risposte precedenti dell'utente: Map data -> eventType.
export const saveAvailability = async (userId, dates, eventType) => {
    if (!dates || dates.length === 0) {
        throw new Error("Nessuna data selezionata.");
    }
    if (!EVENT_TYPES.includes(eventType)) {
        throw new Error("Seleziona un tipo di disponibilità.");
    }

    // Una sola query: gli eventi dell'utente corrente (pochi documenti)
    const snapshot = await getDocs(ownEventsQuery(userId));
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
    await batch.commit();

    return previousTypes;
};

// 🔹 Rimuove la risposta dell'utente per una data (la proprietà è verificata da firestore.rules)
export const removeAvailability = async (userId, date) => {
    const snapshot = await getDocs(ownEventsQuery(userId, where("date", "==", date)));
    const batch = writeBatch(db);
    snapshot.forEach(d => batch.delete(d.ref));
    await batch.commit();
};

// 🔹 Conta quante persone risultano "Disponibile" in una data
export const countAvailableOnDate = async (date) => {
    const q = query(
        collection(db, "events"),
        where("date", "==", date),
        where("eventType", "==", "Disponibile")
    );
    // Set: tra i vecchi eventi può esserci un doppione
    const userIds = [...new Set((await getDocs(q)).docs.map(d => d.data().userId))];
    return { count: userIds.length, userIds };
};

// 🔹 Salva il nickname nel profilo. deleteField toglie l'email che le vecchie versioni
// scrivevano qui, dove era leggibile da tutti gli iscritti.
export const saveUserProfile = async (userId, nickname) => {
    await setDoc(doc(db, "users", userId), { nickname, email: deleteField() }, { merge: true });
};

// 🔹 Recupera il nickname dell'utente
export const getUserNickname = async (userId) => {
    try {
        const userDoc = await getDoc(doc(db, "users", userId));
        return userDoc.exists() ? userDoc.data().nickname : null;
    } catch (error) {
        console.error("Errore nel recupero del nickname:", error);
        return null;
    }
};

// 🔹 Verifica se il nickname è già in uso da un altro utente
export const isNicknameTaken = async (nickname, excludeUserId = null) => {
    try {
        const usersRef = collection(db, "users");
        const q = query(usersRef, where("nickname", "==", nickname));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) return false;

        if (excludeUserId) {
            return querySnapshot.docs.some(d => d.id !== excludeUserId);
        }

        return true;
    } catch (error) {
        console.error("Errore nella verifica del nickname:", error);
        throw error;
    }
};

// 🔹 Conferma o rimuove un giorno sessione (scrittura consentita solo ai Master dalle rules)
export const setSessionDay = async (date, isSession) => {
    const ref = doc(db, "sessionDays", date);
    await (isSession ? setDoc(ref, { date }) : deleteDoc(ref));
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
