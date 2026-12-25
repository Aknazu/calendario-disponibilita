import React, { useState, useEffect, useCallback } from "react";
import Calendar from "./components/Calendar";
import Auth from "./components/Auth";
import { CssBaseline, ThemeProvider, Container, Typography, AppBar, Toolbar, Button, IconButton, Dialog, DialogActions, DialogContent, DialogTitle, Box, TextField, Snackbar, Alert, Menu, MenuItem, ListItemIcon, ListItemText, Divider, CircularProgress, Tooltip, Avatar, useMediaQuery } from "@mui/material";
import LogoutIcon from '@mui/icons-material/Logout';
import StarIcon from '@mui/icons-material/Star';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import EditIcon from '@mui/icons-material/Edit';
import { auth } from "./firebaseConfig";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { getUserProfile, isNicknameTaken, isSynced, isUserMaster, saveUserProfile, subscribeToOwnMembership } from "./firestoreService";
import { lightTheme, darkTheme } from './theme';
import { NICKNAME_MAX_LENGTH, PENDING_NICKNAME_KEY } from './constants';

const Notice = ({ title, text, children }) => (
    <Box display="flex" flexDirection="column" alignItems="center" textAlign="center" gap={2} pt={10} px={3}>
        <Typography variant="h5" component="h2" fontWeight={500}>{title}</Typography>
        <Typography color="text.secondary" maxWidth={420}>{text}</Typography>
        {children}
    </Box>
);

