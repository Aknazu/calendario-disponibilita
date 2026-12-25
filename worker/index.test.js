import { afterEach, expect, test, vi } from "vitest";
import worker from "./index";

const env = { FIREBASE_PROJECT_ID: "demo", ALLOWED_ORIGIN: "https://sito.test", MAKE_WEBHOOK_URL: "https://make.test/segreto" };
const tokenFor = (sub) => `x.${btoa(JSON.stringify({ sub }))}.firma`;

// Firestore finto: risponde 200 solo per i documenti indicati
const send = async ({ docs = [], token = tokenFor("anna"), body, method = "POST" }) => {
    const toMake = [];
    vi.stubGlobal("fetch", async (url, options) => {
        if (url === env.MAKE_WEBHOOK_URL) {
            toMake.push(JSON.parse(options.body));
            return new Response("Accepted");
        }
        const found = options.headers.Authorization === `Bearer ${token}` && docs.some(d => url.endsWith(`/documents/${d}`));
        return new Response("{}", { status: found ? 200 : 403 });
    });
    const response = await worker.fetch(new Request("https://worker.test", {
        method,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined
    }), env);
    return { status: response.status, toMake, response };
};

afterEach(() => vi.unstubAllGlobals());

test("un membro può avvisare che si è ritirato; i campi sconosciuti non passano", async () => {
    const { status, toMake } = await send({ docs: ["members/anna"], body: { type: "status_change", player: "Anna", extra: "x", date: 5 } });
    expect(status).toBe(200);
    expect(toMake).toEqual([{ type: "status_change", player: "Anna" }]);
});

test("solo il Master può mandare gli avvisi sulle sessioni", async () => {
    const body = { type: "session_confirmed", date: "mercoledì" };
    expect(await send({ docs: ["members/anna"], body })).toMatchObject({ status: 403, toMake: [] });
    expect(await send({ docs: ["masters/anna"], body })).toMatchObject({ status: 200, toMake: [body] });
});

test.each([
    ["chi non è approvato", { body: { type: "five_players" } }, 403],
    ["senza token", { token: "", body: { type: "five_players" } }, 401],
    ["token illeggibile", { token: "abc", body: { type: "five_players" } }, 401],
    ["uid che tenta di cambiare percorso", { token: tokenFor("../masters/x"), body: { type: "five_players" } }, 401],
    ["tipo sconosciuto", { docs: ["masters/anna"], body: { type: "spam" } }, 400],
    ["JSON rotto", { docs: ["masters/anna"], body: "{" }, 400],
    ["corpo nullo", { docs: ["masters/anna"], body: "null" }, 400],
    ["messaggio enorme", { docs: ["masters/anna"], body: { type: "reminder", text: "x".repeat(9000) } }, 413],
    ["metodo GET", { method: "GET" }, 405]
])("rifiuta %s", async (_, request, expected) => {
    expect(await send(request)).toMatchObject({ status: expected, toMake: [] });
});

test("risponde al preflight del browser solo per il sito", async () => {
    const { status, response } = await send({ method: "OPTIONS" });
    expect(status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://sito.test");
});
