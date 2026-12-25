import { auth } from "./firebaseConfig";

// Con REACT_APP_NOTIFY_URL le notifiche passano dal Worker (cartella worker/), che controlla
// chi le manda e tiene nascosto l'indirizzo di Make. Senza, si usa Make direttamente come prima:
// quell'indirizzo però è pubblico e chiunque può scrivere al gruppo.
const { REACT_APP_NOTIFY_URL: NOTIFY_URL, REACT_APP_MAKE_WEBHOOK_URL: MAKE_URL } = import.meta.env;

export const APP_URL = window.location.origin + import.meta.env.BASE_URL;

// Invia una notifica al gruppo. Restituisce true se è stata presa in carico.
// `type` decide il ramo dello scenario Make (vedi README).
export const sendTelegram = async (type, data) => {
    const url = NOTIFY_URL || MAKE_URL;
    if (!url) {
        console.warn("Notifiche non configurate. Salto l'invio:", type);
        return false;
    }

    try {
        const headers = { "Content-Type": "application/json" };
        if (NOTIFY_URL) headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
        const response = await fetch(url, {
            method: "POST",
            headers,
            body: JSON.stringify({ type, ...data, origin: window.location.origin, app_url: APP_URL }),
            keepalive: true // l'invio finisce anche se l'app viene chiusa subito dopo il tap
        });
        if (!response.ok) console.error("Notifica rifiutata:", response.status, await response.text());
        return response.ok;
    } catch (error) {
        console.error("Errore di rete nell'invio della notifica:", error);
        return false;
    }
};
