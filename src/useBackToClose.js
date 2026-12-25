import { useEffect, useRef } from "react";

const depthNow = () => window.history.state?.overlayDepth || 0;

// Pagina ricaricata con un pannello aperto: il pannello non c'è più, i suoi passi vanno tolti
if (depthNow() > 0) window.history.go(-depthNow());

// Il tasto indietro del telefono chiude il pannello aperto invece di uscire dall'app.
// Ogni pannello aggiunge un passo alla cronologia; la profondità serve quando uno sta
// sopra l'altro: indietro chiude solo quello in cima.
export const useBackToClose = (open, onClose) => {
    const close = useRef(onClose);
    useEffect(() => {
        close.current = onClose;
    });

    useEffect(() => {
        if (!open) return;
        const depth = depthNow() + 1;
        window.history.pushState({ overlayDepth: depth }, "");
        const handlePopState = () => {
            if (depthNow() < depth) close.current();
        };
        window.addEventListener("popstate", handlePopState);
        return () => {
            window.removeEventListener("popstate", handlePopState);
            // Chiuso con un pulsante: il passo aggiunto va tolto
            if (depthNow() === depth) window.history.back();
        };
    }, [open]);
};
