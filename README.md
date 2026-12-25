# 🗓 D&D Session Calendar

![React](https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB) ![Firebase](https://img.shields.io/badge/firebase-%23039BE5.svg?style=for-the-badge&logo=firebase) ![Material UI](https://img.shields.io/badge/MUI-%230081CB.svg?style=for-the-badge&logo=mui&logoColor=white) 

Un'applicazione web elegante e intuitiva costruita in React per gestire e organizzare le sessioni di **Dungeons & Dragons** (o altri giochi di ruolo). Permette al Master e ai Giocatori di indicare le proprie disponibilità sul calendario, incrociare i dati e ricevere notifiche automatiche via Telegram.

## ✨ Funzionalità

- **Gestione delle Disponibilità:** I giocatori possono segnare i giorni in cui sono *Disponibili*, *Forse* o *Assenti*.
- **Inserimento Multiplo:** "Seleziona più giorni" per segnare lo stesso stato su più date in una volta.
- **Supporto Visivo Immediato:** Corona d'oro con almeno 4 persone disponibili, d'argento se si arriva a 4 contando i *Forse*. Su mobile ogni giorno mostra i disponibili sul totale delle risposte.
- **Gestione "Master":** L'utente Master ha i poteri per confermare il giorno della Sessione in base alle disponibilità. Prima di confermare vede le date migliori, e ogni conferma chiede un secondo tap. I permessi sono assegnati lato server (vedi *Come si nomina un Master*).
- **Prossima Sessione e Risposte Mancanti:** In alto la prossima sessione confermata; in ogni giorno, chi non ha ancora risposto.
- **Aggiunta a Google Calendar:** Esportazione veloce al proprio calendario personale con 1-click.
- **Notifiche Telegram Automatiche:** 
  - Notifica al gruppo quando viene **confermata la sessione**.
  - Notifica automatica non appena viene rilevato per una data il traguardo di **5 giocatori disponibili**.
  - Notifica quando qualcuno **si ritira** da un giorno sessione o da un gruppo già al completo.
- **Dark Mode Support:** Segue il tema del sistema, oppure si sceglie dal menu profilo.
- **Installazione come Web App (PWA):** Interfaccia Mobile-first compatibile con gesti di "Swipe" sul calendario e predisposta.

---

## 🚀 Tecnologie Utilizzate

- **Frontend:** React.js, Material UI (MUI), FullCalendar (per la gestione della griglia mensile e settimanale).
- **Backend & Database:** Google Firebase (Firestore per i dati degli eventi e utenti, Firebase Authentication).
- **Integrazioni:** Webhooks tramite [Make.com](https://make.com) per interagire in totale sicurezza col Bot di Telegram, senza esporre token sensibili nel frontend.

---

## 🛠 Setup e Installazione Locale

Per far girare questo progetto in locale sul tuo computer, segui i passaggi:

### 1. Clona la repository e installa le dipendenze
```bash
git clone <url-del-progetto>
cd calendario-disponibilita
npm install
```

### 2. Configura le variabili d'ambiente
Crea un file `.env` nella root del progetto:
```env
REACT_APP_API_KEY=La_Tua_Api_Key
REACT_APP_AUTH_DOMAIN=il-tuo-app.firebaseapp.com
REACT_APP_PROJECT_ID=il-tuo-project-id
REACT_APP_STORAGE_BUCKET=il-tuo-bucket.appspot.com
REACT_APP_MESSAGING_SENDER_ID=1234567890
REACT_APP_APP_ID=1:12345:web:abcd

# Webhook per ricevere le chiamate da Make.com -> Telegram
REACT_APP_MAKE_WEBHOOK_URL=https://hook.euX.make.com/...
```

> ⚠️ Tutte le variabili `REACT_APP_*` finiscono nel bundle JavaScript pubblico: non
> sono segrete. La sicurezza dei dati è garantita dalle regole Firestore, non da qui.

### 3. Pubblica le regole di sicurezza Firestore
Le regole in `firestore.rules` sono la vera barriera di sicurezza dell'app:
impediscono di modificare le disponibilità altrui e riservano i giorni sessione ai Master.

```bash
npx firebase-tools deploy --only firestore:rules
```
> Se cambiano sia il sito sia le regole, pubblica prima il sito (`npm run deploy`) e poi le regole:
> la versione precedente dell'app non riesce a salvare con le regole nuove.

In alternativa si possono incollare a mano in *Firebase Console ➔ Firestore ➔ Regole*.

### 4. Avvia l'ambiente di sviluppo
```bash
npm start
```
L'applicazione girerà su [http://localhost:3000](http://localhost:3000).

### 5. (Opzionale) Sviluppo sugli emulatori
Per lavorare senza toccare i dati di produzione — e senza far partire notifiche
Telegram vere — avvia prima gli emulatori Firebase:
```bash
npx firebase-tools@13 emulators:start --only firestore,auth
```
e in un altro terminale:
```bash
npm run start:emulator
```
In questa modalità il webhook Make è disattivato di proposito.

Le regole di sicurezza hanno una suite di test (36 casi: proprietà degli eventi,
permessi Master, validazione dei nickname):
```bash
npm run test:rules
```
> Gli emulatori richiedono Java. `firebase-tools` 13 funziona con Java 17+,
> le versioni 15+ pretendono Java 21.

---

## 👑 Come si nomina un Master

Non esiste più una password Master: chiunque poteva leggerla dal database.
Ora i permessi si assegnano lato server tramite la collection `masters`.

1. *Firebase Console ➔ Authentication ➔ Users*: copia lo **User UID** della persona.
2. *Firestore ➔ Data*: crea nella collection `masters` un documento il cui **ID è quell'UID**
   (il contenuto è irrilevante, basta un campo qualsiasi, es. `nickname: "NomeMaster"`).
3. La persona ricarica l'app: la stellina compare in alto e le opzioni Master sono attive.

Per revocare i permessi basta cancellare il documento. Le regole Firestore impediscono
al browser di scrivere in `masters`: l'unica via è la console.

---

## 🤖 Come funziona l'Integrazione Telegram (Make.com)

Questa app adotta un approccio sicuro per comunicare con Telegram: non contatta mai la `Telegram Bot API` direttamente via frontend per non rischiare che i token bot finiscano in mani sbagliate. Inviamo invece i dati a un **Webhook Personalizzato** su Make.com.

Il webhook invia un oggetto JSON come questo:
```json
{
  "type": "session_confirmed", // o "five_players"
  "date": "giovedì 12/05/2026",
  "master": "NomeMaster",
  "players": "Pippo, Pluto, Topolino, Paperino, Minni",
  "origin": "https://tuo-dominio.com"
}
```

Lo scenario in Make.com filtra in base al parametro `type`:
- Se `type ➔ session_confirmed`: Invia al gruppo il recap della sessione convocata dal Master.
- Se `type ➔ five_players`: Invia al gruppo un alert avvisando che 5 giocatori hanno segnato la disponibilità per un determinato giorno.

---

## 📦 Build e Deploy

Per creare una versione di produzione ottimizzata, esegui:
```bash
npm run build
```
La cartella `build/` sarà pronta per essere caricata su servizi serverless o static-hosting.
