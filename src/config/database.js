/**
 * Conexão única da aplicação.
 *
 * PROBLEMA QUE ESTE ARQUIVO RESOLVE
 * Antes, este módulo fazia `require('mysql2/promise')` no topo do arquivo —
 * ou seja, carregava o driver MySQL SEMPRE, mesmo quando o projeto estava
 * configurado para Postgres/Supabase. Como as opções eram montadas pelo
 * `buildDatabaseOptions` (que devolve chaves no formato do pg), quando a
 * variável de ambiente não estava clara o código acabava criando um pool
 * MySQL com `connectionString`, `max`, `idleTimeoutMillis` e
 * `application_name` — exatamente os avisos "Ignoring invalid configuration
 * option passed to Connection" que apareciam no boot.
 *
 * AGORA: o driver é carregado sob demanda (`require` só do que será usado) e
 * o resultado é validado antes de criar o pool. Se a configuração não casar
 * com nenhum driver, o erro é explícito e aparece no log do Render — nunca
 * um pool silenciosamente quebrado.
 */
const { buildDatabaseOptions } = require('./database-options');

const options = buildDatabaseOptions();
const { client, ...poolOptions } = options;

let pool;

if (client === 'pg') {
    const { Pool: PgPool } = require('pg');
    pool = new PgPool(poolOptions);
} else if (client === 'mysql') {
    // Import tardio: em produção com Postgres o módulo nem é carregado.
    const mysql = require('mysql2/promise');
    pool = mysql.createPool(poolOptions);
} else {
    throw new Error(`Driver de banco não suportado: "${client}". Use "pg" ou "mysql".`);
}

// Identifica o driver em todo o código (`pool.clientType === 'pg'`).
pool.clientType = client;

/**
 * CAMADA DE COMPATIBILIDADE (somente quando o driver é pg)
 *
 * O código de acesso a dados nasceu em MySQL e ainda fala o dialeto antigo:
 * `const [rows] = await pool.query(...)`, `?` como parâmetro, `UTC_TIMESTAMP()`,
 * `INSERT IGNORE`, `CURDATE()`. Com `pg` isso quebrava o boot em cascata:
 *  - `42601 syntax error at or near "AUTO_INCREMENT"`
 *  - `42703 column "order_id" does not exist`
 *  - `pool.query(...)` do pg devolve `{ rows }`, não `[rows]`
 *
 * Aqui a tradução acontece em um único lugar:
 *  1. `adaptarSql()` converte `?`→`$1` e funções/dialeto MySQL→Postgres;
 *  2. o retorno do pg vira o formato mysql2 (`[rows, fields]`), com
 *     `insertId` e `affectedRows` preservados.
 * Assim os models continuam legíveis e o resto do app não precisa mudar.
 */
if (client === 'pg') {
    const { adaptarSql } = require('./sql-compat');
    const consultaOriginal = pool.query.bind(pool);

    pool.query = async function query(sql, params) {
        const sqlAdaptado = adaptarSql(sql);
        // Diagnóstico: com DB_DEBUG_SQL=true mostramos o SQL realmente enviado.
        if (process.env.DB_DEBUG_SQL === 'true') {
            console.log('[SQL]', sqlAdaptado.replace(/\s+/g, ' ').slice(0, 300));
        }
        const resultado = Array.isArray(params) && params.length > 0
            ? await consultaOriginal(sqlAdaptado, params)
            : await consultaOriginal(sqlAdaptado);

        const rows = Array.isArray(resultado?.rows) ? resultado.rows : [];

        // Formato mysql2: [rows, fields] + insertId/affectedRows no array.
        const saida = [rows, resultado?.fields || []];
        saida.insertId = rows[0]?.id ?? resultado?.insertId ?? 0;
        saida.affectedRows = typeof resultado?.rowCount === 'number' ? resultado.rowCount : rows.length;
        saida.rowCount = saida.affectedRows;
        saida.rows = rows;
        return saida;
    };
}

module.exports = pool;
