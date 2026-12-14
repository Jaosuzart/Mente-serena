/**
 * Verificação de conectividade e inventário do banco Postgres (Supabase).
 *
 *   node scripts/check-db.js              → testa a conexão e mostra o resumo
 *   node scripts/check-db.js --inventory  → inventário SOMENTE LEITURA do schema
 *
 * O inventário roda dentro de `BEGIN READ ONLY` + ROLLBACK: nenhuma escrita.
 */
require('../src/config/load-env');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { buildDatabaseOptions } = require('../src/config/database-options');

async function main() {
    const inventory = process.argv.includes('--inventory');
    const { client, ...options } = buildDatabaseOptions();
    if (client !== 'pg') {
        throw new Error(`DB_CLIENT=${client} não é suportado: este SaaS usa Postgres (DB_CLIENT=pg).`);
    }

    const pool = new Pool(options);
    const db = await pool.connect();
    try {
        await db.query('BEGIN READ ONLY');
        const { rows: info } = await db.query(
            'SELECT current_database() AS database, current_schema() AS schema, current_user AS usuario, version() AS version'
        );
        console.log('Conexão OK:', JSON.stringify(info[0], null, 2));

        if (inventory) {
            const { rows: tables } = await db.query(
                `SELECT table_schema, table_name FROM information_schema.tables
                 WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_type='BASE TABLE'
                 ORDER BY table_schema, table_name`
            );
            const { rows: columns } = await db.query(
                `SELECT table_schema, table_name, ordinal_position, column_name, data_type, udt_name,
                        is_nullable, column_default, is_identity
                 FROM information_schema.columns
                 WHERE table_schema NOT IN ('pg_catalog','information_schema')
                 ORDER BY table_name, ordinal_position`
            );
            const { rows: indexes } = await db.query(
                `SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes
                 WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY tablename, indexname`
            );
            const { rows: constraints } = await db.query(
                `SELECT conrelid::regclass::text AS tabela, conname, contype, pg_get_constraintdef(oid) AS def
                 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace ORDER BY 1, 2`
            );

            const counts = {};
            for (const t of tables) {
                const id = `"${t.table_schema.replace(/"/g, '""')}"."${t.table_name.replace(/"/g, '""')}"`;
                const { rows } = await db.query(`SELECT count(*)::int AS total FROM ${id}`);
                counts[`${t.table_schema}.${t.table_name}`] = rows[0].total;
            }

            const report = { info: info[0], tables, counts, columns, indexes, constraints };
            const destino = path.join(__dirname, '..', '..', 'mente-serena-backup-pre-pg-20261207', 'db-inventory.json');
            try {
                fs.writeFileSync(destino, JSON.stringify(report, null, 2));
                console.log(`\nInventário completo salvo em ${destino}`);
            } catch { /* segue com o resumo no stdout */ }

            console.log('\n=== TABELAS E LINHAS ===');
            for (const t of tables) {
                const cols = columns.filter(c => c.table_name === t.table_name && c.table_schema === t.table_schema);
                console.log(`\n${t.table_schema}.${t.table_name} (${counts[`${t.table_schema}.${t.table_name}`]} linhas)`);
                console.log('  ' + cols.map(c => `${c.column_name}:${c.udt_name}${c.is_nullable === 'NO' ? '!' : ''}`).join(', '));
            }
            console.log('\n=== ÍNDICES ===');
            for (const i of indexes) console.log(`${i.tablename} :: ${i.indexdef}`);
        }
        await db.query('ROLLBACK');
    } finally {
        db.release();
        await pool.end();
    }
}

main().catch(error => {
    console.error('FALHA:', error.message);
    if (error.code) console.error('code:', error.code);
    process.exitCode = 1;
});
