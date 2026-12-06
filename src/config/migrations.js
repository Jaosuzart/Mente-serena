/**
 * Migrações idempotentes executadas no boot.
 * Complementa `initialize-database.js` e `initialize-courses-database.js` criando
 * as estruturas novas (usuários, sessões, matrículas, progresso) sem apagar dados.
 */
const UserModel = require('../models/UserModel');
const SessionModel = require('../models/SessionModel');
const CupomModel = require('../models/CupomModel');
const OrderModel = require('../models/OrderModel');
const logger = require('./logger');

async function runMigrations(pool) {
    const steps = [
        ['usuarios (colunas de autenticação)', () => UserModel.ensureSchema(pool)],
        ['sessoes', () => SessionModel.ensureTables(pool)],
        // Cupons no banco (antes ficavam fixos no código) e colunas de
        // rastreio do cupom no pedido, para o webhook poder revalidar.
        ['cupons', () => CupomModel.ensureSchema(pool)],
        ['pedidos (cupom aplicado)', () => OrderModel.ensureCouponColumns(pool)]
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
