const fs = require('node:fs');
const dotenv = require('dotenv');
const { buildDatabaseOptions } = require('./database-options');

/** Host válido: sem protocolo, sem usuário/senha, sem caminho. */
function hostTemFormatoInvalido(host) {
    return /:\/\//.test(host) || host.includes('@') || host.includes('/') || host.includes('?');
}

function validateTestEnvironment(env) {
    const missing = [];
    if (env.NODE_ENV !== 'test') missing.push('NODE_ENV=test');
    if (env.WHATSAPP_ENABLED !== 'false') missing.push('WHATSAPP_ENABLED=false');

    if (env.DATABASE_URL) {
        try {
            const uri = new URL(env.DATABASE_URL);
            if (uri.protocol !== 'mysql:' || !uri.hostname || uri.pathname.length < 2) {
                missing.push('DATABASE_URL válida');
            }
        } catch { missing.push('DATABASE_URL válida'); }
    } else {
        for (const key of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
            if (!env[key]?.trim() || env[key] === 'usuario_de_teste') missing.push(key);
        }

        // DB_HOST com URL completa é o erro mais comum: a conexão falha com
        // "getaddrinfo ENOTFOUND" e parece problema de rede. Avisamos antes.
        if (env.DB_HOST?.trim() && hostTemFormatoInvalido(env.DB_HOST.trim())) {
            missing.push(
                'DB_HOST deve conter apenas o host (sem mysql://, sem usuário, sem senha). ' +
                'Para usar a URL completa, informe DATABASE_URL'
            );
        }

        if (env.DB_SSL === 'false' && /aivencloud\.com$/i.test(env.DB_HOST?.trim() || '')) {
            missing.push('DB_SSL=true (o banco da Aiven exige TLS)');
        }
    }

    if (!env.MP_ACCESS_TOKEN?.startsWith('TEST-')) {
        missing.push('MP_ACCESS_TOKEN de teste (prefixo TEST-)');
    }
    if (missing.length) {
        throw new Error(`Configure .env.test.local: ${missing.join(', ')}. Nenhuma conexão externa foi iniciada.`);
    }
    return { database: buildDatabaseOptions(env), accessToken: env.MP_ACCESS_TOKEN };
}

function loadTestEnvironment(file = '.env.test.local') {
    if (!fs.existsSync(file)) {
        throw new Error('Crie .env.test.local a partir de .env.test.example e preencha as credenciais de teste.');
    }
    return validateTestEnvironment(dotenv.parse(fs.readFileSync(file)));
}

module.exports = { loadTestEnvironment, validateTestEnvironment, hostTemFormatoInvalido };
