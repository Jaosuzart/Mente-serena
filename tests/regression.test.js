const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildDatabaseOptions } = require('../src/config/database-options');
const { initializeDatabase } = require('../src/config/initialize-database');
const { initializeCoursesDatabase } = require('../src/config/initialize-courses-database');
const { validateCheckoutInput, validateEmailOnly } = require('../src/middlewares/validateInput');
const { getPlan } = require('../src/config/plans');

function validate(middleware, body) {
    const result = { next: false };
    const res = {
        status(code) { result.status = code; return this; },
        json(payload) { result.payload = payload; return this; }
    };
    middleware({ body }, res, () => { result.next = true; });
    return result;
}

test('checkout mantém os quatro planos e normaliza os dados', () => {
    for (const plan of ['trial', 'mensal1', 'mensal2', 'mensal3']) {
        const body = { nome: '  Maria Silva ', email: ' MARIA@EXAMPLE.COM ', plan };
        assert.equal(validate(validateCheckoutInput, body).next, true);
        assert.equal(body.email, 'maria@example.com');
        assert.equal(body.nome, 'Maria Silva');
    }
    assert.deepEqual(['trial', 'mensal1', 'mensal2', 'mensal3'].map(id => getPlan(id).price), [30, 30, 40, 60]);
    assert.equal(getPlan('trial').trialDays, 15);
});

test('planos ausentes, objetos e nomes herdados são rejeitados', () => {
    for (const plan of [undefined, null, {}, [], 123, 'mensal99', '__proto__', 'constructor']) {
        assert.equal(validate(validateCheckoutInput, { nome: 'Maria', email: 'maria@example.com', plan }).status, 422);
    }
});

test('checkout rejeita cupons malformados antes de chamar integrações', () => {
    for (const cupom of [{}, [], 123, 'x'.repeat(51)]) {
        assert.equal(validate(validateCheckoutInput, { nome: 'Maria', email: 'maria@example.com', plan: 'mensal1', cupom }).status, 422);
    }
});

test('validação de email trata corpo ausente e limita tamanho', () => {
    for (const body of [undefined, {}, { email: 'inválido' }, { email: 'a'.repeat(255) + '@example.com' }]) {
        assert.equal(validate(validateEmailOnly, body).status, 422);
    }
});

test('configuração preserva caracteres especiais das credenciais e limita fila', () => {
    const config = buildDatabaseOptions({ DB_PASSWORD: 'a@b:c/#?', DB_SSL: 'false' });
    assert.equal(config.password, 'a@b:c/#?');
    assert.equal(config.ssl, undefined);
    assert.equal(config.connectionLimit, 10);
    assert.equal(config.queueLimit, 100);
    assert.equal(config.connectTimeout, 10000);
});

test('URL de conexão tem prioridade e limites são configuráveis', () => {
    const config = buildDatabaseOptions({ DATABASE_URL: 'mysql://localhost/example', DB_CONN_LIMIT: '3', DB_QUEUE_LIMIT: '7' });
    assert.equal(config.uri, 'mysql://localhost/example');
    assert.equal(config.ssl, undefined);
    assert.equal(config.connectionLimit, 3);
    assert.equal(config.queueLimit, 7);
});

test('SSL aceita CA via DB_SSL_CA / DB_SSL_CA_BASE64, valida cadeia e aplica em DATABASE_URL remota', () => {
    const fakePem = '-----BEGIN CERTIFICATE-----\nMIIFAKE\n-----END CERTIFICATE-----';
    const escaped = fakePem.replace(/\n/g, '\\n');
    const cfgInline = buildDatabaseOptions({ DB_HOST: 'mysql.aivencloud.com', DB_SSL_CA: escaped });
    assert.equal(cfgInline.ssl.ca, fakePem);
    assert.equal(cfgInline.ssl.rejectUnauthorized, true);

    const cfgBase64 = buildDatabaseOptions({
        DATABASE_URL: 'mysql://user:pass@mysql.aivencloud.com:13333/defaultdb',
        DB_SSL_CA_BASE64: Buffer.from(fakePem, 'utf8').toString('base64')
    });
    assert.equal(cfgBase64.ssl.ca, fakePem);
    assert.equal(cfgBase64.ssl.rejectUnauthorized, true);
});

test('configuração rejeita valores que tornariam recursos ilimitados ou inválidos', () => {
    for (const key of ['DB_CONN_LIMIT', 'DB_QUEUE_LIMIT', 'DB_CONNECT_TIMEOUT_MS', 'DB_PORT']) {
        for (const value of ['0', '-1', '1.5', '10abc', 'Infinity']) {
            assert.throws(() => buildDatabaseOptions({ [key]: value }), /inteiro positivo/);
        }
    }
});

test('inicialização prepara a tabela antes de inserir e propaga falhas', async () => {
    const queries = [];
    await initializeDatabase({ query: async sql => queries.push(sql) });
    // Deve criar todas as tabelas: pedidos, filtros_usuarios, uso_cupons, free_spots, INSERT seed, free_spot_claims
    assert.ok(queries.length >= 6, `esperava >=6 queries, recebeu ${queries.length}`);
    assert.match(queries[0], /CREATE TABLE IF NOT EXISTS pedidos/);
    assert.match(queries[1], /CREATE TABLE IF NOT EXISTS filtros_usuarios/);
    assert.match(queries[2], /CREATE TABLE IF NOT EXISTS uso_cupons/);
    assert.match(queries[3], /CREATE TABLE IF NOT EXISTS free_spots/);
    assert.match(queries[4], /INSERT IGNORE/);
    assert.match(queries[5], /free_spot_claims/);
    let calls = 0;
    await assert.rejects(initializeDatabase({ query: async () => { calls++; throw new Error('offline'); } }), /offline/);
    assert.equal(calls, 1);
});

test('inicialização PostgreSQL não envia sintaxe MySQL ao banco', async () => {
    const queries = [];
    const pool = {
        clientType: 'pg',
        query: async sql => {
            queries.push(sql);
            return { rows: [], rowCount: 0 };
        }
    };

    await initializeDatabase(pool);
    await initializeCoursesDatabase(pool);

    const sql = queries.join('\n');
    assert.doesNotMatch(sql, /AUTO_INCREMENT|INSERT IGNORE|ON DUPLICATE KEY|UNIQUE KEY|ON UPDATE CURRENT_TIMESTAMP/);
    assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS assinaturas/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS assinatura_cobrancas/);
});

// Importar a aplicação deve permitir testes sem conexão ao banco ou WhatsApp.
const pool = require('../src/config/database');
pool.query = async () => { throw new Error('Acesso externo não permitido neste teste'); };
const app = require('../src/app');
let server;
after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
});

test('HTTP: página pública funciona e regras de servidor não são publicadas', async () => {
    server = await new Promise(resolve => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(base + '/')).status, 200);
    for (const file of ['couponFilters', 'userFilters', 'paymentFilters']) {
        assert.equal((await fetch(`${base}/assets/filters/${file}.js`)).status, 404);
    }
    const response = await fetch(base + '/create_preference', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Maria', email: 'maria@example.com', plan: 'inexistente' })
    });
    assert.equal(response.status, 422);
    const freeSpot = await fetch(base + '/claim_free_spot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
    });
    assert.equal(freeSpot.status, 422);
});
