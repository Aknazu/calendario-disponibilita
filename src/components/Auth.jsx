import React, { useState } from "react";
import { TextField, Button, Box, Card, Typography, Divider } from "@mui/material";
import GoogleIcon from "@mui/icons-material/Google";
import { auth } from "../firebaseConfig";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider } from "firebase/auth";
import { NICKNAME_MAX_LENGTH, PENDING_NICKNAME_KEY } from "../constants";

const AUTH_ERRORS = {
    "auth/invalid-credential": "Credenziali errate. Se hai effettuato la registrazione con Google, prova ad accedere con quell'opzione.",
    "auth/invalid-email": "L'indirizzo email non è valido.",
    "auth/email-already-in-use": "Esiste già un account con questa email. Prova ad accedere, anche con Google.",
    "auth/weak-password": "La password è troppo debole. Deve contenere almeno 6 caratteri.",
    "auth/too-many-requests": "Troppi tentativi. Aspetta qualche minuto e riprova.",
    "auth/network-request-failed": "Connessione assente. Controlla la rete e riprova.",
    "auth/popup-blocked": "Il browser ha bloccato la finestra di Google. Apri il sito in Chrome o Safari e riprova."
};
// Finestra di Google chiusa da chi la stava usando: non è un errore da segnalare
const CANCELLED = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"];

// Il profilo Firestore viene creato dal listener onAuthStateChanged in App.js:
// qui ci limitiamo ad autenticare e a passare il nickname scelto.
const Auth = ({ showMessage }) => {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [nickname, setNickname] = useState("");
    const [isRegistering, setIsRegistering] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const showAuthError = (error, fallback) => {
        if (CANCELLED.includes(error.code)) return;
        console.error("Errore di autenticazione:", error);
        showMessage(AUTH_ERRORS[error.code] || fallback, "error");
    };

    const handleLogin = async () => {
        try {
            await signInWithEmailAndPassword(auth, email, password);
        } catch (error) {
            showAuthError(error, "Errore durante il login.");
        }
    };

    const handlePasswordReset = async () => {
        if (!email.trim()) {
            showMessage("Scrivi la tua email qui sopra, poi tocca di nuovo \"Password dimenticata?\".", "warning");
            return;
        }
        setIsSubmitting(true);
        try {
            await sendPasswordResetEmail(auth, email.trim());
            // Non diciamo se l'account esiste: lo saprebbe chiunque provi un indirizzo
            showMessage("Se esiste un account con questa email, riceverai un link per scegliere una nuova password. Controlla anche lo spam.", "success");
        } catch (error) {
            showAuthError(error, "Impossibile inviare l'email. Riprova.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleRegister = async () => {
        try {
            const trimmedNickname = nickname.trim();

            if (!trimmedNickname) {
                showMessage("Il nickname è obbligatorio.", "warning");
                return;
            }
            if (trimmedNickname.length > NICKNAME_MAX_LENGTH) {
                showMessage(`Il nickname non può superare i ${NICKNAME_MAX_LENGTH} caratteri.`, "warning");
                return;
            }
            // Il controllo sui duplicati richiede di essere autenticati (lo impongono
            // le regole Firestore): lo fa App.js subito dopo il login, e se il nome
            // risulta occupato mostra il dialog per sceglierne un altro.
            sessionStorage.setItem(PENDING_NICKNAME_KEY, trimmedNickname);
            await createUserWithEmailAndPassword(auth, email, password);
        } catch (error) {
            sessionStorage.removeItem(PENDING_NICKNAME_KEY);
            showAuthError(error, "Errore durante la registrazione.");
        }
    };

    const handleGoogleLogin = async () => {
        const provider = new GoogleAuthProvider();
        try {
            await signInWithPopup(auth, provider);
        } catch (error) {
            showAuthError(error, "Errore nel login con Google.");
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setIsSubmitting(true);
        await (isRegistering ? handleRegister() : handleLogin());
        setIsSubmitting(false);
    };

    return (
        <Box
            display="flex"
            justifyContent="center"
            alignItems="center"
            minHeight="calc(100dvh - 96px)"
            px={2}
        >
            <Card sx={{ width: "100%", maxWidth: 420, p: { xs: 3, sm: 4 } }}>
                <Box display="flex" flexDirection="column" alignItems="center" mb={3}>
                    <img
                        src={import.meta.env.BASE_URL + 'logo192.png'}
                        alt="Logo"
                        style={{ width: 56, height: 56, borderRadius: 12, marginBottom: 16 }}
                    />
                    <Typography variant="h5" fontWeight={500} textAlign="center">
                        {isRegistering ? "Crea il tuo account" : "Bentornato"}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" textAlign="center" mt={0.5}>
                        {isRegistering
                            ? "Registrati per segnare le tue disponibilità"
                            : "Accedi per gestire le tue disponibilità"}
                    </Typography>
                </Box>

                <form onSubmit={handleSubmit}>
                    <TextField
                        label="Email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        variant="outlined"
                        fullWidth
                        margin="normal"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                    />
                    <TextField
                        label="Password"
                        variant="outlined"
                        fullWidth
                        margin="normal"
                        name="password"
                        type="password"
                        autoComplete={isRegistering ? "new-password" : "current-password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    {isRegistering && (
                        <TextField
                            label="Nickname"
                            name="nickname"
                            autoComplete="nickname"
                            required
                            variant="outlined"
                            fullWidth
                            margin="normal"
                            value={nickname}
                            onChange={(e) => setNickname(e.target.value)}
                            inputProps={{ maxLength: NICKNAME_MAX_LENGTH }}
                        />
                    )}

                    <Button type="submit" variant="contained" color="primary" fullWidth size="large" disabled={isSubmitting} sx={{ mt: 2 }}>
                        {isRegistering ? "Registrati" : "Accedi"}
                    </Button>
                    {!isRegistering && (
                        <Button color="primary" fullWidth onClick={handlePasswordReset} disabled={isSubmitting} sx={{ mt: 1 }}>
                            Password dimenticata?
                        </Button>
                    )}
                </form>

                <Divider sx={{ my: 3 }}>
                    <Typography variant="caption" color="text.secondary">oppure</Typography>
                </Divider>

                <Button
                    variant="outlined"
                    color="inherit"
                    fullWidth
                    size="large"
                    onClick={handleGoogleLogin}
                    startIcon={<GoogleIcon />}
                >
                    Accedi tramite Google
                </Button>

                <Button color="primary" fullWidth onClick={() => setIsRegistering(!isRegistering)} sx={{ mt: 2 }}>
                    {isRegistering ? "Hai già un account? Accedi" : "Non hai un account? Registrati"}
                </Button>
            </Card>
        </Box>
    );
};

export default Auth;
