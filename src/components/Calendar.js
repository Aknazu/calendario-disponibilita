import React, { useState, useEffect, useCallback, useMemo } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import {
    subscribeToEvents,
    subscribeToPlayers,
    subscribeToSessionDays,
    saveAvailability,
    removeAvailability,
    countAvailableOnDate,
    setSessionDay,
    EVENT_TYPES
} from "../firestoreService";
import { sendTelegramGroupMessage, sendTelegramFivePlayersMessage, sendTelegramStatusChangeMessage } from "../telegramService";
import {
    FULL_PARTY_SIZE,
    bestDates,
    buildGoogleCalendarUrl,
    dayIndicator,
    formatDayTitle,
    formatItalianDate,
    groupByDay,
    mergeEvents,
    missingPlayers,
    nextSession,
    normalizeType,
    notificationFor,
    toDateStr
} from "../availability";
import { STATUS_COLORS } from "../constants";
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Typography, useMediaQuery } from "@mui/material";
import LibraryAddCheckIcon from '@mui/icons-material/LibraryAddCheck';
import itLocale from '@fullcalendar/core/locales/it';
import { useSwipeable } from 'react-swipeable';
import DayPanel from "./DayPanel";
import { BestDates, NextSession } from "./SessionOverview";
import StatusButtons from "./StatusButtons";

const DESKTOP_TOOLBAR = { left: 'prev,next', center: 'title', right: 'today,dayGridMonth,dayGridWeek,dayGridDay' };
// Su mobile una riga sola: il dettaglio del giorno è nel pannello, le altre viste non servono
const MOBILE_TOOLBAR = { left: 'prev', center: 'title', right: 'today,next' };

// Riassunto del giorno per le celle strette: un pallino a testa e i disponibili sul totale delle risposte
const renderDaySummary = ({ event }) => {
    const { day } = event.extendedProps;
    const answers = EVENT_TYPES.flatMap(type => day[type].map(() => type));
    const label = EVENT_TYPES.filter(type => day[type].length > 0).map(type => `${type}: ${day[type].length}`).join(", ");
    return (
        <span className="day-summary-content" role="img" aria-label={label}>
            <span className="day-summary-count">{day.Disponibile.length}/{answers.length}</span>
            <span className="day-summary-dots">
                {answers.map((type, index) => <span key={index} className={`status-dot status-dot-${type}`} />)}
            </span>
        </span>
    );
};

