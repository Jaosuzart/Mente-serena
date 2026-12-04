/**
 * Migrações idempotentes executadas no boot.
 * Complementa `initialize-database.js` e `initialize-courses-database.js` criando
 * as estruturas novas (usuários, sessões, matrículas, progresso) sem apagar dados.
 */
const UserModel = require('../models/UserModel');
const SessionModel = require('../models/SessionModel');
const logger = require('./logger');

async function runMigrations(pool) {
    const steps = [
        ['usuarios (colunas de autenticação)', () => UserModel.ensureSchema(pool)],
        ['sessoes', () => SessionModel.ensureTables(pool)]
    ];

    for (const [name, run] of steps) {
        try {
            await run();
            logger.debug({ step: name }, 'Migração aplicada');
        } catch (error) {
            logger.error({ step: name, err: error.message }, 'Falha na migração');
            throw error;
        }
    }

    // Limpeza de sessões expiradas (silenciosa).
    try {
        await SessionModel.deleteExpired(pool);
    } catch (error) {
        logger.warn({ err: error.message }, 'Não foi possível limpar sessões expiradas');
    }

    return true;
}

module.exports = { runMigrations };
