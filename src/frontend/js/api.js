/**
 * Cliente HTTP único do frontend.
 *
 * - Envia cookies de sessão (credentials: 'include').
 * - Guarda o access token apenas em memória (nunca em localStorage).
 * - Renova o token automaticamente ao receber 401 (uma vez por requisição).
 */
const MenteSerenaApi = {
    baseUrl: '',
    accessToken: null,
    user: null,
    _refreshing: null,

    setAccessToken(token) {
        this.accessToken = token || null;
    },

    getAccessToken() {
        return this.accessToken;
    },

    clearSession() {
        this.accessToken = null;
        this.user = null;
    },

    get isAuthenticated() {
        return Boolean(this.accessToken);
    },

    async _fetch(path, method, payload, extraHeaders, isRetry) {
        const headers = { ...extraHeaders };
        const options = {
            method,
            credentials: 'include',
            headers
        };

        if (payload !== undefined && payload !== null) {
            headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(payload);
        }

        if (this.accessToken && !headers.Authorization) {
            headers.Authorization = `Bearer ${this.accessToken}`;
        }

        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
            options.signal = AbortSignal.timeout(30000);
        }

        let response;
        try {
            response = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, options);
        } catch (err) {
            if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
                throw new Error('O servidor demorou para responder. Verifique sua conexão e tente novamente.');
            }
            throw new Error('Não foi possível conectar ao servidor. Verifique sua internet.');
        }

        // Sessão expirada: tenta renovar uma única vez.
        if (response.status === 401 && !isRetry && path !== '/api/v1/auth/refresh' && path !== '/api/v1/auth/login') {
            const renewed = await this.refreshSession();
            if (renewed) {
                return this._fetch(path, method, payload, extraHeaders, true);
            }
        }

        if (response.status === 404 && path.startsWith('/create_preference')) {
            throw new Error('O serviço de pagamento está indisponível (404). Tente novamente mais tarde.');
        }

        let data = null;
        const text = await response.text();
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                if (!response.ok) {
                    throw new Error(`O servidor retornou uma resposta inválida (HTTP ${response.status}).`);
                }
                data = { raw: text };
            }
        } else {
            data = {};
        }

        return { response, data };
    },

    async request(method, path, payload, extraHeaders = {}) {
        return this._fetch(path, method, payload, extraHeaders, false);
    },

    async get(path, extraHeaders = {}) {
        return this.request('GET', path, undefined, extraHeaders);
    },

    async post(path, payload, extraHeaders = {}) {
        return this.request('POST', path, payload, extraHeaders);
    },

    async patch(path, payload, extraHeaders = {}) {
        return this.request('PATCH', path, payload, extraHeaders);
    },

    async delete(path, extraHeaders = {}) {
        return this.request('DELETE', path, undefined, extraHeaders);
    },

    /**
     * Renova o access token usando o cookie httpOnly.
     * @returns {Promise<boolean>}
     */
    async refreshSession() {
        if (this._refreshing) return this._refreshing;

        this._refreshing = (async () => {
            try {
                const { response, data } = await this._fetch('/api/v1/auth/refresh', 'POST', {}, {}, true);
                if (!response.ok) {
                    this.clearSession();
                    return false;
                }
                const token = data?.data?.accessToken;
                if (!token) {
                    this.clearSession();
                    return false;
                }
                this.setAccessToken(token);
                this.user = data.data.user || null;
                return true;
            } catch {
                this.clearSession();
                return false;
            } finally {
                this._refreshing = null;
            }
        })();

        return this._refreshing;
    },

    /**
     * Login por e-mail e senha.
     */
    async login(email, password) {
        const { response, data } = await this._fetch('/api/v1/auth/login', 'POST', { email, password }, {}, true);
        if (!response.ok) {
            throw new Error(data?.message || data?.error || 'Não foi possível entrar.');
        }
        this.setAccessToken(data.data.accessToken);
        this.user = data.data.user;
        return data.data;
    },

    async logout() {
        try {
            await this._fetch('/api/v1/auth/logout', 'POST', {}, {}, true);
        } catch {
            // Ignora falha de rede no logout.
        }
        this.clearSession();
    },

    /**
     * Recupera a sessão ao abrir a página (cookie de refresh válido → novo access token).
     */
    async restoreSession() {
        if (this.accessToken) return true;
        return this.refreshSession();
    },

    /**
     * Redireciona para o login do Mercado Pago.
     */
    async startMercadoPagoLogin() {
        const { response, data } = await this._fetch('/api/v1/auth/mercadopago/start', 'GET', undefined, {}, true);
        if (!response.ok) {
            throw new Error(data?.message || 'Login com Mercado Pago indisponível.');
        }
        window.location.href = data.data.url;
    }
};

globalThis.MenteSerenaApi = MenteSerenaApi;
