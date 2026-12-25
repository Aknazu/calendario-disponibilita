import React, { useState } from "react";
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import { DEFAULT_END_TIME, DEFAULT_START_TIME, formatDayTitle } from "../availability";

const MODES = {
    confirm: { title: "Confermare la sessione?", text: "Il gruppo riceverà subito un messaggio su Telegram.", action: "Conferma e avvisa" },
    edit: { title: "Modifica la sessione", text: "Il gruppo riceverà i nuovi dettagli su Telegram.", action: "Salva e avvisa" },
    remove: { title: "Annullare la sessione?", text: "Il gruppo riceverà subito un messaggio su Telegram.", action: "Annulla la sessione" },
    remind: { title: "Sollecitare chi manca?", text: "Il gruppo riceverà su Telegram i nomi di chi non ha risposto.", action: "Invia sollecito" }
};

// Seconda conferma per le azioni del Master che scrivono al gruppo.
// Va montato con una `key` diversa a ogni apertura: i campi ripartono dai valori salvati.
const SessionDialog = ({ open, mode, date, session, onClose, onSubmit }) => {
    const [startTime, setStartTime] = useState(session?.startTime || DEFAULT_START_TIME);
    const [endTime, setEndTime] = useState(session?.endTime || DEFAULT_END_TIME);
    const [note, setNote] = useState(session?.note || "");
    const { title, text, action } = MODES[mode];
    const hasFields = mode === "confirm" || mode === "edit";

    const handleSubmit = (event) => {
        event.preventDefault();
        onSubmit(hasFields ? { startTime, endTime, note: note.trim() } : null);
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="session-dialog-title">
            <form onSubmit={handleSubmit}>
                <DialogTitle id="session-dialog-title" sx={{ fontWeight: 500 }}>{title}</DialogTitle>
                <DialogContent>
                    <Typography color="text.secondary">{formatDayTitle(date)}. {text}</Typography>
                    {hasFields && (
                        <>
                            <Box display="flex" gap={1.5} mt={2.5}>
                                <TextField label="Inizio" type="time" required fullWidth value={startTime} onChange={e => setStartTime(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                                <TextField label="Fine" type="time" required fullWidth value={endTime} onChange={e => setEndTime(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                            </Box>
                            <TextField
                                label="Note (facoltative)"
                                placeholder="Es. da Marco, portare le schede"
                                multiline
                                fullWidth
                                value={note}
                                onChange={e => setNote(e.target.value)}
                                slotProps={{ htmlInput: { maxLength: 300 } }}
                                sx={{ mt: 2 }}
                            />
                        </>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button color="inherit" onClick={onClose} sx={{ px: 2 }}>Indietro</Button>
                    <Button type="submit" variant="contained" color={mode === "remove" ? "error" : "primary"} sx={{ px: 2, whiteSpace: "nowrap" }}>{action}</Button>
                </DialogActions>
            </form>
        </Dialog>
    );
};

export default SessionDialog;
