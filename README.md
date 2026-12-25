# 🗓 D&D Session Calendar

![React](https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB) ![Firebase](https://img.shields.io/badge/firebase-%23039BE5.svg?style=for-the-badge&logo=firebase) ![Material UI](https://img.shields.io/badge/MUI-%230081CB.svg?style=for-the-badge&logo=mui&logoColor=white) 

Un'applicazione web elegante e intuitiva costruita in React per gestire e organizzare le sessioni di **Dungeons & Dragons** (o altri giochi di ruolo). Permette al Master e ai Giocatori di indicare le proprie disponibilità sul calendario, incrociare i dati e ricevere notifiche automatiche via Telegram.

## ✨ Funzionalità

- **Gestione delle Disponibilità:** I giocatori possono segnare i giorni in cui sono *Disponibili*, *Forse* o *Assenti*.
- **Inserimento Multiplo:** "Seleziona più giorni" per segnare lo stesso stato su più date in una volta.
- **Supporto Visivo Immediato:** Corona d'oro con almeno 4 persone disponibili, d'argento se si arriva a 4 contando i *Forse*. Su mobile ogni giorno mostra i disponibili sul totale dei giocatori, e il simbolo nell'angolo dice la tua risposta: ✓ = *Disponibile*, ? = *Forse*, ✕ = *Assente*. Nessun simbolo: non hai ancora risposto.
- **Gestione "Master":** L'utente Master ha i poteri per confermare il giorno della Sessione in base alle disponibilità. Prima di confermare vede le date migliori, e ogni conferma chiede un secondo tap. I permessi sono assegnati lato server (vedi *Come si nomina un Master*).
- **Giocatori Approvati:** Chi si registra entra solo dopo l'approvazione del Master (*Gestisci i giocatori*).
- **Orario e Note della Sessione:** Il Master sceglie inizio, fine e note, e può modificarli o annullare la sessione.
- **Funziona anche Senza Rete:** Una risposta data offline resta sul telefono e parte appena torna la connessione.
- **Prossima Sessione e Risposte Mancanti:** In alto la prossima sessione confermata; in ogni giorno, chi non ha ancora risposto.
- **Aggiunta al Calendario:** Google Calendar con un tap, oppure file `.ics` per iPhone e altri.
- **Notifiche Telegram Automatiche:** 
  - Notifica al gruppo quando la sessione viene **confermata, modificata o annullata**.
  - **Sollecito** del Master con i nomi di chi non ha risposto.
  - Notifica automatica non appena viene rilevato per una data il traguardo di **5 giocatori disponibili**.
  - Notifica quando qualcuno **si ritira** da un giorno sessione o da un gruppo già al completo.
- **Dark Mode Support:** Segue il tema del sistema, oppure si sceglie dal menu profilo.
- **Installazione come Web App (PWA):** Interfaccia Mobile-first compatibile con gesti di "Swipe" sul calendario e predisposta.

---

## 🚀 Tecnologie Utilizzate

- **Frontend:** React.js, Vite, Material UI (MUI), FullCalendar (per la gestione della griglia mensile e settimanale).
- **Backend & Database:** Google Firebase (Firestore per i dati degli eventi e utenti, Firebase Authentication).
- **Integrazioni:** Webhooks tramite [Make.com](https://make.com) per il Bot di Telegram, dietro un Cloudflare Worker che accetta solo notifiche dei giocatori approvati.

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

# Indirizzo del Cloudflare Worker che inoltra le notifiche (vedi "Notifiche Telegram")
REACT_APP_NOTIFY_URL=https://calendario-notifiche.TUO-NOME.workers.dev
```

> ⚠️ Tutte le variabili `REACT_APP_*` finiscono nel bundle JavaScript pubblico: non
> sono segrete. La sicurezza dei dati è garantita dalle regole Firestore, non da qui.

### 3. Pubblica le regole di sicurezza Firestore
Le regole in `firestore.rules` sono la vera barriera di sicurezza dell'app:
impediscono di modificare le disponibilità altrui, riservano i giorni sessione ai Master
e lasciano entrare solo i giocatori approvati.

```bash
npx firebase-tools deploy --only firestore:rules --project IL-TUO-PROJECT-ID
```
> Se cambiano sia il sito sia le regole, pubblica prima il sito (`npm run deploy`) e poi le regole:
> la versione precedente dell'app non riesce a salvare con le regole nuove.

> ⚠️ **Prima pubblicazione delle regole con i giocatori approvati:** da quel momento chi non è in
> `members` resta fuori. Subito dopo, il Master apre l'app e tocca *Giocatori ➔ Approva tutti*
> (controllando prima i nomi). Agli altri il calendario si riapre da solo.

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
npx firebase-tools@13 emulators:start --only firestore,auth --project demo-calendario
```
e in un altro terminale:
```bash
npm run start:emulator
```
In questa modalità le notifiche sono disattivate di proposito (vedi `.env.emulator`).

Le regole di sicurezza hanno una suite di test (54 casi: proprietà degli eventi,
giocatori approvati, permessi Master, validazione dei nickname):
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

## 🤖 Notifiche Telegram (Cloudflare Worker + Make.com)

Il sito è pubblico, quindi un webhook scritto nel suo codice sarebbe leggibile da tutti. Le notifiche
passano perciò dal Worker in `worker/`: controlla che chi le manda sia un giocatore approvato (o un
Master, per gli avvisi sulle sessioni) e solo allora le inoltra a Make.com, che scrive su Telegram.

### Attivazione
1. In Make.com crea un **nuovo** webhook nello stesso scenario: quello vecchio è già pubblico.
2. Controlla `FIREBASE_PROJECT_ID` e `ALLOWED_ORIGIN` in `worker/wrangler.jsonc`, poi pubblica:
   ```bash
   npx wrangler deploy --config worker/wrangler.jsonc
   npx wrangler secret put MAKE_WEBHOOK_URL --config worker/wrangler.jsonc
   ```
3. Metti l'indirizzo del Worker in `REACT_APP_NOTIFY_URL` nel file `.env`, togli
   `REACT_APP_MAKE_WEBHOOK_URL` e ripubblica il sito.
4. Quando funziona, elimina il vecchio webhook da Make.com.

Il Worker riconosce i giocatori dalle regole Firestore nuove: vanno pubblicate prima. Finché
`REACT_APP_NOTIFY_URL` manca, il sito usa `REACT_APP_MAKE_WEBHOOK_URL` come in passato.

### Tipi di notifica
Lo scenario Make filtra in base al campo `type`:

| `type` | Campi | Quando |
| --- | --- | --- |
| `session_confirmed` | `date`, `master`, `players`, `calendar_url`, `time`, `note` | Sessione confermata |
| `five_players` | `date`, `players` | 5 disponibili raggiunti |
| `status_change` | `date`, `player`, `newStatus` | Qualcuno si ritira |
| `session_updated`, `session_cancelled`, `reminder` | `date`, `text` | Modifica, annullamento, sollecito |

Per gli ultimi tre basta **un solo ramo** in Make: se `text` non è vuoto, invia `text` così com'è.
Ogni notifica contiene anche `app_url`, l'indirizzo completo del calendario.

---

## 📦 Build e Deploy

Per creare una versione di produzione ottimizzata, esegui:
```bash
npm run build
```
La cartella `build/` sarà pronta per essere caricata su servizi serverless o static-hosting.
