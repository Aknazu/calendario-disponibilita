import React from "react";
import { Box, Button, Divider, Drawer, IconButton, Typography } from "@mui/material";
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import CampaignIcon from '@mui/icons-material/Campaign';
import CloseIcon from '@mui/icons-material/Close';
import EditIcon from '@mui/icons-material/Edit';
import EventIcon from '@mui/icons-material/Event';
import StarIcon from '@mui/icons-material/Star';
import { EVENT_TYPES } from "../firestoreService";
import { formatDayTitle, formatSessionTime } from "../availability";
import StatusButtons from "./StatusButtons";

// Pannello del giorno: chi c'è, la propria risposta e le azioni sulla sessione.
const DayPanel = ({
    open, date, day, missing, ownType, session, isMaster, isSaving, isProcessingSession,
    onClose, onSelect, onRemove, onSessionAction, onAddToGoogleCalendar, onDownloadIcs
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
                    maxHeight: "90dvh",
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
                        {session && (
                            <>
                                <Typography variant="body2" display="flex" alignItems="center" gap={0.5}>
                                    <StarIcon sx={{ color: '#F4B400', fontSize: '1.1rem' }} />
                                    Sessione confermata, {formatSessionTime(session)}
                                </Typography>
                                {session.note && (
                                    <Typography variant="body2" mt={0.5} sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{session.note}</Typography>
                                )}
                            </>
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

                {session && (
                    <Box display="grid" gridTemplateColumns="1fr 1fr" gap={1} mt={2}>
                        <Button variant="outlined" onClick={onAddToGoogleCalendar} startIcon={<CalendarMonthIcon />} sx={{ px: 1 }}>
                            Google Calendar
                        </Button>
                        <Button variant="outlined" onClick={onDownloadIcs} startIcon={<EventIcon />} sx={{ px: 1 }}>
                            iPhone e altri
                        </Button>
                    </Box>
                )}

                {isMaster && (
                    <>
                        <Divider sx={{ my: 2 }} />
                        <Box display="flex" flexDirection="column" gap={1}>
                            {session ? (
                                <>
                                    <Button variant="outlined" onClick={() => onSessionAction("edit")} disabled={isProcessingSession} startIcon={<EditIcon />}>
                                        Modifica orario e note
                                    </Button>
                                    <Button color="error" onClick={() => onSessionAction("remove")} disabled={isProcessingSession}>
                                        Annulla la sessione
                                    </Button>
                                </>
                            ) : (
                                <Button variant="contained" onClick={() => onSessionAction("confirm")} disabled={isProcessingSession} startIcon={<StarIcon />}>
                                    Conferma la sessione
                                </Button>
                            )}
                            {missing.length > 0 && (
                                <Button onClick={() => onSessionAction("remind")} disabled={isProcessingSession} startIcon={<CampaignIcon />}>
                                    Sollecita chi manca
                                </Button>
                            )}
                        </Box>
                    </>
                )}
            </Box>
        )}
    </Drawer>
);

export default DayPanel;