function App() {
    // undefined = sessione non ancora verificata, null = nessun utente collegato
    const [user, setUser] = useState(undefined);
    const [nickname, setNickname] = useState("");
    const [showNicknameDialog, setShowNicknameDialog] = useState(false);
    const [isSavingNickname, setIsSavingNickname] = useState(false);
    const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "info" });
    const [showLogoutDialog, setShowLogoutDialog] = useState(false);
    // Finché l'utente non sceglie un tema si segue quello del sistema. La vecchia chiave
    // "darkMode" veniva scritta anche senza una scelta: solo "true" è affidabile.
    const [themeChoice, setThemeChoice] = useState(() =>
        localStorage.getItem("theme") || (localStorage.getItem("darkMode") === "true" ? "dark" : null)
    );
    const systemPrefersDark = useMediaQuery("(prefers-color-scheme: dark)", { noSsr: true });
    const darkMode = themeChoice ? themeChoice === "dark" : systemPrefersDark;

    const toggleTheme = () => {
        const next = darkMode ? "light" : "dark";
        localStorage.setItem("theme", next);
        setThemeChoice(next);
    };

    // Master Mode: assegnata lato server tramite la collection "masters" in Firestore
    const [isMaster, setIsMaster] = useState(false);
    // Approvazione del Master: undefined = non ancora nota
    const [isMember, setIsMember] = useState(undefined);
    const [loadFailed, setLoadFailed] = useState(false);

    // Identità stabile: Calendar la usa come dipendenza delle sottoscrizioni realtime
    const showMessage = useCallback((message, severity = "info") => {
        // La chiave nuova fa ripartire il timer: senza, un avviso eredita quello del precedente
        setSnackbar(prev => ({ open: true, message, severity, key: (prev.key || 0) + 1 }));
    }, []);

    const handleCloseSnackbar = (event, reason) => {
        if (reason === 'clickaway') return;
        setSnackbar((prev) => ({ ...prev, open: false }));
    };

    useEffect(() => {
        const loadProfile = async (currentUser) => {
            setLoadFailed(false);
            setIsMember(undefined);
            if (!currentUser) {
                setUser(null);
                setIsMaster(false);
                return;
            }

            const [profile, master] = await Promise.all([
                getUserProfile(currentUser.uid),
                isUserMaster(currentUser.uid)
            ]);
            let savedNickname = profile?.nickname;

            // Primo accesso: il nickname scelto in fase di registrazione viaggia
            // via sessionStorage. Il profilo Firestore viene scritto solo qui,
            // così non ci sono due scritture in gara sullo stesso documento.
            if (!savedNickname) {
                const pendingNickname = sessionStorage.getItem(PENDING_NICKNAME_KEY);
                sessionStorage.removeItem(PENDING_NICKNAME_KEY);
                if (pendingNickname && !(await isNicknameTaken(pendingNickname, currentUser.uid))) {
                    savedNickname = pendingNickname;
                }
            }

            // Si scrive solo se serve: profilo nuovo o vecchia email da togliere.
            // Senza await: con la rete assente resterebbe in attesa per sempre.
            if (savedNickname && (!profile?.nickname || profile.email !== undefined)) {
                saveUserProfile(currentUser.uid, savedNickname)
                    .catch(error => console.error("saveUserProfile error:", error));
            }
            if (!savedNickname) {
                setNickname("");
                setShowNicknameDialog(true);
            }
            setIsMaster(master);
            setUser({ ...currentUser, nickname: savedNickname || "Anonimo" });
        };

        const unsubscribe = onAuthStateChanged(auth, (currentUser) =>
            loadProfile(currentUser).catch((error) => {
                console.error("loadProfile error:", error);
                setLoadFailed(true);
            })
        );

        return () => unsubscribe();
    }, []);

    const userId = user?.uid;
    useEffect(() => {
        if (!userId) return;
        return subscribeToOwnMembership(userId, setIsMember);
    }, [userId]);

    useEffect(() => {
        document.body.classList.toggle('dark-mode', darkMode);
        // Stessi colori dello script in index.html
        document.documentElement.style.backgroundColor = darkMode ? "#131314" : "";
        document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
        document.querySelector('meta[name="theme-color"]').content = darkMode ? "#131314" : "#f8fafd";
    }, [darkMode]);

    const handleLogout = async () => {
        await signOut(auth);
        setShowLogoutDialog(false);
        showMessage("Logout effettuato con successo", "success");
    };

    const handleNicknameUpdate = async () => {
        const trimmedNickname = nickname.trim();

        if (!trimmedNickname) {
            showMessage("Il nickname è obbligatorio.", "warning");
            return;
        }
        if (trimmedNickname.length > NICKNAME_MAX_LENGTH) {
            showMessage(`Il nickname non può superare i ${NICKNAME_MAX_LENGTH} caratteri.`, "warning");
            return;
        }
        if (trimmedNickname.toLowerCase() === "anonimo") {
            showMessage("Scegli un nickname diverso da \"Anonimo\".", "warning");
            return;
        }

        setIsSavingNickname(true);
        try {
            const isTaken = await isNicknameTaken(trimmedNickname, user.uid);
            if (isTaken) {
                showMessage("Questo nickname è già in uso da un'altra persona.", "error");
                return;
            }

            const synced = await isSynced(saveUserProfile(user.uid, trimmedNickname));
            setUser((prevUser) => ({ ...prevUser, nickname: trimmedNickname }));
            setNickname(trimmedNickname);
            setShowNicknameDialog(false);
            showMessage(
                synced ? "Nickname aggiornato con successo!" : "Sei offline: il nickname si aggiorna appena torna la rete.",
                synced ? "success" : "warning"
            );
        } catch (error) {
            console.error("handleNicknameUpdate error:", error);
            showMessage("Errore nell'aggiornamento del nickname. Riprova.", "error");
        } finally {
            setIsSavingNickname(false);
        }
    };

    const [menuAnchorEl, setMenuAnchorEl] = useState(null);

    const handleMenuOpen = (event) => {
        setMenuAnchorEl(event.currentTarget);
    };

    const handleMenuClose = () => {
        setMenuAnchorEl(null);
    };

    return (
        <ThemeProvider theme={darkMode ? darkTheme : lightTheme}>
            <CssBaseline />
            <Box>
                <AppBar position="static" elevation={0}>
                    <Toolbar sx={{ justifyContent: "space-between", gap: 1 }}>
                        <Box display="flex" alignItems="center" gap={1.5} minWidth={0}>
                            <img
                                src={import.meta.env.BASE_URL + 'logo192.png'}
                                alt="Logo"
                                style={{ width: 40, height: 40, borderRadius: 10, boxShadow: "0px 1px 4px rgba(0,0,0,0.2)" }}
                            />
                            <Typography variant="h6" noWrap sx={{ fontSize: { xs: '1.1rem', sm: '1.25rem' }, fontWeight: 500 }}>
                                Calendario Disponibilità
                            </Typography>
                        </Box>
                        {user ? (
                            <Box display="flex" alignItems="center" flexWrap="nowrap" justifyContent="flex-end" gap={1}>
                                {isMaster && (
                                    <Tooltip title="Master Mode Attiva">
                                        <Box display="flex" alignItems="center" bgcolor="#FFF8E1" borderRadius="50%" p={0.5} sx={{ mr: 0.5, cursor: "help", boxShadow: "0px 1px 3px rgba(0,0,0,0.15)" }}>
                                            <StarIcon sx={{ color: '#F4B400', fontSize: '1.2rem' }} />
                                        </Box>
                                    </Tooltip>
                                )}
                                <IconButton onClick={handleMenuOpen} edge="end" aria-label="Menu profilo" sx={{ ml: 0.5, p: 0.5 }}>
                                    <Avatar sx={{ width: 34, height: 34, bgcolor: darkMode ? "primary.main" : "primary.container", color: darkMode ? "primary.container" : "primary.main", fontSize: "0.95rem", fontWeight: 600 }}>
                                        {(user.nickname || "?").charAt(0).toUpperCase()}
                                    </Avatar>
                                </IconButton>

                                <Menu
                                    anchorEl={menuAnchorEl}
                                    open={Boolean(menuAnchorEl)}
                                    onClose={handleMenuClose}
                                    PaperProps={{
                                        elevation: 3,
                                        sx: { overflow: 'visible', mt: 1.5, minWidth: 200 }
                                    }}
                                    transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                                    anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                                >
                                    <MenuItem onClick={() => {
                                        setNickname(user.nickname === "Anonimo" ? "" : user.nickname);
                                        setShowNicknameDialog(true);
                                        handleMenuClose();
                                    }}>
                                        <ListItemIcon>
                                            <EditIcon fontSize="small" />
                                        </ListItemIcon>
                                        <ListItemText>
                                            <Typography variant="body1" sx={{ fontWeight: "bold" }}>
                                                {user.nickname} (Modifica)
                                            </Typography>
                                        </ListItemText>
                                    </MenuItem>
                                    <Divider />
                                    <MenuItem onClick={() => {
                                        toggleTheme();
                                        handleMenuClose();
                                    }}>
                                        <ListItemIcon>
                                            {darkMode ? <Brightness7Icon fontSize="small" /> : <Brightness4Icon fontSize="small" />}
                                        </ListItemIcon>
                                        <ListItemText>
                                            {darkMode ? "Tema Chiaro" : "Tema Scuro"}
                                        </ListItemText>
                                    </MenuItem>

                                    {isMaster && (
                                        <MenuItem disableRipple sx={{ cursor: 'default', '&:hover': { backgroundColor: 'transparent' } }}>
                                            <ListItemIcon>
                                                <Box display="flex" alignItems="center" bgcolor="#FFF8E1" borderRadius="50%" p={0.5}>
                                                    <StarIcon sx={{ color: '#F4B400', fontSize: '1rem' }} />
                                                </Box>
                                            </ListItemIcon>
                                            <ListItemText sx={{ color: "text.primary" }}>Master Mode Attiva</ListItemText>
                                        </MenuItem>
                                    )}
                                    <Divider />
                                    <MenuItem onClick={() => {
                                        setShowLogoutDialog(true);
                                        handleMenuClose();
                                    }}>
                                        <ListItemIcon>
                                            <LogoutIcon color="error" fontSize="small" />
                                        </ListItemIcon>
                                        <ListItemText sx={{ color: 'error.main' }}>
                                            Logout
                                        </ListItemText>
                                    </MenuItem>
                                </Menu>
                            </Box>
                        ) : null}
                    </Toolbar>
                </AppBar>
            </Box>
            <Container maxWidth="xl" sx={{ p: { xs: 0.5, sm: 2 }, pt: { xs: 0.5, sm: 0.5 } }}>
                {loadFailed ? (
                    <Notice title="Connessione assente" text="Non riesco a caricare il tuo profilo. Controlla la rete e riprova.">
                        <Button variant="contained" onClick={() => window.location.reload()}>Riprova</Button>
                    </Notice>
                ) : user === null ? (
                    <Auth showMessage={showMessage} />
                ) : user && (isMaster || isMember) ? (
                    <Calendar user={user} showMessage={showMessage} isMaster={isMaster} />
                ) : user && isMember === false ? (
                    <Notice title="Manca l'approvazione del Master" text="Il tuo account è pronto. Appena il Master ti approva, il calendario si apre qui da solo." />
                ) : (
                    <Box display="flex" justifyContent="center" pt={12}>
                        <CircularProgress aria-label="Caricamento" />
                    </Box>
                )}
            </Container>
            <Dialog
                open={showNicknameDialog}
                onClose={() => !isSavingNickname && user && user.nickname !== "Anonimo" && setShowNicknameDialog(false)}
                PaperProps={{ sx: { width: "100%", maxWidth: 400 } }}
            >
                <DialogTitle sx={{ fontWeight: 500 }}>Imposta il tuo Nickname</DialogTitle>
                <DialogContent>
                    <TextField
                        label="Nickname"
                        variant="outlined"
                        fullWidth
                        margin="normal"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        disabled={isSavingNickname}
                        inputProps={{ maxLength: NICKNAME_MAX_LENGTH }}
                        helperText={`Massimo ${NICKNAME_MAX_LENGTH} caratteri`}
                    />
                </DialogContent>
                <DialogActions>
                    {user && user.nickname !== "Anonimo" && (
                        <Button onClick={() => setShowNicknameDialog(false)} color="inherit" disabled={isSavingNickname}>
                            Annulla
                        </Button>
                    )}
                    <Button onClick={handleNicknameUpdate} color="primary" variant="contained" disabled={isSavingNickname}>
                        {isSavingNickname ? <CircularProgress size={20} sx={{ mr: 1, color: "white" }} /> : null}
                        {isSavingNickname ? "Salvataggio..." : "Salva"}
                    </Button>
                </DialogActions>
            </Dialog>

            <Snackbar
                key={snackbar.key}
                open={snackbar.open}
                autoHideDuration={4000}
                onClose={handleCloseSnackbar}
                anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
            >
                <Alert onClose={handleCloseSnackbar} severity={snackbar.severity} sx={{ width: '100%', borderRadius: 3 }}>
                    {snackbar.message}
                </Alert>
            </Snackbar>

            <Dialog open={showLogoutDialog} onClose={() => setShowLogoutDialog(false)} PaperProps={{ sx: { width: "100%", maxWidth: 380 } }}>
                <DialogTitle sx={{ fontWeight: 500 }}>Conferma Logout</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" color="text.secondary">
                        Sei sicuro di voler effettuare il logout?
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setShowLogoutDialog(false)} color="inherit">Annulla</Button>
                    <Button onClick={handleLogout} color="error" variant="contained">Logout</Button>
                </DialogActions>
            </Dialog>
        </ThemeProvider>
    );
}

export default App;
