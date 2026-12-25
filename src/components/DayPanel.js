import React from "react";
import { Box, Button, Divider, Drawer, IconButton, Typography } from "@mui/material";
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import CloseIcon from '@mui/icons-material/Close';
import StarIcon from '@mui/icons-material/Star';
import { EVENT_TYPES } from "../firestoreService";
import { formatDayTitle } from "../availability";
import StatusButtons from "./StatusButtons";

// Pannello del giorno: chi c'è, la propria risposta e le azioni sulla sessione.
const DayPanel = ({
    open, date, day, missing, ownType, isSession, isMaster, isSaving, isProcessingSession,
    onClose, onSelect, onRemove, onToggleSession, onAddToGoogleCalendar
}) => (
    <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        slotProps={{
            paper: {
                role: "dialog",
                "aria-labelledby": "day-panel-title",
                sx: {
                    maxWidth: 560,
                    maxHeight: "90vh",
                    mx: "auto",
                    borderRadius: "28px 28px 0 0",
                    backgroundImage: "none"
                }
            }
        }}
    >
        {date && (
            <Box sx={{ p: 3, pb: "calc(24px + env(safe-area-inset-bottom))" }}>
                <Box display="flex" alignItems="flex-start" justifyContent="space-between" gap={2}>
                    <Box>
                        <Typography id="day-panel-title" variant="h6" component="h2" fontWeight={500}>
                            {formatDayTitle(date)}
                        </Typography>
                        {isSession && (
                            <Typography variant="body2" display="flex" alignItems="center" gap={0.5}>
                                <StarIcon sx={{ color: '#F4B400', fontSize: '1.1rem' }} />
                                Sessione confermata
                            </Typography>
                        )}
                    </Box>
                    <IconButton onClick={onClose} aria-label="Chiudi" edge="end" sx={{ mt: -0.5 }}>
                        <CloseIcon />
                    </IconButton>
                </Box>

                <Box my={2}>
                    {day ? EVENT_TYPES.filter(type => day[type].length > 0).map(type => (
                        <Box key={type} display="flex" gap={1.5} py={0.5}>
                            <Typography component="span" sx={{ minWidth: 112, fontWeight: 500 }}>
                                <span className={`status-dot status-dot-${type}`} aria-hidden="true" />
                                {type} {day[type].length}
                            </Typography>
                            <Typography component="span" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                                {day[type].join(", ")}
                            </Typography>
                        </Box>
                    )) : (
                        <Typography color="text.secondary">Nessuno ha ancora risposto. Inizia tu.</Typography>
                    )}
                    {day && missing.length > 0 && (
                        <Typography variant="body2" color="text.secondary" mt={1} sx={{ overflowWrap: "anywhere" }}>
                            {missing.length === 1 ? "Manca la risposta di" : `Mancano ${missing.length} risposte:`} {missing.join(", ")}
                        </Typography>
                    )}
                </Box>

                <Typography variant="subtitle2" component="h3" mb={1}>La tua risposta</Typography>
                <StatusButtons label="La tua risposta" value={ownType} onSelect={onSelect} disabled={isSaving} />
                {ownType && (
                    <Button onClick={onRemove} color="inherit" disabled={isSaving} fullWidth sx={{ mt: 1 }}>
                        Rimuovi la mia risposta
                    </Button>
                )}

                {isSession && (
                    <Button
                        variant="outlined"
                        fullWidth
                        onClick={onAddToGoogleCalendar}
                        startIcon={<CalendarMonthIcon />}
                        sx={{ mt: 2 }}
                    >
                        Aggiungi a Google Calendar
                    </Button>
                )}

                {isMaster && (
                    <>
                        <Divider sx={{ my: 2 }} />
                        <Button
                            variant={isSession ? "outlined" : "contained"}
                            color="warning"
                            fullWidth
                            onClick={onToggleSession}
                            disabled={isProcessingSession}
                            startIcon={<StarIcon />}
                        >
                            {isSession ? "Rimuovi giorno sessione" : "Imposta giorno sessione"}
                        </Button>
                    </>
                )}
            </Box>
        )}
    </Drawer>
);

export default DayPanel;
