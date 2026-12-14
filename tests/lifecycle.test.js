const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function run(script) {
    const result = spawnSync(process.execPath, ['-e', script], {
        cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 5000,
        env: {
            ...process.env,
            WHATSAPP_ENABLED: 'false',
            // O servidor valida a configuração antes de conectar ao banco.
            NODE_ENV: 'test',
            JWT_SECRET: 'lifecycle-test-secret-000000000000000000000000',
            DB_HOST: '127.0.0.1',
            DB_USER: 'test',
            DB_PASSWORD: 'test',
            DB_NAME: 'test'
        }
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
}

test('falha no banco impede escuta e fecha o pool', () => {
    run(`
        const assert = require('node:assert/strict');
        let closed = false;
        require.cache[require.resolve('./src/app')] = { exports: {
            listen() { throw new Error('Nao deveria abrir porta'); }
        }};
        require.cache[require.resolve('./src/config/database')] = { exports: {
            clientType: 'pg',
            query: async () => { throw new Error('offline'); },
            end: async () => { closed = true; }
        }};
        require('./src/server').start().then(() => process.exit(2), error => {
            // O boot embrulha o erro do banco com uma mensagem explicativa,
            // mas precisa manter a causa original (offline) na mensagem.
            assert.equal(error.message, 'offline');
            assert.equal(closed, true);
        });
    `);
});

test('servidor aguarda inicialização e SIGTERM encerra HTTP antes do pool', () => {
    const output = run(`
        const assert = require('node:assert/strict');
        const { EventEmitter } = require('node:events');
        let httpClosed = false;
        const listener = new EventEmitter();
        listener.address = () => ({ port: 3000 });
        listener.close = callback => { httpClosed = true; callback(); };
        require.cache[require.resolve('./src/config/initialize-database')] = { exports: { initializeDatabase: async () => {} }};
        require.cache[require.resolve('./src/config/initialize-courses-database')] = { exports: { initializeCoursesDatabase: async () => {} }};
        require.cache[require.resolve('./src/config/migrations')] = { exports: { runMigrations: async () => {} }};
        require.cache[require.resolve('./src/app')] = { exports: {
            listen(port, host, callback) {
                // Aceita tanto listen(port, cb) quanto listen(port, host, cb).
                if (typeof host === 'function') callback = host;
                queueMicrotask(callback);
                return listener;
            }
        }};
        require.cache[require.resolve('./src/config/database')] = { exports: {
            clientType: 'pg',
            query: async () => {},
            end: async () => {
                assert.equal(httpClosed, true);
                console.log('POOL_CLOSED');
            }
        }};
        require('./src/server').start().then(() => process.emit('SIGTERM'));
    `);
    assert.match(output, /POOL_CLOSED/);
});
