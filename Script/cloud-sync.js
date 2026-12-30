(() => {
    const config = window.FINANCE_SUPABASE_CONFIG || {};
    const sessionKey = "finance-2027-supabase-session";

    class CloudError extends Error {
        constructor(message, code) {
            super(message);
            this.name = "CloudError";
            this.code = code || "";
        }
    }

    function isConfigured() {
        return typeof config.url === "string"
            && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(config.url)
            && typeof config.anonKey === "string"
            && config.anonKey.length > 0;
    }

    function getBaseUrl() {
        if (!isConfigured()) {
            throw new CloudError("La connexion à la base partagée n’est pas configurée.");
        }
        return config.url.replace(/\/$/, "");
    }

    function readSession() {
        const savedSession = localStorage.getItem(sessionKey);
        if (savedSession === null) {
            return null;
        }

        try {
            const session = JSON.parse(savedSession);
            if (typeof session.access_token !== "string"
                || typeof session.refresh_token !== "string"
                || !Number.isFinite(session.expires_at)) {
                throw new TypeError("La session enregistrée est invalide.");
            }
            return session;
        } catch (error) {
            localStorage.removeItem(sessionKey);
            throw new CloudError("La session locale est invalide. Connecte-toi à nouveau.");
        }
    }

    function saveSession(session) {
        const expiresAt = Number.isFinite(session.expires_at)
            ? session.expires_at
            : Math.floor(Date.now() / 1000) + session.expires_in;
        const savedSession = {
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            expires_at: expiresAt,
            user: session.user
        };
        localStorage.setItem(sessionKey, JSON.stringify(savedSession));
        return savedSession;
    }

    async function request(path, options) {
        const requestOptions = options || {};
        const headers = {
            apikey: config.anonKey,
            "Content-Type": "application/json",
            ...(requestOptions.token ? { Authorization: `Bearer ${requestOptions.token}` } : {}),
            ...(requestOptions.headers || {})
        };
        const response = await fetch(`${getBaseUrl()}/${path}`, {
            method: requestOptions.method || "GET",
            headers,
            ...(requestOptions.body === undefined ? {} : { body: JSON.stringify(requestOptions.body) })
        });
        const responseText = await response.text();
        let payload = null;
        if (responseText) {
            try {
                payload = JSON.parse(responseText);
            } catch (error) {
                throw new CloudError("Le serveur a renvoyé une réponse illisible.");
            }
        }

        if (!response.ok) {
            throw new CloudError(
                payload && (payload.message || payload.msg || payload.error_description)
                    ? payload.message || payload.msg || payload.error_description
                    : `La requête a échoué (HTTP ${response.status}).`,
                payload && (payload.code || payload.error_code)
            );
        }
        return payload;
    }

    async function getValidSession() {
        const session = readSession();
        if (!session) {
            throw new CloudError("Connecte-toi pour accéder aux données partagées.");
        }
        if (session.expires_at > Math.floor(Date.now() / 1000) + 60) {
            return session;
        }

        try {
            const refreshedSession = await request("auth/v1/token?grant_type=refresh_token", {
                method: "POST",
                body: { refresh_token: session.refresh_token }
            });
            return saveSession(refreshedSession);
        } catch (error) {
            localStorage.removeItem(sessionKey);
            throw new CloudError("La session a expiré. Connecte-toi à nouveau.");
        }
    }

    async function signIn(email, password) {
        const session = await request("auth/v1/token?grant_type=password", {
            method: "POST",
            body: { email, password }
        });
        return saveSession(session);
    }

    async function signOut() {
        const session = readSession();
        let requestError = null;
        if (session) {
            try {
                const validSession = await getValidSession();
                await request("auth/v1/logout", {
                    method: "POST",
                    token: validSession.access_token
                });
            } catch (error) {
                requestError = error;
            }
        }
        localStorage.removeItem(sessionKey);
        if (requestError) {
            throw requestError;
        }
    }

    async function loadState() {
        const session = await getValidSession();
        const rows = await request(
            "rest/v1/finance_state?select=transactions,budgets,reminders,updated_at&limit=1",
            { token: session.access_token }
        );
        return rows[0] || null;
    }

    async function saveState(state, expectedUpdatedAt) {
        const session = await getValidSession();
        const rows = await request("rest/v1/rpc/save_finance_state", {
            method: "POST",
            token: session.access_token,
            body: {
                p_transactions: state.transactions,
                p_budgets: state.budgets,
                p_reminders: state.reminders,
                p_expected_updated_at: expectedUpdatedAt
            }
        });
        if (!Array.isArray(rows) || rows.length !== 1) {
            throw new CloudError("La base n’a pas confirmé l’enregistrement.");
        }
        return rows[0];
    }

    function hasSession() {
        return readSession() !== null;
    }

    window.FinanceCloud = {
        hasSession,
        isConfigured,
        loadState,
        saveState,
        signIn,
        signOut
    };
})();
