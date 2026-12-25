import React, { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, List, ListItem, ListItemText, Switch, Typography } from "@mui/material";

// Chi può entrare nel calendario (solo per il Master). Il Master è sempre dentro.
const PlayersDialog = ({ open, signups, members, ownId, onClose, onChange }) => {
    const [isSaving, setIsSaving] = useState(false);
    const pending = signups.filter(({ id }) => !members.has(id));
    const byName = [...signups].sort((a, b) => a.nickname.localeCompare(b.nickname, 'it'));

    const change = async (ids, isMember) => {
        setIsSaving(true);
        await onChange(ids, isMember);
        setIsSaving(false);
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="players-title">
            <DialogTitle id="players-title" sx={{ fontWeight: 500 }}>Giocatori</DialogTitle>
            <DialogContent>
                <Typography color="text.secondary">
                    Solo chi è attivo vede il calendario e può rispondere. Se non riconosci un nome, lascialo spento.
                </Typography>
                <List disablePadding sx={{ mt: 1 }}>
                    {byName.map(({ id, nickname }) => (
                        <ListItem
                            key={id}
                            disableGutters
                            secondaryAction={
                                <Switch
                                    edge="end"
                                    checked={members.has(id)}
                                    disabled={isSaving || id === ownId}
                                    onChange={(event) => change([id], event.target.checked)}
                                    slotProps={{ input: { "aria-label": nickname } }}
                                />
                            }
                        >
                            <ListItemText primary={nickname} secondary={members.has(id) ? null : "In attesa"} sx={{ overflowWrap: "anywhere", pr: 2 }} />
                        </ListItem>
                    ))}
                </List>
            </DialogContent>
            <DialogActions>
                {pending.length > 1 && (
                    <Button onClick={() => change(pending.map(p => p.id), true)} disabled={isSaving}>
                        Approva tutti ({pending.length})
                    </Button>
                )}
                <Button variant="contained" onClick={onClose}>Fine</Button>
            </DialogActions>
        </Dialog>
    );
};

export default PlayersDialog;
