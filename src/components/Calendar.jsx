import React, { useState, useEffect, useCallback, useMemo } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import {
    subscribeToEvents,
    subscribeToMembers,
    subscribeToPlayers,
    subscribeToSessionDays,
    saveAvailability,
    removeAvailability,
    availableOnDate,
    cachedAvailableOnDate,
    isSynced,
    setMembers,
    setSessionDay,
    EVENT_TYPES
} from "../firestoreService";
import { APP_URL, sendTelegram } from "../telegramService";
import {
    FULL_PARTY_SIZE,
    bestDates,
    buildGoogleCalendarUrl,
    buildIcs,
    dayIndicator,
    formatItalianDate,
    formatSessionTime,
    groupByDay,
    mergeEvents,
    missingPlayers,
    nextSession,
    normalizeType,
    notificationFor,
    toDateStr
} from "../availability";
import { STATUS_COLORS } from "../constants";
import { Box, Button, Fab, Paper, Typography, useMediaQuery } from "@mui/material";
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import GroupIcon from '@mui/icons-material/Group';
import LibraryAddCheckIcon from '@mui/icons-material/LibraryAddCheck';
import QuestionMarkIcon from '@mui/icons-material/QuestionMark';
import itLocale from '@fullcalendar/core/locales/it';
import { useSwipeable } from 'react-swipeable';
import { useBackToClose } from "../useBackToClose";
import DayPanel from "./DayPanel";
import PlayersDialog from "./PlayersDialog";
import SessionDialog from "./SessionDialog";
import { BestDates, NextSession } from "./SessionOverview";
import StatusButtons from "./StatusButtons";

const DESKTOP_TOOLBAR = { left: 'prev,next', center: 'title', right: 'today,dayGridMonth,dayGridWeek,dayGridDay' };
// Su mobile una riga sola, come Google Calendar: il dettaglio del giorno è nel pannello
const MOBILE_TOOLBAR = { left: 'title', center: '', right: 'today prev,next' };

// Telefono in verticale o in orizzontale (stessa condizione in index.css)
const MOBILE_QUERY = '(max-width: 599.95px), (max-height: 500px)';

// Sotto questa distanza (px) lo swipe non cambia mese: di solito è uno scroll un po' storto
const SWIPE_THRESHOLD = 50;

const CROWNS = { "gold-crown": "crown", "silver-crown": "crown crown-silver" };

const OWN_ICONS = { Disponibile: CheckIcon, Forse: QuestionMarkIcon, Assente: CloseIcon };

// La propria risposta: un simbolo a parte, per non confonderla con il conteggio del gruppo
const OwnAnswer = ({ type }) => {
    const Icon = OWN_ICONS[type];
    if (!Icon) return null;
    const { bg, text } = STATUS_COLORS[type];
    return <span className="own-answer" style={{ backgroundColor: bg, color: text }} aria-hidden="true"><Icon fontSize="inherit" /></span>;
};

// Riassunto del giorno per le celle strette: i disponibili sul totale dei giocatori e un pallino
// a risposta. Nell'angolo della cella il simbolo della propria.
const renderDaySummary = ({ event }) => {
    const { day, ownType, playerCount } = event.extendedProps;
    // Ruotando un tablet la vista cambia un attimo prima degli eventi: per quel giro ci sono ancora i nomi
    if (!day) return event.title;
    const answers = EVENT_TYPES.flatMap(type => day[type].map(() => type));
    const label = [
        ...EVENT_TYPES.filter(type => day[type].length > 0).map(type => `${type}: ${day[type].length}`),
        ownType ? `la tua risposta: ${ownType}` : "non hai risposto"
    ].join(", ");
    const crown = CROWNS[dayIndicator(day)];
    return (
        <span className="day-summary-content" role="img" aria-label={label}>
            {ownType && <OwnAnswer type={ownType} />}
            <span className="day-summary-row">
                {crown && <span className={crown}>👑</span>}
                <span className="day-summary-count">
                    {day.Disponibile.length}/{Math.max(answers.length, playerCount)}
                </span>
            </span>
            <span className="day-summary-dots">
                {answers.map((type, index) => <span key={index} className={`status-dot status-dot-${type}`} />)}
            </span>
        </span>
    );
};

