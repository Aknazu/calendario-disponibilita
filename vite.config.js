import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    // Il sito vive in una sottocartella di GitHub Pages
    base: "/calendario-disponibilita/",
    plugins: [react()],
    // Stessi nomi di variabili di prima: il file .env esistente continua a funzionare
    envPrefix: "REACT_APP_",
    server: { port: 3000 },
    build: {
        outDir: "build",
        // Librerie in un file a parte: cambia di rado, quindi dopo un aggiornamento del sito
        // il telefono riscarica solo il codice dell'app
        rolldownOptions: { output: { codeSplitting: { groups: [{ name: "vendor", test: /node_modules/ }] } } },
        chunkSizeWarningLimit: 1500
    },
    test: { include: ["src/**/*.test.js", "worker/**/*.test.js"] }
});
