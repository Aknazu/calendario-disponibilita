import fs from "node:fs";
import {
    initializeTestEnvironment,
    assertSucceeds,
    assertFails
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, collection, getDocs, writeBatch } from "firebase/firestore";

const testEnv = await initializeTestEnvironment({
    projectId: "demo-calendario",
    firestore: {
        rules: fs.readFileSync(new URL("./firestore.rules", import.meta.url), "utf8"),
        host: "127.0.0.1",
        port: 8080
    }
});

const ALICE = "alice-uid";
const BOB = "bob-uid";
const MASTER = "master-uid";
const CARLO = "carlo-uid"; // iscritto ma non ancora approvato
const eventId = (date, uid) => `${date}_${uid}`;

// Seed dati iniziali bypassando le regole
await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users", ALICE), { nickname: "Alice", email: "alice@example.test" });
    await setDoc(doc(db, "users", BOB), { nickname: "Bob" });
    await setDoc(doc(db, "users", MASTER), { nickname: "Master" });
    await setDoc(doc(db, "masters", MASTER), { nickname: "Master" });
    // Il Master volutamente non è in "members": deve funzionare lo stesso
    await setDoc(doc(db, "members", ALICE), {});
    await setDoc(doc(db, "members", BOB), {});
    await setDoc(doc(db, "events", eventId("2026-09-01", ALICE)), { userId: ALICE, date: "2026-09-01", eventType: "Disponibile" });
    await setDoc(doc(db, "events", "ev-legacy"), { userId: ALICE, date: "2026-09-02", eventType: "Disponibilità Limitata", nickname: "Alice" });
    await setDoc(doc(db, "sessionDays", "2026-09-01"), { date: "2026-09-01" });
    await setDoc(doc(db, "settings", "master_config"), { password: "segreto" });
});

const alice = testEnv.authenticatedContext(ALICE).firestore();
const bob = testEnv.authenticatedContext(BOB).firestore();
const master = testEnv.authenticatedContext(MASTER).firestore();
const carlo = testEnv.authenticatedContext(CARLO).firestore();
const anon = testEnv.unauthenticatedContext().firestore();

let passed = 0;
let failed = 0;

const check = async (name, promise) => {
    try {
        await promise;
        console.log(`  PASS  ${name}`);
        passed++;
    } catch (e) {
        console.log(`  FAIL  ${name}`);
        console.log(`        ${String(e.message).split("\n")[0]}`);
        failed++;
    }
};

console.log("\n== events ==");
const aliceEvent = { userId: ALICE, date: "2026-09-05", eventType: "Forse" };
const aliceEventRef = doc(alice, "events", eventId("2026-09-05", ALICE));
const seededRef = (db) => doc(db, "events", eventId("2026-09-01", ALICE));

await check("Alice crea un proprio evento",
    assertSucceeds(setDoc(aliceEventRef, aliceEvent)));
await check("Alice NON può creare un evento intestato a Bob",
    assertFails(setDoc(doc(alice, "events", eventId("2026-09-05", BOB)), { ...aliceEvent, userId: BOB })));
await check("Alice NON può occupare l'ID di Bob con un proprio evento",
    assertFails(setDoc(doc(alice, "events", eventId("2026-09-05", BOB)), aliceEvent)));
await check("Secondo evento per lo stesso giorno (ID libero) rifiutato",
    assertFails(setDoc(doc(alice, "events", "ev-doppione"), aliceEvent)));
await check("Nickname dentro l'evento rifiutato",
    assertFails(setDoc(aliceEventRef, { ...aliceEvent, nickname: "Bob" })));
await check("eventType non valido rifiutato in creazione",
    assertFails(setDoc(doc(alice, "events", eventId("2026-09-06", ALICE)), { ...aliceEvent, date: "2026-09-06", eventType: "Boh" })));
await check("eventType non valido rifiutato in modifica",
    assertFails(updateDoc(aliceEventRef, { eventType: "Boh" })));
await check("Data in formato non valido rifiutata",
    assertFails(setDoc(doc(alice, "events", eventId("domani", ALICE)), { ...aliceEvent, date: "domani" })));
await check("Alice aggiorna il proprio evento",
    assertSucceeds(updateDoc(seededRef(alice), { eventType: "Assente" })));
await check("Bob NON può aggiornare l'evento di Alice",
    assertFails(updateDoc(seededRef(bob), { eventType: "Assente" })));
await check("Il Master NON può aggiornare l'evento di Alice",
    assertFails(updateDoc(seededRef(master), { eventType: "Assente" })));
await check("Alice NON può spostare la data del proprio evento",
    assertFails(updateDoc(seededRef(alice), { date: "2026-12-25" })));
await check("Alice NON può riassegnare il proprio evento a Bob",
    assertFails(updateDoc(seededRef(alice), { userId: BOB })));
await check("Bob NON può cancellare l'evento di Alice",
    assertFails(deleteDoc(seededRef(bob))));
await check("Alice cancella il proprio evento",
    assertSucceeds(deleteDoc(aliceEventRef)));

const replacement = writeBatch(alice);
replacement.set(doc(alice, "events", eventId("2026-09-02", ALICE)), { userId: ALICE, date: "2026-09-02", eventType: "Forse" });
replacement.delete(doc(alice, "events", "ev-legacy"));
await check("Sostituzione di un vecchio evento con uno al nuovo ID", assertSucceeds(replacement.commit()));

const bulk = writeBatch(alice);
for (let day = 1; day <= 31; day++) {
    const date = `2026-10-${String(day).padStart(2, "0")}`;
    bulk.set(doc(alice, "events", eventId(date, ALICE)), { userId: ALICE, date, eventType: "Disponibile" });
}
await check("Salvataggio di un mese intero in un solo batch", assertSucceeds(bulk.commit()));