const Calendar = ({ user, showMessage, isMaster }) => {
    const [today, setToday] = useState(() => toDateStr(new Date()));
    const [visibleEvents, setVisibleEvents] = useState([]);
    // Da oggi in poi, qualunque mese si stia guardando: servono a prossima sessione e migliori date
    const [upcomingEvents, setUpcomingEvents] = useState([]);
    const [signups, setSignups] = useState([]);
    // Uid approvati, null se le regole pubblicate non prevedono ancora i membri
    const [members, setMemberIds] = useState(null);
    const [sessions, setSessions] = useState([]);
    const [visibleRange, setVisibleRange] = useState(null);
    // La data resta valorizzata anche a pannello chiuso: serve durante l'animazione di chiusura
    const [panelDate, setPanelDate] = useState(null);
    const [isPanelOpen, setIsPanelOpen] = useState(false);
    const [isBulkMode, setIsBulkMode] = useState(false);
    const [selectedDates, setSelectedDates] = useState([]);
    // Azione del Master in attesa di conferma: "confirm", "edit", "remove" o "remind".
    // `id` cambia a ogni apertura e fa ripartire i campi del dialogo.
    const [sessionDialog, setSessionDialog] = useState({ open: false, mode: "confirm", id: 0 });
    const [isPlayersOpen, setIsPlayersOpen] = useState(false);
    const [isProcessingSession, setIsProcessingSession] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const calendarRef = React.useRef(null);
    const [swipeOffset, setSwipeOffset] = useState(0);
    const [isAnimating, setIsAnimating] = useState(false);
    const isMobile = useMediaQuery(MOBILE_QUERY, { noSsr: true });

    const players = useMemo(() => members ? signups.filter(({ id }) => members.has(id)) : signups, [signups, members]);
    const pendingCount = members ? signups.length - players.length : 0;

    // I nomi vengono dai profili. Quello salvato nei vecchi eventi vale solo se il profilo non c'è.
    // Le risposte future di chi non fa più parte del gruppo non contano.
    const nicknames = useMemo(() => new Map(signups.map(p => [p.id, p.nickname])), [signups]);
    const isPlayer = useCallback((userId) => !members || members.has(userId), [members]);
    const events = useMemo(() => mergeEvents(visibleEvents, upcomingEvents)
        .filter(event => event.date < today || isPlayer(event.userId))
        .map(event => ({
            ...event,
            nickname: nicknames.get(event.userId) || event.nickname || "Sconosciuto"
        })), [visibleEvents, upcomingEvents, nicknames, isPlayer, today]);
    const ownNickname = nicknames.get(user.uid) || user.nickname;

    const days = useMemo(() => groupByDay(events), [events]);
    const sessionDays = useMemo(() => sessions.map(session => session.date), [sessions]);
    const sessionOn = (date) => sessions.find(session => session.date === date);
    const upcomingSession = sessionOn(nextSession(sessionDays, today));
    const suggestedDates = isMaster ? bestDates(days, sessionDays, today) : [];

    const calendarEvents = useMemo(() => {
        if (isMobile) {
            const ownTypes = new Map(events
                .filter(event => event.userId === user.uid)
                .map(event => [event.date, normalizeType(event.eventType)]));
            return Object.entries(days).map(([date, day]) => ({
                id: date,
                start: date,
                day,
                ownType: ownTypes.get(date),
                playerCount: players.length,
                classNames: ['day-summary'],
                backgroundColor: 'transparent'
            }));
        }
        return events.map(event => {
            const type = normalizeType(event.eventType);
            const { bg, text } = STATUS_COLORS[type] || STATUS_COLORS.Assente;
            return {
                id: event.id,
                title: event.nickname,
                start: event.date,
                backgroundColor: bg,
                textColor: text,
                order: EVENT_TYPES.indexOf(type)
            };
        });
    }, [events, days, isMobile, players, user.uid]);

    // Aggiorna l'intervallo visibile quando si cambia mese/vista.
    // Confronto sui valori per non rigenerare l'oggetto (e la sottoscrizione) inutilmente.
    const handleDatesSet = useCallback((info) => {
        const start = toDateStr(info.start);
        const end = toDateStr(info.end);
        setVisibleRange(prev =>
            prev && prev.start === start && prev.end === end ? prev : { start, end }
        );
    }, []);

    // Passando a mobile (es. rotazione) si torna al mese: lì i pulsanti di vista non ci sono
    useEffect(() => {
        if (!isMobile) return;
        // Fuori dal ciclo di render: FullCalendar usa flushSync quando cambia vista
        const timer = setTimeout(() => calendarRef.current?.getApi().changeView('dayGridMonth'));
        return () => clearTimeout(timer);
    }, [isMobile]);

    // Un'app lasciata aperta per giorni deve accorgersi che oggi è cambiato
    useEffect(() => {
        const refreshToday = () => setToday(toDateStr(new Date()));
        document.addEventListener("visibilitychange", refreshToday);
        return () => document.removeEventListener("visibilitychange", refreshToday);
    }, []);

    // Ascolto realtime limitato alle date effettivamente mostrate
    useEffect(() => {
        if (!user || !visibleRange) return;

        const unsubscribe = subscribeToEvents(
            visibleRange.start,
            visibleRange.end,
            setVisibleEvents,
            () => showMessage("Impossibile caricare le disponibilità.", "error")
        );

        return () => unsubscribe();
    }, [user, visibleRange, showMessage]);

    useEffect(() => {
        if (!user) return;
        const unsubscribeEvents = subscribeToEvents(
            today,
            "9999-12-31",
            setUpcomingEvents,
            () => showMessage("Impossibile caricare le prossime date.", "error")
        );
        return () => unsubscribeEvents();
    }, [user, today, showMessage]);

    useEffect(() => {
        if (!user) return;
        const unsubscribePlayers = subscribeToPlayers(
            setSignups,
            () => showMessage("Impossibile caricare i giocatori.", "error")
        );
        const unsubscribeMembers = subscribeToMembers(setMemberIds);
        return () => {
            unsubscribePlayers();
            unsubscribeMembers();
        };
    }, [user, showMessage]);

    // Il Master gioca sempre: se manca dall'elenco si aggiunge da solo
    useEffect(() => {
        if (isMaster && members && !members.has(user.uid)) {
            setMembers([user.uid], true).catch(error => console.error("setMembers error:", error));
        }
    }, [isMaster, members, user.uid]);

    useEffect(() => {
        if (!user) return;
        const unsubscribe = subscribeToSessionDays(
            setSessions,
            () => showMessage("Impossibile caricare i giorni sessione.", "error")
        );
        return () => unsubscribe();
    }, [user, showMessage]);

    const ownEvent = events.find(event => event.date === panelDate && event.userId === user.uid);

    const exitBulkMode = () => {
        setIsBulkMode(false);
        setSelectedDates([]);
    };

    const closeSessionDialog = () => setSessionDialog(prev => ({ ...prev, open: false }));

    useBackToClose(isPanelOpen, () => setIsPanelOpen(false));
    useBackToClose(sessionDialog.open, closeSessionDialog);
    useBackToClose(isPlayersOpen, () => setIsPlayersOpen(false));
    useBackToClose(isBulkMode, exitBulkMode);

    const openDay = (dateStr) => {
        setPanelDate(dateStr);
        setIsPanelOpen(true);
    };

    // Unico punto d'ingresso per i tap sul calendario: sulla cella vuota o su un nome, proprio o altrui
    const handleDayTap = (dateStr) => {
        if (isBulkMode) {
            setSelectedDates(prev => prev.includes(dateStr)
                ? prev.filter(d => d !== dateStr)
                : [...prev, dateStr]);
            return;
        }
        openDay(dateStr);
    };

    const dayCellClassNames = (arg) => {
        const dateStr = toDateStr(arg.date);
        const classes = [];

        if (isBulkMode) {
            classes.push('bulk-mode-active');
            if (selectedDates.includes(dateStr)) classes.push('bulk-selected');
        }
        if (sessionDays.includes(dateStr)) classes.push('session-day');

        const indicator = dayIndicator(days[dateStr]);
        if (indicator) classes.push(`has-${indicator}`);

        return classes;
    };

    // Azioni del Master già confermate nel dialogo. `details` = { startTime, endTime, note }
    const handleSessionAction = async (details) => {
        const { mode } = sessionDialog;
        const date = panelDate;
        const formattedDate = formatItalianDate(date);
        closeSessionDialog();
        if (!navigator.onLine) {
            showMessage("Sei offline. Riprova quando torna la rete.", "error");
            return;
        }

        const messages = {
            confirm: () => ["session_confirmed", {
                master: ownNickname,
                players: [...(days[date]?.Disponibile || []), ...(days[date]?.Forse || [])].join(", ") || "Nessuno (Attenzione!)",
                calendar_url: buildGoogleCalendarUrl({ ...details, date }),
                time: formatSessionTime(details),
                note: details.note
            }],
            edit: () => ["session_updated", {
                text: `Sessione di ${formattedDate} aggiornata: ${formatSessionTime(details)}.${details.note ? ` Note: ${details.note}` : ""}`
            }],
            remove: () => ["session_cancelled", { text: `Sessione di ${formattedDate} annullata.` }],
            remind: () => ["reminder", {
                text: `Per ${formattedDate} mancano le risposte di: ${missingPlayers(players, events, date).join(", ")}. Segnatevi qui: ${APP_URL}`
            }]
        };
        const done = {
            confirm: "Sessione confermata.",
            edit: "Sessione aggiornata.",
            remove: "Sessione annullata.",
            remind: ""
        }[mode];

        setIsProcessingSession(true);
        try {
            if (mode !== "remind") await setSessionDay(date, mode === "remove" ? null : details);
            const [type, data] = messages[mode]();
            const sent = await sendTelegram(type, { date: formattedDate, ...data });
            showMessage(
                `${done} ${sent ? "Avviso inviato al gruppo." : "Avviso Telegram non inviato: scrivi tu al gruppo."}`.trim(),
                sent ? "success" : "warning"
            );
        } catch (error) {
            console.error("handleSessionAction error:", error);
            showMessage("Modifica non riuscita. Controlla la connessione e riprova.", "error");
        } finally {
            setIsProcessingSession(false);
        }
    };

    const handleMembersChange = async (userIds, isMember) => {
        try {
            const synced = await isSynced(setMembers(userIds, isMember));
            if (!synced) showMessage("Sei offline: la modifica parte appena torna la rete.", "warning");
        } catch (error) {
            console.error("handleMembersChange error:", error);
            showMessage("Modifica non riuscita. Riprova.", "error");
        }
    };

    // Invia le notifiche Telegram dovute a un cambio di risposta già salvato
    const notifyChange = async (dateStr, previousType, newType, before) => {
        const change = { previousType, newType, before, isSession: sessionDays.includes(dateStr) };
        const formattedDate = formatItalianDate(dateStr);

        if (newType === "Disponibile") {
            const userIds = (await availableOnDate(dateStr)).filter(isPlayer);
            if (notificationFor({ ...change, after: userIds.length }) === "five_players") {
                const sent = await sendTelegram("five_players", {
                    date: formattedDate,
                    players: userIds.map(id => nicknames.get(id) || "Sconosciuto").join(", ")
                });
                showMessage(
                    `Raggiunti ${FULL_PARTY_SIZE} giocatori per ${formattedDate}.${sent ? " Notifica Telegram inviata!" : ""}`,
                    "success"
                );
            }
        } else if (notificationFor(change) === "status_change") {
            await sendTelegram("status_change", {
                date: formattedDate,
                player: ownNickname,
                newStatus: newType || "Cancellata"
            });
        }
    };

    // Salva (o rimuove, con newType null) la risposta e poi notifica.
    // Restituisce "synced", "queued" (senza rete: salvata sul dispositivo) o null se non è riuscita.
    const changeAvailability = async (dates, newType) => {
        // Le date passate non interessano più al gruppo: nessuna notifica
        const upcomingDates = dates.filter(date => date >= today);
        const before = new Map();
        let previousTypes, committed, synced;
        setIsSaving(true);
        try {
            for (const date of upcomingDates) {
                before.set(date, (await cachedAvailableOnDate(date)).filter(isPlayer).length);
            }
            if (newType) {
                ({ previousTypes, committed } = await saveAvailability(user.uid, dates, newType));
            } else {
                previousTypes = new Map([[ownEvent.date, ownEvent.eventType]]);
                ({ committed } = await removeAvailability(user.uid, ownEvent.date));
            }
            synced = await isSynced(committed);
        } catch (error) {
            console.error("changeAvailability error:", error);
            showMessage("Risposta non salvata. Riprova.", "error");
            return null;
        } finally {
            setIsSaving(false);
        }

        // La risposta è salvata: un errore da qui in poi riguarda solo le notifiche
        const notifyAll = async () => {
            try {
                for (const date of upcomingDates) {
                    await notifyChange(date, previousTypes.get(date), newType, before.get(date));
                }
            } catch (error) {
                console.error("notifyChange error:", error);
            }
        };
        if (synced) {
            notifyAll();
            return "synced";
        }
        // ponytail: se l'app viene chiusa prima che torni la rete, la risposta parte alla prossima
        // apertura ma la notifica no. Per garantirla servirebbe mandarla dal server.
        showMessage("Sei offline: risposta salvata sul telefono, parte appena torna la rete.", "warning");
        committed.then(notifyAll, (error) => {
            console.error("changeAvailability error:", error);
            showMessage("Una risposta data offline non è stata accettata. Controlla il calendario.", "error");
        });
        return "queued";
    };

    const handleSelectStatus = (type) => {
        if (ownEvent?.eventType !== type) changeAvailability([panelDate], type);
    };

    const handleBulkSave = async (type) => {
        const count = selectedDates.length;
        const result = await changeAvailability(selectedDates, type);
        if (!result) return;
        exitBulkMode();
        if (result === "synced") showMessage(`${type}: ${count === 1 ? "1 giorno salvato" : `${count} giorni salvati`}.`, "success");
    };

    const handleAddToGoogleCalendar = (session) => {
        window.open(buildGoogleCalendarUrl(session), '_blank', 'noopener,noreferrer');
    };

    const handleDownloadIcs = (session) => {
        const url = URL.createObjectURL(new Blob([buildIcs(session)], { type: "text/calendar;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `sessione-${session.date}.ics`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    };

    // Il calendario scivola fuori, cambia mese e rientra dal lato opposto. direction: 1 = avanti, -1 = indietro
    const slideMonth = (direction) => {
        setSwipeOffset(-direction * window.innerWidth * 0.3);
        setIsAnimating(true);
        setTimeout(() => {
            const calendar = calendarRef.current?.getApi();
            if (direction > 0) calendar?.next();
            else calendar?.prev();
            setSwipeOffset(direction * 50);
            setTimeout(() => {
                setSwipeOffset(0);
                setTimeout(() => setIsAnimating(false), 300);
            }, 20);
        }, 150);
    };

    const handlers = useSwipeable({
        onSwiping: ({ dir, deltaX }) => {
            // Muovi il calendario con il dito, solo in orizzontale
            if (dir === "Left" || dir === "Right") setSwipeOffset(deltaX);
        },
        onSwiped: ({ dir, absX }) => {
            if ((dir === "Left" || dir === "Right") && absX >= SWIPE_THRESHOLD) slideMonth(dir === "Left" ? 1 : -1);
            else setSwipeOffset(0);
        },
        trackMouse: false
    });

    // react-swipeable non gestisce il touchcancel (tipico su mobile quando il browser
    // prende il controllo per lo scroll verticale): senza questo reset il calendario
    // resta storto finché non si fa un altro swipe.
    const handleTouchCancel = () => {
        if (!isAnimating) setSwipeOffset(0);
    };

    const legend = (
        <ul className="legend">
            {EVENT_TYPES.map(type => (
                <li key={type}><span className={`status-dot status-dot-${type}`} aria-hidden="true" />{type}</li>
            ))}
            {isMobile && EVENT_TYPES.map(type => (
                <li key={`own-${type}`}><OwnAnswer type={type} />Tu: {type}</li>
            ))}
            <li><span className="legend-crown" aria-hidden="true">👑</span>Almeno 4 disponibili</li>
            <li><span className="legend-crown crown-silver" aria-hidden="true">👑</span>Almeno 4 con i forse</li>
            <li><span className="legend-session" aria-hidden="true" />Sessione</li>
        </ul>
    );

    // Strumenti del Master: sopra il calendario su desktop, sotto su mobile
    const masterTools = isMaster && (
        <Box my={isMobile ? 2 : 1}>
            {suggestedDates.length > 0 && (
                <BestDates dates={suggestedDates} days={days} onOpen={openDay} disabled={isBulkMode} />
            )}
            {members && (
                <Button
                    onClick={() => setIsPlayersOpen(true)}
                    variant={pendingCount > 0 ? "contained" : "text"}
                    startIcon={<GroupIcon />}
                    sx={{ mt: 1, mx: 1 }}
                >
                    {pendingCount > 0
                        ? `Giocatori: ${pendingCount} in attesa di approvazione`
                        : "Gestisci i giocatori"}
                </Button>
            )}
        </Box>
    );

    return (
        <div {...handlers} onTouchCancel={handleTouchCancel} style={{ overflow: "hidden" }}>
            <Box sx={{ pb: isBulkMode ? 20 : isMobile ? 12 : 2 }}>
                {upcomingSession && (
                    <NextSession
                        session={upcomingSession}
                        day={days[upcomingSession.date]}
                        onOpen={openDay}
                        onAddToGoogleCalendar={handleAddToGoogleCalendar}
                        disabled={isBulkMode}
                    />
                )}
                {!isMobile && (
                    <>
                        {masterTools}
                        <Box display="flex" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap={2} my={1} px={1}>
                            {legend}
                            <Button
                                variant="contained"
                                startIcon={<LibraryAddCheckIcon />}
                                onClick={() => setIsBulkMode(true)}
                                disabled={isBulkMode}
                            >
                                Seleziona più giorni
                            </Button>
                        </Box>
                    </>
                )}
                <div
                    style={{
                        transform: `translateX(${swipeOffset}px)`,
                        transition: isAnimating ? "transform 0.3s ease-out, opacity 0.3s ease-out" : "none",
                        opacity: isAnimating && Math.abs(swipeOffset) > 20 ? 0.3 : 1
                    }}
                >
                    <FullCalendar
                        ref={calendarRef}
                        plugins={[dayGridPlugin, interactionPlugin]}
                        initialView="dayGridMonth"
                        events={calendarEvents}
                        eventOrder="order,title"
                        eventContent={isMobile ? renderDaySummary : undefined}
                        datesSet={handleDatesSet}
                        dayCellClassNames={dayCellClassNames}
                        dateClick={(info) => handleDayTap(info.dateStr)}
                        eventClick={(info) => handleDayTap(info.event.startStr)}
                        height="auto"
                        fixedWeekCount={false}
                        headerToolbar={isMobile ? MOBILE_TOOLBAR : DESKTOP_TOOLBAR}
                        buttonText={{
                            today: 'Oggi',
                            month: 'Mese',
                            week: 'Settimana',
                            day: 'Giorno'
                        }}
                        locale={itLocale}
                        dayHeaderContent={(args) => args.text.charAt(0).toUpperCase() + (isMobile ? '' : args.text.slice(1))}
                        titleFormat={{ year: 'numeric', month: 'long' }}
                    />
                </div>
                {isMobile && (
                    <>
                        {masterTools}
                        <details className="legend-details">
                            <summary>Legenda</summary>
                            {legend}
                        </details>
                    </>
                )}
            </Box>

            {isMobile && !isBulkMode && (
                <Fab
                    variant="extended"
                    color="primary"
                    onClick={() => setIsBulkMode(true)}
                    sx={{
                        position: 'fixed',
                        right: 'calc(16px + env(safe-area-inset-right))',
                        bottom: 'calc(16px + env(safe-area-inset-bottom))',
                        borderRadius: '16px',
                        textTransform: 'none',
                        gap: 1
                    }}
                >
                    <LibraryAddCheckIcon />
                    Più giorni
                </Fab>
            )}

            <DayPanel
                open={isPanelOpen}
                date={panelDate}
                day={days[panelDate]}
                missing={panelDate >= today ? missingPlayers(players, events, panelDate) : []}
                ownType={ownEvent ? normalizeType(ownEvent.eventType) : null}
                session={sessionOn(panelDate)}
                isMaster={isMaster}
                isSaving={isSaving}
                isProcessingSession={isProcessingSession}
                onClose={() => setIsPanelOpen(false)}
                onSelect={handleSelectStatus}
                onRemove={() => changeAvailability([panelDate], null)}
                onSessionAction={(mode) => setSessionDialog(prev => ({ open: true, mode, id: prev.id + 1 }))}
                onAddToGoogleCalendar={() => handleAddToGoogleCalendar(sessionOn(panelDate))}
                onDownloadIcs={() => handleDownloadIcs(sessionOn(panelDate))}
            />

            {panelDate && (
                <SessionDialog
                    key={sessionDialog.id}
                    open={sessionDialog.open}
                    mode={sessionDialog.mode}
                    date={panelDate}
                    session={sessionOn(panelDate)}
                    onClose={closeSessionDialog}
                    onSubmit={handleSessionAction}
                />
            )}

            {members && (
                <PlayersDialog
                    open={isPlayersOpen}
                    signups={signups}
                    members={members}
                    ownId={user.uid}
                    onClose={() => setIsPlayersOpen(false)}
                    onChange={handleMembersChange}
                />
            )}

            {isBulkMode && (
                <Paper
                    elevation={8}
                    role="region"
                    aria-label="Selezione multipla"
                    sx={{
                        position: 'fixed',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        maxWidth: 560,
                        mx: 'auto',
                        p: 2,
                        pb: 'calc(16px + env(safe-area-inset-bottom))',
                        borderRadius: '28px 28px 0 0',
                        zIndex: 1000
                    }}
                >
                    <Box display="flex" alignItems="center" justifyContent="space-between" mb={1}>
                        <Typography fontWeight={500} aria-live="polite">
                            {selectedDates.length === 0
                                ? "Tocca i giorni da segnare"
                                : selectedDates.length === 1 ? "1 giorno selezionato" : `${selectedDates.length} giorni selezionati`}
                        </Typography>
                        <Button color="inherit" onClick={exitBulkMode} disabled={isSaving} sx={{ px: 2 }}>Annulla</Button>
                    </Box>
                    <StatusButtons
                        label="Risposta per i giorni selezionati"
                        onSelect={handleBulkSave}
                        disabled={isSaving || selectedDates.length === 0}
                    />
                </Paper>
            )}
        </div>
    );
};

export default Calendar;
