const fs = require('node:fs');
const dotenv = require('dotenv');
const { buildDatabaseOptions, resolverCliente } = require('./database-options');

/** Host válido: sem protocolo, sem usuário/senha, sem caminho. */
function hostTemFormatoInvalido(host) {
    return /:\/\//.test(host) || host.includes('@') || host.includes('/') || host.includes('?');
}

/** Hosts que exigem TLS obrigatoriamente. */
function hostExigeTls(host, client) {
    if (!host) return false;
    const h = host.toLowerCase();
    if (client === 'pg') {
        return /(^|\.)(supabase\.co|supabase\.com)$/.test(h) || h.endsWith('.pooler.supabase.com');
    }
    return /aivencloud\.com$/i.test(h);
}

/** Nome legível do banco por driver, para mensagens de erro. */
function descricaoCliente(client) {
    return client === 'pg' ? 'Postgres (Supabase)' : 'MySQL (Aiven)';
}

/**
 * Resolve o cliente e valida a configuração de conexão.
 * Retorna { client } ou preenche `missing` com a lista de problemas.
 */
function validarConexao(env, missing) {
    let client;
    try {
        client = resolverCliente(env);
    } catch (error) {
        missing.push(error.message);
        return null;
    }

    if (env.DATABASE_URL) {
        try {
            const uri = new URL(env.DATABASE_URL);
            const protocolosAceitos = client === 'pg'
                ? ['postgres:', 'postgresql:']
                : ['mysql:'];
            if (!protocolosAceitos.includes(uri.protocol) || !uri.hostname || uri.pathname.length < 2) {
                missing.push(`DATABASE_URL válida para ${descricaoCliente(client)}`);
            }
        } catch {
            missing.push('DATABASE_URL válida');
        }
        return client;
    }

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

    if (env.DB_SSL === 'false' && hostExigeTls(env.DB_HOST?.trim(), client)) {
        missing.push(`DB_SSL=true (o banco ${descricaoCliente(client)} exige TLS)`);
    }

    return client;
}

function validateTestEnvironment(env) {
    const missing = [];
    const avisos = [];
    if (env.NODE_ENV !== 'test') missing.push('NODE_ENV=test');
    if (env.WHATSAPP_ENABLED !== 'false') missing.push('WHATSAPP_ENABLED=false');

    const client = validarConexao(env, missing);

    // O banco de teste não pode ser o de produção.
    if (env.DB_NAME?.trim() && env.DB_NAME.trim() === env.DB_NAME_PRODUCAO?.trim()) {
        missing.push('DB_NAME de teste diferente do banco de produção');
    }

    // Token do Mercado Pago: credencial de teste é obrigatória. Token de
    // produção NÃO entra nos testes — ele cobra de verdade. Nesse caso os
    // testes do Mercado Pago são pulados, mas os de banco continuam rodando.
    const token = env.MP_ACCESS_TOKEN?.trim() || '';
    let mercadoPago = null;
    if (token.startsWith('TEST-')) {
        mercadoPago = token;
    } else if (token.startsWith('APP_USR-')) {
        avisos.push(
            'MP_ACCESS_TOKEN é de PRODUÇÃO (APP_USR-). Os testes de Mercado Pago serão ' +
            'PULADOS para não gerar cobrança real. Use as credenciais de teste (TEST-).'
        );
    } else {
        missing.push('MP_ACCESS_TOKEN (use a credencial de teste, prefixo TEST-)');
    }

    if (missing.length) {
        throw new Error(`Configure .env.test.local: ${missing.join(', ')}. Nenhuma conexão externa foi iniciada.`);
    }

    return {
        client,
        database: buildDatabaseOptions(env),
        accessToken: mercadoPago,
        avisos
    };
}

function loadTestEnvironment(file = '.env.test.local') {
    if (!fs.existsSync(file)) {
        throw new Error('Crie .env.test.local a partir de .env.test.example e preencha as credenciais de teste.');
    }
    return validateTestEnvironment(dotenv.parse(fs.readFileSync(file)));
}

module.exports = { loadTestEnvironment, validateTestEnvironment, hostTemFormatoInvalido };