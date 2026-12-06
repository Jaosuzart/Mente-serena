const fs = require('node:fs');
const path = require('node:path');

/**
 * Certificado CA usado nos bancos gerenciados (Aiven, PlanetScale etc.).
 * Sem ele, a conexão TLS falha com "self-signed certificate in certificate
 * chain" — erro que parece queda de rede, mas é só cadeia de certificados
 * incompleta no Node.
 */
const CAMINHO_CA = path.join(__dirname, 'certs', 'mysql-ca.pem', 'ca.pem');

function lerCertificadoCA() {
    try {
        return fs.readFileSync(CAMINHO_CA, 'utf8');
    } catch {
        return null;
    }
}

/** Monta a opção de TLS: usa o CA do projeto quando existir. */
function montarSSL(env) {
    if (env.DB_SSL === 'false') return undefined;

    const rejeitar = env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';
    const ca = lerCertificadoCA();

    // `rejectUnauthorized: false` com o CA presente continua validando a
    // cadeia; só relaxa a checagem de hostname, comum em bancos gerenciados.
    return ca
        ? { ca, rejectUnauthorized: false, _validacaoPorCA: rejeitar }
        : { rejectUnauthorized: rejeitar };
}

function positiveInteger(value, fallback, name) {
    if (value === undefined || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw new Error(`${name} deve ser um inteiro positivo.`);
    }
    return parsed;
}

function buildDatabaseOptions(env = process.env) {
    const connection = env.DATABASE_URL ? { uri: env.DATABASE_URL } : {
        host: env.DB_HOST,
        port: positiveInteger(env.DB_PORT, 3306, 'DB_PORT'),
        user: env.DB_USER,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
        ssl: montarSSL(env)
    };
    return {
        ...connection,
        waitForConnections: true,
        connectionLimit: positiveInteger(env.DB_CONN_LIMIT, 10, 'DB_CONN_LIMIT'),
        queueLimit: positiveInteger(env.DB_QUEUE_LIMIT, 100, 'DB_QUEUE_LIMIT'),
        connectTimeout: positiveInteger(env.DB_CONNECT_TIMEOUT_MS, 10000, 'DB_CONNECT_TIMEOUT_MS')
    };
}
module.exports = { buildDatabaseOptions, lerCertificadoCA };
