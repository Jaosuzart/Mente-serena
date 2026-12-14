const fs = require('node:fs');
const path = require('node:path');

/**
 * Certificado CA usado nos bancos gerenciados (Aiven, PlanetScale, Supabase
 * etc.). Sem ele, a conexão TLS falha com "self-signed certificate in
 * certificate chain" — erro que parece queda de rede, mas é só cadeia de
 * certificados incompleta no Node.
 *
 * O arquivo não é obrigatório: se não existir, a conexão segue com o CA do
 * sistema e `rejectUnauthorized` conforme o env.
 */
const CAMINHO_CA = path.join(__dirname, 'certs', 'supabase-ca.pem');

const CLIENTES_SUPORTADOS = new Set(['mysql', 'pg']);

function normalizarPEM(raw) {
    if (typeof raw !== 'string') return null;
    const texto = raw.replace(/\\n/g, '\n').trim();
    if (!texto || !texto.includes('-----BEGIN CERTIFICATE-----')) {
        return null;
    }
    return texto;
}

/**
 * Carrega o certificado CA na seguinte ordem de prioridade (12-Factor):
 * 1. DB_SSL_CA (conteúdo PEM direto ou com \n escapado)
 * 2. DB_SSL_CA_BASE64 (conteúdo PEM codificado em base64)
 * 3. DB_SSL_CA_PATH ou arquivo versionado em src/config/certs/mysql-ca.pem/ca.pem
 */
function lerCertificadoCA(env = process.env) {
    const inlineCa = normalizarPEM(env?.DB_SSL_CA);
    if (inlineCa) return inlineCa;

    if (typeof env?.DB_SSL_CA_BASE64 === 'string' && env.DB_SSL_CA_BASE64.trim() !== '') {
        try {
            const decoded = Buffer.from(env.DB_SSL_CA_BASE64.trim(), 'base64').toString('utf8');
            const base64Ca = normalizarPEM(decoded);
            if (base64Ca) return base64Ca;
        } catch {
            // Ignora base64 inválido e tenta o próximo fallback.
        }
    }

    const caminhoArquivo = (typeof env?.DB_SSL_CA_PATH === 'string' && env.DB_SSL_CA_PATH.trim() !== '')
        ? env.DB_SSL_CA_PATH.trim()
        : CAMINHO_CA;

    try {
        return normalizarPEM(fs.readFileSync(caminhoArquivo, 'utf8'));
    } catch {
        return null;
    }
}

/** Monta a opção de TLS: usa o CA do env ou do projeto quando existir. */
function montarSSL(env = process.env) {
    if (env.DB_SSL === 'false') return undefined;

    const rejeitar = env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';
    const ca = lerCertificadoCA(env);

    return ca
        ? { ca, rejectUnauthorized: rejeitar }
        : { rejectUnauthorized: rejeitar };
}

function uriUsaLocalhost(uriString) {
    try {
        const hostname = new URL(uriString).hostname.toLowerCase();
        return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    } catch {
        return false;
    }
}

function positiveInteger(value, fallback, name) {
    if (value === undefined || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw new Error(`${name} deve ser um inteiro positivo.`);
    }
    return parsed;
}

/**
 * Resolve qual driver será usado.
 *
 * Prioridade:
 * 1. DB_CLIENT explícito (mysql | pg)
 * 2. Esquema da DATABASE_URL (postgres:// | postgresql:// -> pg)
 * 3. Host do Supabase (*.supabase.co | *.supabase.com | *.pooler.supabase.com) -> pg
 * 4. Padrão: mysql (compatibilidade com o deploy atual no Aiven)
 */
