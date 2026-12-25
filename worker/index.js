// Cloudflare Worker tra il sito e Make.com: accetta solo notifiche di chi è approvato
// e tiene l'indirizzo di Make fuori dal codice pubblico. Istruzioni nel README.

const MASTER_TYPES = ["session_confirmed", "session_updated", "session_cancelled", "reminder"];
const MEMBER_TYPES = ["five_players", "status_change"];
const FIELDS = ["date", "master", "players", "player", "newStatus", "time", "note", "calendar_url", "text", "origin", "app_url"];
const MAX_BODY = 8000;
const MAX_FIELD = 1500;

// L'uid si legge dal token senza verificarne la firma: la verifica la fa Firestore,
// che riceve lo stesso token e con uno falso o scaduto rifiuta la lettura.
const readUid = (token) => {
    try {
        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const { sub } = JSON.parse(atob(payload));
        return /^[\w-]{1,128}$/.test(sub) ? sub : null;
    } catch {
        return null;
    }
};

const exists = async (env, token, collection, uid) => {
    const url = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${collection}/${uid}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    return response.status === 200;
};

const handle = async (request, env) => {
    if (request.method !== "POST") return [405, "Metodo non ammesso"];

    const token = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
    const uid = readUid(token);
    if (!uid) return [401, "Accesso richiesto"];

    const raw = await request.text();
    if (raw.length > MAX_BODY) return [413, "Messaggio troppo lungo"];
    let body;
    try {
        body = JSON.parse(raw);
    } catch {
        return [400, "JSON non valido"];
    }

    const type = body?.type;
    const isMasterType = MASTER_TYPES.includes(type);
    if (!isMasterType && !MEMBER_TYPES.includes(type)) return [400, "Tipo di notifica sconosciuto"];

    const allowed = await exists(env, token, "masters", uid) ||
        (!isMasterType && await exists(env, token, "members", uid));
    if (!allowed) return [403, "Non autorizzato"];

    const message = { type };
    for (const field of FIELDS) {
        if (typeof body[field] === "string") message[field] = body[field].slice(0, MAX_FIELD);
    }
    const response = await fetch(env.MAKE_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message)
    });
    return response.ok ? [200, "ok"] : [502, "Make non ha accettato la notifica"];
};

export default {
    async fetch(request, env) {
        const headers = {
            "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Allow-Methods": "POST",
            "Access-Control-Max-Age": "86400"
        };
        if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
        const [status, text] = await handle(request, env);
        return new Response(text, { status, headers });
    }
};
