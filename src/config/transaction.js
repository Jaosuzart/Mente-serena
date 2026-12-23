/**
 * Transação compatível com Postgres (driver `pg`) e MySQL (mysql2).
 *
 * O código nasceu em MySQL e usava `pool.getConnection()` + `beginTransaction()`
 * + `commit()` + `release()`. Com o driver `pg` o pool NÃO tem `getConnection`
 * (é `pool.connect()`), então `pool.getConnection()` lançava TypeError e o
 * checkout do teste grátis devolvia 500.
 *
 * Aqui a mesma assinatura funciona nos dois drivers:
 *
 *   const tx = await abrirTransacao();
 *   try { ... await tx.query(...); await tx.commit(); }
 *   catch (e) { await tx.rollback(); throw e; }
 *   finally { tx.release(); }
 *
 * O SQL continua no dialeto MySQL porque `pool.query` já é adaptado; para o
 * client da transação repetimos a mesma adaptação (`?` -> `$1`, etc.).
 */
const pool = require('./database');

const ehPg = pool.clientType === 'pg';

function adaptar(sql) {
    if (!ehPg) return sql;
    const { adaptarSql } = require('./sql-compat');
    return adaptarSql(sql);
}

function normalizarResultado(resultado) {
    if (!ehPg) return resultado;

    const rows = Array.isArray(resultado?.rows) ? resultado.rows : [];
    const saida = [rows, resultado?.fields || []];
    saida.insertId = rows[0]?.id ?? resultado?.insertId ?? 0;
    saida.affectedRows = typeof resultado?.rowCount === 'number'
        ? resultado.rowCount
        : rows.length;
    saida.rowCount = saida.affectedRows;
    saida.rows = rows;
    return saida;
}

async function abrirTransacao() {
    if (ehPg) {
        const client = await pool.connect();
        let finalizada = false;

        const executar = async (sql, params) => {
            const adaptado = adaptar(sql);
            if (process.env.DB_DEBUG_SQL === 'true') {
                console.log('[SQL-TX]', adaptado.replace(/\s+/g, ' ').slice(0, 300));
            }
            const resultado = Array.isArray(params) && params.length > 0
                ? await client.query(adaptado, params)
                : await client.query(adaptado);
            return normalizarResultado(resultado);
        };

        return {
            query: executar,
            async beginTransaction() { await executar('BEGIN'); },
            async commit() { await executar('COMMIT'); finalizada = true; },
            async rollback() {
                if (finalizada) return;
                try { await executar('ROLLBACK'); } catch (_) { /* ignora */ }
            },
            release() {
                if (finalizada) return;
                finalizada = true;
                try { client.release(); } catch (_) { /* ignora */ }
            }
        };
    }

    return pool.getConnection();
}

module.exports = { abrirTransacao };
