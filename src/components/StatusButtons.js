import React from "react";
import { Box, ToggleButton } from "@mui/material";
import { EVENT_TYPES } from "../firestoreService";
import { STATUS_COLORS } from "../constants";

// I tre pulsanti di risposta: un tap salva subito, senza conferma.
const StatusButtons = ({ value = null, onSelect, disabled, label }) => (
    <Box role="group" aria-label={label} display="grid" gridTemplateColumns="repeat(3, 1fr)" gap={1}>
        {EVENT_TYPES.map(type => {
            const { bg, text } = STATUS_COLORS[type];
            return (
                <ToggleButton
                    key={type}
                    value={type}
                    selected={value === type}
                    onClick={() => onSelect(type)}
                    disabled={disabled}
                    sx={{
                        minHeight: 48,
                        px: 0.5,
                        color: 'text.primary',
                        '&.Mui-selected, &.Mui-selected:hover, &.Mui-selected.Mui-disabled': { bgcolor: bg, color: text, borderColor: bg }
                    }}
                >
                    {type}
                </ToggleButton>
            );
        })}
    </Box>
);

export default StatusButtons;