const Calendar = ({ user, showMessage, isMaster }) => {
    const [today] = useState(() => toDateStr(new Date()));
    const [visibleEvents, setVisibleEvents] = useState([]);
    // Da oggi in poi, qualunque mese si stia guardando: servono a prossima sessione e migliori date
    const [upcomingEvents, setUpcomingEvents] = useState([]);
    const [players, setPlayers] = useState([]);
    const [sessionDays, setSessionDays] = useState([]);
    const [visibleRange, setVisibleRange] = useState(null);
    // La data resta valorizzata anche a pannello chiuso: serve durante l'animazione di chiusura
    const [panelDate, setPanelDate] = useState(null);
    const [isPanelOpen, setIsPanelOpen] = useState(false);
    const [isBulkMode, setIsBulkMode] = useState(false);
    const [selectedDates, setSelectedDates] = useState([]);
    const [isConfirmingSession, setIsConfirmingSession] = useState(false);
    // Fissata all'apertura della conferma: il testo non deve cambiare mentre si chiude
    const [isRemovingSession, setIsRemovingSession] = useState(false);
    const [isProcessingSession, setIsProcessingSession] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const calendarRef = React.useRef(null);
    const [swipeOffset, setSwipeOffset] = useState(0);
    const [isAnimating, setIsAnimating] = useState(false);
    const isMobile = useMediaQuery(theme => theme.breakpoints.down('sm'), { noSsr: true });

    // I nomi vengono dai profili. Quello salvato nei vecchi eventi vale solo se il profilo non c'è.
    const nicknames = useMemo(() => new Map(players.map(p => [p.id, p.nickname])), [players]);
    const events = useMemo(() => mergeEvents(visibleEvents, upcomingEvents).map(event => ({
        ...event,
        nickname: nicknames.get(event.userId) || event.nickname || "Sconosciuto"
    })), [visibleEvents, upcomingEvents, nicknames]);
    const ownNickname = nicknames.get(user.uid) || user.nickname;

    const days = useMemo(() => groupByDay(events), [events]);
    const nextSessionDate = nextSession(sessionDays, today);
    const suggestedDates = isMaster ? bestDates(days, sessionDays, today) : [];

    const calendarEvents = useMemo(() => {
        if (isMobile) {
            return Object.entries(days).map(([date, day]) => ({
                id: date,
                start: date,
                day,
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
    }, [events, days, isMobile]);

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
        const unsubscribePlayers = subscribeToPlayers(
            setPlayers,
            () => showMessage("Impossibile caricare i giocatori.", "error")
        );
        return () => {
            unsubscribeEvents();
            unsubscribePlayers();
        };
    }, [user, today, showMessage]);

    useEffect(() => {
        if (!user) return;
        const unsubscribe = subscribeToSessionDays(
            setSessionDays,
            () => showMessage("Impossibile caricare i giorni sessione.", "error")
        );
        return () => unsubscribe();
    }, [user, showMessage]);

    const ownEvent = events.find(event => event.date === panelDate && event.userId === user.uid);

    const exitBulkMode = () => {
        setIsBulkMode(false);
        setSelectedDates([]);
    };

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

    const handleSessionConfirmed = async () => {
        const dateStr = panelDate;
        setIsConfirmingSession(false);
        setIsProcessingSession(true);
        try {
            await setSessionDay(dateStr, !isRemovingSession);
            if (!isRemovingSession) {
                showMessage("Giorno sessione impostato! Invio notifica...", "info");

                const day = days[dateStr];
                const telegramSent = await sendTelegramGroupMessage(
                    formatItalianDate(dateStr),
                    ownNickname,
                    day ? [...day.Disponibile, ...day.Forse] : [],
                    buildGoogleCalendarUrl(dateStr)
                );

                if (telegramSent) {
                    showMessage("Giorno sessione confermato! Notifica Telegram inviata nel gruppo.", "success");
                } else {
                    showMessage("Giorno sessione impostato.", "success");
                }
            } else {
                showMessage("Giorno sessione rimosso.", "info");
            }
        } catch (error) {
            console.error("handleSessionConfirmed error:", error);
            showMessage("Errore nell'impostare il giorno sessione.", "error");
        } finally {
            setIsProcessingSession(false);
        }
    };

    // Invia le notifiche Telegram dovute a un cambio di risposta già salvato
    const notifyChange = async (dateStr, previousType, newType, before) => {
        const change = { previousType, newType, before, isSession: sessionDays.includes(dateStr) };
        const formattedDate = formatItalianDate(dateStr);

        if (newType === "Disponibile") {
            const { count, userIds } = await countAvailableOnDate(dateStr);
            if (notificationFor({ ...change, after: count }) === "five_players") {
                const sent = await sendTelegramFivePlayersMessage(
                    formattedDate,
                    userIds.map(id => nicknames.get(id) || "Sconosciuto")
                );
                showMessage(
                    `Raggiunti ${FULL_PARTY_SIZE} giocatori per ${formattedDate}.${sent ? " Notifica Telegram inviata!" : ""}`,
                    "success"
                );
            }
        } else if (notificationFor(change) === "status_change") {
            await sendTelegramStatusChangeMessage(formattedDate, ownNickname, newType || "Cancellata");
        }
    };

    // Salva (o rimuove, con newType null) la risposta e poi notifica.
    // Restituisce true se il salvataggio è andato a buon fine.
    const changeAvailability = async (dates, newType) => {
        setIsSaving(true);
        let before, previousTypes;
        try {
            // Conteggi PRIMA della modifica, letti da Firestore: le date selezionate
            // possono stare fuori dal mese visibile
            before = await Promise.all(dates.map(countAvailableOnDate));
            if (newType) {
                previousTypes = await saveAvailability(user.uid, dates, newType);
            } else {
                await removeAvailability(user.uid, ownEvent.date);
                previousTypes = new Map([[ownEvent.date, ownEvent.eventType]]);
            }
        } catch (error) {
            console.error("changeAvailability error:", error);
            showMessage("Risposta non salvata. Controlla la connessione e riprova.", "error");
            return false;
        } finally {
            setIsSaving(false);
        }

        // La risposta è salvata: un errore da qui in poi riguarda solo le notifiche
        try {
            for (const [index, dateStr] of dates.entries()) {
                await notifyChange(dateStr, previousTypes.get(dateStr), newType, before[index].count);
            }
        } catch (error) {
            console.error("notifyChange error:", error);
        }
        return true;
    };

    const handleSelectStatus = (type) => {
        if (ownEvent?.eventType !== type) changeAvailability([panelDate], type);
    };

    const handleBulkSave = async (type) => {
        const count = selectedDates.length;
        const saved = await changeAvailability(selectedDates, type);
        if (!saved) return;
        exitBulkMode();
        showMessage(`${type}: ${count === 1 ? "1 giorno salvato" : `${count} giorni salvati`}.`, "success");
    };

    const handleAddToGoogleCalendar = (dateStr) => {
        window.open(buildGoogleCalendarUrl(dateStr), '_blank', 'noopener,noreferrer');
    };

    const handlers = useSwipeable({
        onSwiping: (eventData) => {
            // Muovi il calendario con il dito, solo in orizzontale
            if (eventData.dir === "Left" || eventData.dir === "Right") {
                setSwipeOffset(eventData.deltaX);
            }
        },
        onSwipedLeft: () => {
            setSwipeOffset(-window.innerWidth * 0.3); // "Scivola un po' oltre"
            setIsAnimating(true);
            setTimeout(() => {
                if (calendarRef.current) calendarRef.current.getApi().next();
                setSwipeOffset(50); // Mettilo "fuori" a destra per ricomparire
                requestAnimationFrame(() => {
                    setSwipeOffset(0); // Scivola indietro dolcemente
                    setTimeout(() => setIsAnimating(false), 300);
                });
            }, 150);
        },
        onSwipedRight: () => {
            setSwipeOffset(window.innerWidth * 0.3);
            setIsAnimating(true);
            setTimeout(() => {
                if (calendarRef.current) calendarRef.current.getApi().prev();
                setSwipeOffset(-50);
                requestAnimationFrame(() => {
                    setSwipeOffset(0);
                    setTimeout(() => setIsAnimating(false), 300);
                });
            }, 150);
        },
        // Rete di sicurezza: se il gesto finisce senza che scatti nessun onSwiped*
        // il calendario resterebbe spostato di lato.
        onTouchEndOrOnMouseUp: () => {
            if (!isAnimating) setSwipeOffset(0);
        },
        onSwipedUp: () => setSwipeOffset(0),
        onSwipedDown: () => setSwipeOffset(0),
        preventScrollOnSwipe: false,
        trackMouse: false
    });

    // react-swipeable non gestisce il touchcancel (tipico su mobile quando il browser
    // prende il controllo per lo scroll verticale): senza questo reset il calendario
    // resta storto finché non si fa un altro swipe.
    const handleTouchCancel = () => {
        if (!isAnimating) setSwipeOffset(0);
    };

    return (
        <div {...handlers} onTouchCancel={handleTouchCancel} style={{ overflow: "hidden" }}>
            {/* Su mobile legenda e selezione multipla stanno sotto il calendario */}
            <Box display="flex" flexDirection="column" sx={{ pb: isBulkMode ? 20 : 2 }}>
                {nextSessionDate && (
                    <NextSession
                        date={nextSessionDate}
                        day={days[nextSessionDate]}
                        onOpen={openDay}
                        onAddToGoogleCalendar={handleAddToGoogleCalendar}
                        disabled={isBulkMode}
                    />
                )}
                {suggestedDates.length > 0 && (
                    <Box sx={{ order: { xs: 1, sm: 0 }, mt: { xs: 2, sm: 0 }, mb: { sm: 1 } }}>
                        <BestDates dates={suggestedDates} days={days} onOpen={openDay} disabled={isBulkMode} />
                    </Box>
                )}
                <Box
                    display="flex"
                    flexWrap="wrap"
                    alignItems="center"
                    justifyContent="space-between"
                    gap={2}
                    sx={{ order: { xs: 1, sm: 0 }, my: { xs: 2, sm: 1 }, px: 1 }}
                >
                    <Box component="ul" className="legend">
                        {EVENT_TYPES.map(type => (
                            <li key={type}><span className={`status-dot status-dot-${type}`} aria-hidden="true" />{type}</li>
                        ))}
                        <li><span className="legend-crown" aria-hidden="true">👑</span>Almeno 4 disponibili</li>
                        <li><span className="legend-crown legend-crown-silver" aria-hidden="true">👑</span>Almeno 4 con i forse</li>
                        <li><span className="legend-session" aria-hidden="true" />Sessione</li>
                    </Box>
                    <Button
                        variant="contained"
                        startIcon={<LibraryAddCheckIcon />}
                        onClick={() => setIsBulkMode(true)}
                        disabled={isBulkMode}
                        sx={{ width: { xs: '100%', sm: 'auto' } }}
                    >
                        Seleziona più giorni
                    </Button>
                </Box>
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
                        dayHeaderContent={(args) => args.text.charAt(0).toUpperCase() + args.text.slice(1)}
                        titleFormat={{ year: 'numeric', month: 'long' }}
                    />
                </div>
            </Box>

            <DayPanel
                open={isPanelOpen}
                date={panelDate}
                day={days[panelDate]}
                missing={panelDate >= today ? missingPlayers(players, events, panelDate) : []}
                ownType={ownEvent ? normalizeType(ownEvent.eventType) : null}
                isSession={sessionDays.includes(panelDate)}
                isMaster={isMaster}
                isSaving={isSaving}
                isProcessingSession={isProcessingSession}
                onClose={() => setIsPanelOpen(false)}
                onSelect={handleSelectStatus}
                onRemove={() => changeAvailability([panelDate], null)}
                onToggleSession={() => {
                    setIsRemovingSession(sessionDays.includes(panelDate));
                    setIsConfirmingSession(true);
                }}
                onAddToGoogleCalendar={() => handleAddToGoogleCalendar(panelDate)}
            />

            {panelDate && (
                <Dialog open={isConfirmingSession} onClose={() => setIsConfirmingSession(false)} aria-labelledby="confirm-session-title">
                    <DialogTitle id="confirm-session-title" sx={{ fontWeight: 500 }}>
                        {isRemovingSession ? "Rimuovere la sessione?" : "Confermare la sessione?"}
                    </DialogTitle>
                    <DialogContent>
                        <Typography color="text.secondary">
                            {formatDayTitle(panelDate)}. {isRemovingSession
                                ? "Il gruppo non riceve nessun avviso: ricordati di scriverlo tu."
                                : "Il gruppo riceverà subito un messaggio su Telegram."}
                        </Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button color="inherit" onClick={() => setIsConfirmingSession(false)}>Annulla</Button>
                        <Button variant="contained" color="warning" onClick={handleSessionConfirmed}>
                            {isRemovingSession ? "Rimuovi" : "Conferma e avvisa"}
                        </Button>
                    </DialogActions>
                </Dialog>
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
