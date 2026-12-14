const app = require('./app');
const pool = require('./config/database');
const { assertEnv } = require('./config/env');
const { initializeDatabase } = require('./config/initialize-database');
const { initializeCoursesDatabase } = require('./config/initialize-courses-database');
const { runMigrations } = require('./config/migrations');
const { verificarConexao } = require('./config/check-connection');
const logger = require('./config/logger');

const SHUTDOWN_DEADLINE_MS = 15000;
// O Render (e qualquer PaaS) só roteia tráfego para o container se o processo
// escutar em 0.0.0.0. Escutando apenas em localhost o deploy sobe e o site
// devolve 502 Bad Gateway.
const HOST = process.env.HOST || '0.0.0.0';

/** Normaliza qualquer erro em um objeto serializável pelo pino. */
function detalharErro(error) {
    if (!error) return { message: 'Erro desconhecido (sem objeto de erro).' };
    if (typeof error === 'string') return { message: error };
    const detalhe = {
        name: error.name,
        message: error.message,
        stack: error.stack
    };
    // Erros do pg/MySQL trazem código e detalhe — essenciais para diagnosticar
    // credencial errada (28P01), host inexistente (ENOTFOUND) etc.
    for (const chave of ['code', 'errno', 'syscall', 'detail', 'hint', 'severity']) {
        if (error[chave] !== undefined) detalhe[chave] = error[chave];
    }
    return detalhe;
}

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
        // 1. Teste de conexão explícito: se a credencial está errada, o log
        //    diz exatamente isso, sem passar por "falha na migração".
        const conexao = await verificarConexao(pool);
        if (!conexao.ok) {
            // Mantém a mensagem original do driver (essencial para busca no
            // Google e no log do Render) e acrescenta a explicação em português.
            const explicacao = conexao.explicacao ? ` ${conexao.explicacao}` : '';
            const erroConexao = new Error(`${conexao.mensagem}${explicacao}`);
            erroConexao.code = conexao.detalhe?.code;
            erroConexao.name = 'DatabaseConnectionError';
            throw erroConexao;
        }
        logger.debug({ driver: conexao.driver }, conexao.mensagem);

        await initializeDatabase(pool);
        await initializeCoursesDatabase(pool);
        await runMigrations(pool);

        // Render publica a porta em PORT; 3001 é o padrão local.
        const port = config.port || Number(process.env.PORT) || 3001;
        server = await new Promise((resolve, reject) => {
            const listener = app.listen(port, HOST, () => resolve(listener));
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
    logger.info({ port: boundPort, host: HOST }, `Servidor iniciado em http://localhost:${boundPort}`);

    if (config.whatsappEnabled) {
        const whatsapp = require('./services/whatsapp');
        if (typeof whatsapp.initWhatsApp === 'function') {
            whatsapp.initWhatsApp().catch(error => {
                logger.error({ err: detalharErro(error) }, 'Falha ao iniciar WhatsApp');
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
                logger.error({ err: detalharErro(closeError) }, 'Falha ao encerrar banco');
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
        // O log precisa mostrar o erro COMPLETO: antes saía `"err": ""` e o
        // Render mostrava apenas "Falha no boot do servidor", sem causa.
        logger.error(
            { err: detalharErro(error), message: error?.message || String(error) },
            'Falha no boot do servidor'
        );
        // Cópia legível para quem olha o log cru do Render.
        console.error('\n❌ Falha no boot do servidor:');
        console.error(`   ${error?.name || 'Error'}: ${error?.message || error}`);
        if (error?.stack) console.error(error.stack);
        process.exit(1);
    });
}

module.exports = { start, detalharErro };
