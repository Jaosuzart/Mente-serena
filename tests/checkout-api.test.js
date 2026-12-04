const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

/**
 * Helper de resposta fake no formato do `fetch`.
 * O api.js faz `await response.text()` e depois converte o texto em JSON.
 * Quando `jsonValue` é informado, o corpo é o JSON serializado dele.
 */
function fakeResponse({ status = 200, ok, body = '', jsonValue } = {}) {
    const payload = jsonValue !== undefined ? JSON.stringify(jsonValue) : body;
    return {
        status,
        ok: ok ?? (status >= 200 && status < 300),
        async text() { return payload; }
    };
}

function loadApi(fetchImplementation) {
    const context = vm.createContext({ fetch: fetchImplementation, AbortSignal });
    context.globalThis = context;
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/frontend/js/api.js'), 'utf8'), context);
    return context.MenteSerenaApi;
}

test('404 de pagamento informa indisponibilidade sem quebrar', async () => {
    const api = loadApi(async () => fakeResponse({ status: 404 }));
    await assert.rejects(api.post('/create_preference', {}), /indisponível \(404\)/);
});

test('resposta HTML em erro informa o código HTTP', async () => {
    const api = loadApi(async () => fakeResponse({ status: 502, body: '<html>erro</html>' }));
    await assert.rejects(api.post('/create_preference', {}), /HTTP 502/);
});

test('resposta HTML em 200 é entregue como texto bruto para não quebrar a tela', async () => {
    const api = loadApi(async () => fakeResponse({ status: 200, body: '<html>index</html>' }));
    const { response, data } = await api.post('/create_preference', {});
    assert.equal(response.status, 200);
    assert.equal(data.raw, '<html>index</html>');
});

test('API externa recebe o pedido e preserva erros JSON de negócio', async () => {
    const api = loadApi(async (url, options) => {
        assert.equal(url, 'https://api.example.com/create_preference');
        assert.equal(options.method, 'POST');
        assert.deepEqual(JSON.parse(options.body), { plan: 'mensal1' });
        return fakeResponse({ status: 422, jsonValue: { error: 'Plano inválido.' } });
    });
    api.baseUrl = 'https://api.example.com/';
    const { response, data } = await api.post('/create_preference', { plan: 'mensal1' });
    assert.equal(response.ok, false);
    assert.equal(data.error, 'Plano inválido.');
});

test('corpo não-JSON em resposta de erro vira erro com o código HTTP', async () => {
    const htmlApi = loadApi(() => Promise.resolve(fakeResponse({ status: 500, body: 'erro interno' })));
    await assert.rejects(htmlApi.post('/create_preference', {}), /HTTP 500/);
});

test('corpo vazio ou JSON nulo em erro não derruba a tela', async () => {
    for (const body of ['', 'null']) {
        const api = loadApi(async () => fakeResponse({ status: 500, body }));
        const { response, data } = await api.post('/create_preference', {});
        assert.equal(response.status, 500);
        assert.equal(typeof data, 'object');
    }
});

test('pagamento bem-sucedido mantém o link de checkout', async () => {
    const api = loadApi(async () => fakeResponse({
        status: 200,
        jsonValue: { init_point: 'https://example.com/checkout' }
    }));
    const { response, data } = await api.post('/create_preference', { plan: 'mensal1' });
    assert.equal(response.ok, true);
    assert.equal(data.init_point, 'https://example.com/checkout');
});

test('falha de rede gera mensagem amigável', async () => {
    const api = loadApi(async () => {
        throw new TypeError('fetch failed');
    });
    await assert.rejects(api.get('/api/v1/courses/catalog'), /conectar ao servidor/);
});

test('401 renova a sessão com cookie e repete a requisição uma vez', async () => {
    let calls = 0;
    const api = loadApi(async (url) => {
        calls++;
        if (url.endsWith('/api/v1/auth/refresh')) {
            return fakeResponse({ status: 200, jsonValue: { data: { accessToken: 'novo-token' } } });
        }
        if (calls === 1) return fakeResponse({ status: 401 });
        return fakeResponse({ status: 200, jsonValue: { data: { ok: true } } });
    });

    const { response, data } = await api.get('/api/v1/progress');
    assert.equal(response.status, 200);
    assert.equal(data.data.ok, true);
    assert.equal(api.getAccessToken(), 'novo-token');
});

test('401 sem cookie válido limpa a sessão', async () => {
    const api = loadApi(async () => fakeResponse({ status: 401 }));
    const { response } = await api.get('/api/v1/progress');
    assert.equal(response.status, 401);
    assert.equal(api.isAuthenticated, false);
});
