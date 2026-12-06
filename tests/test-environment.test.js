const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validateTestEnvironment, loadTestEnvironment } = require('../src/config/test-environment');
const valid = { NODE_ENV: 'test', WHATSAPP_ENABLED: 'false', DB_HOST: 'localhost', DB_USER: 'tester', DB_PASSWORD: 'example-password', DB_NAME: 'tests', MP_ACCESS_TOKEN: 'TEST-example-token' };

test('configuração de teste exige credenciais e modo de teste explícitos', () => {
    for (const key of Object.keys(valid)) {
        const env = { ...valid };
        delete env[key];
        assert.throws(() => validateTestEnvironment(env), /Configure .env.test.local/);
    }
});

test('configuração de teste não expõe segredos nas mensagens de erro', () => {
    assert.throws(() => validateTestEnvironment({ ...valid, DATABASE_URL: 'mysql://secret:password@' }), error => {
        assert.match(error.message, /DATABASE_URL/);
        assert.doesNotMatch(error.message, /secret|password|example-token/);
        return true;
    });
});

test('token de produção é recusado nos testes para não gerar cobrança real', () => {
    // Antes o token de produção derrubava o arquivo inteiro, inclusive os
    // testes de MySQL. Agora ele é marcado como inseguro e apenas os testes
    // do Mercado Pago são pulados: nenhuma cobrança real acontece.
    const config = validateTestEnvironment({ ...valid, MP_ACCESS_TOKEN: 'APP_USR-production-token' });
    assert.equal(config.accessToken, null, 'token de produção não pode ser usado nos testes');
    assert.ok(
        config.avisos.some(a => /PRODUÇÃO/.test(a)),
        'deve avisar que a credencial é de produção'
    );

    // Token ausente ou inválido continua sendo erro de configuração.
    assert.throws(
        () => validateTestEnvironment({ ...valid, MP_ACCESS_TOKEN: '' }),
        /MP_ACCESS_TOKEN/
    );
});

test('arquivo de teste obrigatório não recorre à configuração principal', () => {
    assert.throws(() => loadTestEnvironment(path.join(os.tmpdir(), 'absent-' + require('node:crypto').randomUUID())), /Crie .env.test.local/);
});

test('configuração lida do arquivo ignora credenciais herdadas do processo', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mente-serena-test-'));
    const file = path.join(directory, '.env.test.local');
    const previous = process.env.DATABASE_URL;
    try {
        process.env.DATABASE_URL = 'mysql://production:secret@production.invalid/live';
        fs.writeFileSync(file, Object.entries(valid).map(([key, value]) => `${key}=${value}`).join('\n'));
        const config = loadTestEnvironment(file);
        assert.equal(config.database.host, 'localhost');
        assert.equal(config.database.uri, undefined);
        assert.equal(config.accessToken, 'TEST-example-token');
    } finally {
        if (previous === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previous;
        fs.unlinkSync(file);
        fs.rmdirSync(directory);
    }
});

test('URL MySQL de teste pode substituir campos separados', () => {
    const config = validateTestEnvironment({ NODE_ENV: 'test', WHATSAPP_ENABLED: 'false', DATABASE_URL: 'mysql://tester:example@localhost/tests', MP_ACCESS_TOKEN: 'TEST-example' });
    assert.equal(config.database.uri, 'mysql://tester:example@localhost/tests');
});

test('DB_HOST com URL completa é recusado com mensagem clara', () => {
    // Erro real encontrado em .env.test.local: a conexão falhava com
    // "getaddrinfo ENOTFOUND" e parecia problema de rede.
    assert.throws(
        () => validateTestEnvironment({
            ...valid,
            DB_HOST: 'mysql://user:senha@db.aivencloud.com:13329/defaultdb?ssl-mode=REQUIRED'
        }),
        /DB_HOST deve conter apenas o host/
    );

    assert.throws(
        () => validateTestEnvironment({ ...valid, DB_HOST: 'usuario@host.invalid' }),
        /DB_HOST deve conter apenas o host/
    );
});

test('banco da Aiven exige TLS no ambiente de teste', () => {
    assert.throws(
        () => validateTestEnvironment({
            ...valid,
            DB_HOST: 'mysql-123.aivencloud.com',
            DB_SSL: 'false'
        }),
        /DB_SSL=true/
    );

    // Com TLS ligado, aceita.
    const config = validateTestEnvironment({
        ...valid,
        DB_HOST: 'mysql-123.aivencloud.com',
        DB_SSL: 'true'
    });
    assert.equal(config.database.host, 'mysql-123.aivencloud.com');
    assert.ok(config.database.ssl, 'deve configurar TLS');
});

test('mensagem do DB_HOST inválido não vaza a senha', () => {
    assert.throws(
        () => validateTestEnvironment({
            ...valid,
            DB_HOST: 'mysql://user:senha-secreta@host.invalid/db'
        }),
        error => {
            assert.doesNotMatch(error.message, /senha-secreta/);
            return true;
        }
    );
});