await check("Un membro legge gli eventi",
    assertSucceeds(getDocs(collection(bob, "events"))));
await check("Utente NON loggato non legge gli eventi",
    assertFails(getDocs(collection(anon, "events"))));

console.log("\n== users ==");
await check("Email nel profilo rifiutata",
    assertFails(setDoc(doc(bob, "users", BOB), { nickname: "Bob", email: "bob@example.test" }, { merge: true })));
await check("Alice aggiorna il nickname e toglie la vecchia email",
    assertSucceeds(setDoc(doc(alice, "users", ALICE), { nickname: "Alice Nuova", email: deleteField() }, { merge: true })));
await check("Alice NON può modificare il profilo di Bob",
    assertFails(setDoc(doc(alice, "users", BOB), { nickname: "Hacked" }, { merge: true })));
await check("Nickname vuoto rifiutato",
    assertFails(setDoc(doc(alice, "users", ALICE), { nickname: "" }, { merge: true })));
await check("Nickname oltre 30 caratteri rifiutato",
    assertFails(setDoc(doc(alice, "users", ALICE), { nickname: "x".repeat(31) }, { merge: true })));
await check("Un membro legge i profili (servono i nickname)",
    assertSucceeds(getDoc(doc(bob, "users", ALICE))));

console.log("\n== sessionDays ==");
await check("Il Master imposta un giorno sessione",
    assertSucceeds(setDoc(doc(master, "sessionDays", "2026-09-10"), { date: "2026-09-10", startTime: "21:00", endTime: "23:30", note: "Da Alice" })));
await check("Il Master rimuove un giorno sessione",
    assertSucceeds(deleteDoc(doc(master, "sessionDays", "2026-09-10"))));
await check("Alice NON può impostare un giorno sessione",
    assertFails(setDoc(doc(alice, "sessionDays", "2026-09-11"), { date: "2026-09-11" })));
await check("Alice NON può cancellare un giorno sessione",
    assertFails(deleteDoc(doc(alice, "sessionDays", "2026-09-01"))));
await check("I membri leggono i giorni sessione",
    assertSucceeds(getDocs(collection(alice, "sessionDays"))));

console.log("\n== members ==");
await check("Carlo crea il proprio profilo prima dell'approvazione",
    assertSucceeds(setDoc(doc(carlo, "users", CARLO), { nickname: "Carlo" })));
await check("Carlo legge il proprio profilo",
    assertSucceeds(getDoc(doc(carlo, "users", CARLO))));
await check("Carlo NON può leggere il profilo di Alice",
    assertFails(getDoc(doc(carlo, "users", ALICE))));
await check("Carlo NON può elencare i profili",
    assertFails(getDocs(collection(carlo, "users"))));
await check("Carlo NON può leggere gli eventi",
    assertFails(getDocs(collection(carlo, "events"))));
await check("Carlo NON può leggere i giorni sessione",
    assertFails(getDocs(collection(carlo, "sessionDays"))));
const carloEvent = { userId: CARLO, date: "2026-09-05", eventType: "Disponibile" };
await check("Carlo NON può segnare una disponibilità",
    assertFails(setDoc(doc(carlo, "events", eventId("2026-09-05", CARLO)), carloEvent)));
await check("Carlo controlla la propria approvazione",
    assertSucceeds(getDoc(doc(carlo, "members", CARLO))));
await check("Carlo NON può leggere l'elenco membri",
    assertFails(getDocs(collection(carlo, "members"))));
await check("Carlo NON può approvarsi da solo",
    assertFails(setDoc(doc(carlo, "members", CARLO), {})));
await check("Alice NON può approvare Carlo",
    assertFails(setDoc(doc(alice, "members", CARLO), {})));
await check("Alice legge l'elenco membri",
    assertSucceeds(getDocs(collection(alice, "members"))));
await check("Il Master elenca gli iscritti senza essere in members",
    assertSucceeds(getDocs(collection(master, "users"))));
await check("Il Master approva Carlo",
    assertSucceeds(setDoc(doc(master, "members", CARLO), {})));
await check("Carlo, approvato, legge gli eventi",
    assertSucceeds(getDocs(collection(carlo, "events"))));
await check("Carlo, approvato, segna una disponibilità",
    assertSucceeds(setDoc(doc(carlo, "events", eventId("2026-09-05", CARLO)), carloEvent)));
await check("Il Master rimuove Carlo",
    assertSucceeds(deleteDoc(doc(master, "members", CARLO))));
await check("Carlo, rimosso, NON legge più gli eventi",
    assertFails(getDocs(collection(carlo, "events"))));

console.log("\n== masters ==");
await check("Alice controlla il proprio stato Master",
    assertSucceeds(getDoc(doc(alice, "masters", ALICE))));
await check("Alice NON può leggere lo stato Master di altri",
    assertFails(getDoc(doc(alice, "masters", MASTER))));
await check("Alice NON può auto-promuoversi Master",
    assertFails(setDoc(doc(alice, "masters", ALICE), { nickname: "Alice" })));
await check("Il Master NON può nominare altri Master dal browser",
    assertFails(setDoc(doc(master, "masters", ALICE), { nickname: "Alice" })));

console.log("\n== settings (vecchia password master) ==");
await check("Nessuno può leggere settings/master_config",
    assertFails(getDoc(doc(alice, "settings", "master_config"))));
await check("Nemmeno il Master può leggere settings/master_config",
    assertFails(getDoc(doc(master, "settings", "master_config"))));

console.log(`\nRisultato: ${passed} superati, ${failed} falliti\n`);
await testEnv.cleanup();
process.exit(failed > 0 ? 1 : 0);
