/**
 * Teste do fluxo de "teste grátis" contra o driver Postgres.
 *
 * Bug que este teste protege: `trialService` e `free_spots.controller` usavam
 * `pool.getConnection()` / `beginTransaction()` / `commit()` / `release()`,
 * que só existem no mysql2. Com `DB_CLIENT=pg` o pool do `pg` não tem
 * `getConnection`, então o POST /create_preference do plano trial estourava
 * TypeError e devolvia HTTP 500.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

const pool = require('../src/config/database');

test('pool do Postgres não expõe getConnection (por isso existe config/transaction)', () => {
    if (pool.clientType === 'pg') {
        assert.equal(typeof pool.getConnection, 'undefined');
    }
    const { abrirTransacao } = require('../src/config/transaction');
    assert.equal(typeof abrirTransacao, 'function');
});

test('abrirTransacao devolve um client com query/commit/rollback/release no driver pg', async (t) => {
    if (pool.clientType !== 'pg') return t.skip('driver não é pg');

    const consultas = [];
    const fakeClient = {
        async query(sql, params) {
            consultas.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params });
            if (/SELECT 1 AS ok/i.test(sql)) return { rows: [{ ok: 1 }], rowCount: 1 };
            if (/INSERT/i.test(sql)) return { rows: [], rowCount: 1 };
            return { rows: [], rowCount: 0 };
        },
        release() { consultas.push({ sql: '__RELEASE__' }); }
    };

    const connectOriginal = pool.connect.bind(pool);
    pool.connect = async () => fakeClient;
    t.after(() => { pool.connect = connectOriginal; });

    const { abrirTransacao } = require('../src/config/transaction');
    const tx = await abrirTransacao();

    assert.equal(typeof tx.query, 'function');
    assert.equal(typeof tx.commit, 'function');
    assert.equal(typeof tx.rollback, 'function');
    assert.equal(typeof tx.release, 'function');

    const [rows] = await tx.query('SELECT 1 AS ok');
    assert.deepEqual(rows, [{ ok: 1 }]);

    // `?` do dialeto MySQL precisa chegar como `$1` no Postgres.
    const inserido = await tx.query('INSERT INTO free_spot_claims (email) VALUES (?)', ['a@b.com']);
    assert.equal(inserido.affectedRows, 1);

    await tx.commit();
    tx.release();

    const insertSql = consultas.find(c => /INSERT/.test(c.sql));
    assert.ok(insertSql, 'insert executado');
    assert.match(insertSql.sql, /\$1/, 'parâmetro posicional convertido para $1');
});
