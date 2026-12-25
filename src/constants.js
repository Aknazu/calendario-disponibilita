// Lunghezza massima del nickname (allineata a firestore.rules)
export const NICKNAME_MAX_LENGTH = 30;

// Chiave di sessionStorage con cui la schermata di registrazione passa
// il nickname scelto al listener onAuthStateChanged di App.js
export const PENDING_NICKNAME_KEY = "pendingNickname";

// Colori delle risposte: sfondo + testo con contrasto minimo 4,5:1.
// I pallini della vista mobile usano le variabili --status-* di index.css.
export const STATUS_COLORS = {
    Disponibile: { bg: "#1e7e34", text: "#ffffff" },
    Forse: { bg: "#f9c335", text: "#3b2c00" },
    Assente: { bg: "#c5221f", text: "#ffffff" }
};
