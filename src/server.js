const app = require('./app');
const pool = require('./config/database');
const { assertEnv } = require('./config/env');
const { initializeDatabase } = require('./config/initialize-database');
const { initializeCoursesDatabase } = require('./config/initialize-courses-database');
const { runMigrations } = require('./config/migrations');
const logger = require('./config/logger');

const SHUTDOWN_DEADLINE_MS = 15000;

async function start() {
    let server;

    // Falha rápido e com mensagem clara se faltar configuração essencial.
    // assertEnv() retorna o ambiente já normalizado (port numérico, flags),
    // evitando leitura crua de process.env dentro do boot.
    let config;
    try {
        config = assertEnv();
    } catch (error) {
        console.error(error.message);
        throw error;
    }

    try {
        await initializeDatabase(pool);
        await initializeCoursesDatabase(pool);
        await runMigrations(pool);

        const { port } = config;
        server = await new Promise((resolve, reject) => {
            const listener = app.listen(port, () => resolve(listener));
            listener.once('error', err => {
                if (err.code === 'EADDRINUSE') {
                    console.error(
                        `\n❌ Porta ${port} já está em uso.\n` +
                        `   Libere com: node scripts/kill-port.js\n` +
                        `   Ou use: npm run dev:safe\n`
                    );
                }
                reject(err);
            });
        });
    } catch (error) {
        await pool.end().catch(() => {});
        throw error;
    }

    const { port: boundPort } = server.address();
    logger.info({ port: boundPort }, `Servidor iniciado em http://localhost:${boundPort}`);

    if (config.whatsappEnabled) {
        const whatsapp = require('./services/whatsapp');
        if (typeof whatsapp.initWhatsApp === 'function') {
            whatsapp.initWhatsApp().catch(error => {
                logger.error({ err: error.message }, 'Falha ao iniciar WhatsApp');
            });
        } else {
            logger.warn('WHATSAPP_ENABLED=true, mas services/whatsapp não exporta initWhatsApp()');
        }
    }

    let stopping = false;
    const shutdown = (signal) => {
        if (stopping) return;
        stopping = true;
        logger.info({ signal }, 'Encerrando servidor...');
        const deadline = setTimeout(() => process.exit(1), SHUTDOWN_DEADLINE_MS);
        deadline.unref();
        server.close(async error => {
            try {
                await pool.end();
                process.exit(error ? 1 : 0);
            } catch (closeError) {
                logger.error({ err: closeError.message }, 'Falha ao encerrar banco');
                process.exit(1);
            }
        });
    };

    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));

    return server;
}

// Entrypoint único: quando este arquivo é executado diretamente (node src/server.js),
// start() é invocado aqui. O server.js da raiz pode ser removido — ele era a origem
// da duplicidade de requireStack no deploy do Render.
if (require.main === module) {
    start().catch(error => {
        logger.error({ err: error.message }, 'Falha no boot do servidor');
        process.exit(1);
    });
}

module.exports = { start };