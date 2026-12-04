const app = require('./app');
const pool = require('./config/database');
const { assertEnv } = require('./config/env');
const { initializeDatabase } = require('./config/initialize-database');
const { initializeCoursesDatabase } = require('./config/initialize-courses-database');
const { runMigrations } = require('./config/migrations');
const logger = require('./config/logger');

async function start() {
    let server;

    // Falha rápido e com mensagem clara se faltar configuração essencial.
    try {
        assertEnv();
    } catch (error) {
        console.error(error.message);
        throw error;
    }

    try {
        await initializeDatabase(pool);
        await initializeCoursesDatabase(pool);
        await runMigrations(pool);

        const port = Number(process.env.PORT) || 3000;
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

    const { port } = server.address();
    logger.info({ port }, `Servidor iniciado em http://localhost:${port}`);

    if (process.env.WHATSAPP_ENABLED === 'true') {
        require('./services/whatsapp').initWhatsApp().catch(error => {
            logger.error({ err: error.message }, 'Falha ao iniciar WhatsApp');
        });
    }

    let stopping = false;
    const shutdown = (signal) => {
        if (stopping) return;
        stopping = true;
        logger.info({ signal }, 'Encerrando servidor...');
        const deadline = setTimeout(() => process.exit(1), 15000);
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

module.exports = { start };