function resolverCliente(env = process.env) {
    const explicito = (env.DB_CLIENT || '').trim().toLowerCase();
    if (explicito) {
        if (!CLIENTES_SUPORTADOS.has(explicito)) {
            throw new Error(`DB_CLIENT inválido: "${explicito}". Use "mysql" ou "pg".`);
        }
        return explicito;
    }

    if (typeof env.DATABASE_URL === 'string' && env.DATABASE_URL.trim() !== '') {
        try {
            const protocolo = new URL(env.DATABASE_URL).protocol.replace(':', '').toLowerCase();
            if (protocolo === 'postgres' || protocolo === 'postgresql') return 'pg';
            if (protocolo === 'mysql') return 'mysql';
        } catch {
            // Deixa a validação de URL acontecer depois, no env.js.
        }
    }

    const host = (env.DB_HOST || '').trim().toLowerCase();
    if (/(^|\.)(supabase\.co|supabase\.com|pooler\.supabase\.com)$/.test(host)) {
        return 'pg';
    }

    return 'mysql';
}

/**
 * Opções do driver mysql2 (comportamento atual, mantido intacto).
 */
function opcoesMysql(env) {
    let connection;

    if (env.DATABASE_URL) {
        const precisaSslNaUri = env.DB_SSL !== 'false' && (
            env.DB_SSL === 'true' ||
            Boolean(env.DB_SSL_CA) ||
            Boolean(env.DB_SSL_CA_BASE64) ||
            !uriUsaLocalhost(env.DATABASE_URL)
        );
        const ssl = precisaSslNaUri ? montarSSL(env) : undefined;
        connection = ssl ? { uri: env.DATABASE_URL, ssl } : { uri: env.DATABASE_URL };
    } else {
        connection = {
            host: env.DB_HOST,
            port: positiveInteger(env.DB_PORT, 3306, 'DB_PORT'),
            user: env.DB_USER,
            password: env.DB_PASSWORD,
            database: env.DB_NAME,
            ssl: montarSSL(env)
        };
    }

    return {
        ...connection,
        waitForConnections: true,
        connectionLimit: positiveInteger(env.DB_CONN_LIMIT, 10, 'DB_CONN_LIMIT'),
        queueLimit: positiveInteger(env.DB_QUEUE_LIMIT, 100, 'DB_QUEUE_LIMIT'),
        connectTimeout: positiveInteger(env.DB_CONNECT_TIMEOUT_MS, 10000, 'DB_CONNECT_TIMEOUT_MS')
    };
}

/**
 * Opções do driver pg (Supabase / Postgres).
 *
 * Notas de operação:
 * - Use a URI do POOLER (porta 6543) em produção no Render. O host direto
 *   db.<ref>.supabase.co:5432 esgota conexões rápido com poucas instâncias.
 * - O pooler em modo transaction não suporta prepared statements nomeados:
 *   por isso não passamos `options.name`, e o código de acesso a dados deve
 *   usar queries parametrizadas comuns ($1, $2 ...).
 * - SSL é obrigatório fora de localhost.
 */
function opcoesPg(env) {
    const ssl = montarSSL(env);

    return {
        ssl,
        max: positiveInteger(env.DB_CONN_LIMIT, 10, 'DB_CONN_LIMIT'),
        idleTimeoutMillis: positiveInteger(env.DB_IDLE_TIMEOUT_MS, 30000, 'DB_IDLE_TIMEOUT_MS'),
        connectionTimeoutMillis: positiveInteger(env.DB_CONNECT_TIMEOUT_MS, 10000, 'DB_CONNECT_TIMEOUT_MS'),
        ...(env.DATABASE_URL
            ? { connectionString: env.DATABASE_URL }
            : {
                host: env.DB_HOST,
                port: positiveInteger(env.DB_PORT, 5432, 'DB_PORT'),
                user: env.DB_USER,
                password: env.DB_PASSWORD,
                database: env.DB_NAME
            })
    };
}

/**
 * Ponto de entrada público. Retorna as opções do driver correto, sem o
 * chamador precisar saber qual banco está por trás.
 *
 * O resultado inclui `client` ("mysql" | "pg") para que o módulo de conexão
 * saiba qual driver instanciar.
 */
function buildDatabaseOptions(env = process.env) {
    const client = resolverCliente(env);
    const opcoes = client === 'pg' ? opcoesPg(env) : opcoesMysql(env);
    return { client, ...opcoes };
}

module.exports = {
    buildDatabaseOptions,
    resolverCliente,
    lerCertificadoCA,
    montarSSL,
    CLIENTES_SUPORTADOS
};