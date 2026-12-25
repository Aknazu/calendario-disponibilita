import React from "react";
import { Box, Button, ButtonBase, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import StarIcon from '@mui/icons-material/Star';
import { daysFromToday, formatDayTitle, formatSessionTime } from "../availability";

const relativeDay = (days) =>
    new Intl.RelativeTimeFormat('it', { numeric: 'auto' }).format(days, 'day');

const describe = (day) => {
    const { Disponibile = [], Forse = [], Assente = [] } = day || {};
    return [
        `${Disponibile.length} ${Disponibile.length === 1 ? "disponibile" : "disponibili"}`,
        Forse.length > 0 && `${Forse.length} forse`,
        Assente.length > 0 && `${Assente.length} ${Assente.length === 1 ? "assente" : "assenti"}`
    ].filter(Boolean).join(", ");
};

// Prossima sessione confermata: un tap apre il giorno
export const NextSession = ({ session, day, onOpen, onAddToGoogleCalendar, disabled }) => (
    <Paper
        elevation={0}
        sx={{ display: 'flex', alignItems: 'center', bgcolor: 'var(--session-bg)', color: 'text.primary', backgroundImage: 'none', mb: 1.5, overflow: 'hidden' }}
    >
        <ButtonBase
            onClick={() => onOpen(session.date)}
            disabled={disabled}
            sx={{ flexGrow: 1, justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, px: 2, py: 1.25 }}
        >
            <StarIcon sx={{ color: '#F4B400' }} />
            <span>
                <Typography component="span" display="block" fontWeight={500}>
                    Prossima sessione {relativeDay(daysFromToday(session.date))}
                </Typography>
                <Typography component="span" display="block" variant="body2">
                    {formatDayTitle(session.date)}, {formatSessionTime(session)}<br />{describe(day)}
                </Typography>
            </span>
        </ButtonBase>
        <Tooltip title="Aggiungi a Google Calendar">
            <IconButton onClick={() => onAddToGoogleCalendar(session)} aria-label="Aggiungi la prossima sessione a Google Calendar" sx={{ mr: 1 }}>
                <CalendarMonthIcon />
            </IconButton>
        </Tooltip>
    </Paper>
);

// Le date migliori ancora da confermare (solo per il Master)
export const BestDates = ({ dates, days, onOpen, disabled }) => (
    <Box component="section" aria-labelledby="best-dates-title" px={1}>
        <Typography id="best-dates-title" variant="subtitle2" component="h2" mb={1}>Migliori date</Typography>
        <Box display="flex" flexWrap="wrap" gap={1}>
            {dates.map(date => (
                <Button
                    key={date}
                    variant="outlined"
                    onClick={() => onOpen(date)}
                    disabled={disabled}
                    sx={{ flexDirection: 'column', alignItems: 'flex-start', borderRadius: '16px', px: 2, py: 1, flexGrow: { xs: 1, sm: 0 } }}
                >
                    {formatDayTitle(date)}
                    <Typography component="span" variant="body2" color="text.secondary">{describe(days[date])}</Typography>
                </Button>
            ))}
        </Box>
    </Box>
);
