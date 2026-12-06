/**
 * Validação de ambiente no boot do servidor.
 *
 * Regra: falhar rápido e com mensagem clara ANTES de abrir porta ou conectar
 * ao banco. Assim o processo não sobe "meio quebrado".
 *
 * Uso: src/server.js chama assertEnv() logo no início de start().
 * Retorno: objeto normalizado (port numérico, flags booleanas) — evita leitura
 * crua de process.env espalhada pelo código.
 */

// Valores que aparecem nos arquivos de exemplo e NUNCA devem ir para produção.
const VALORES_INSEGUROS = new Set([
    'troque-por-um-valor-aleatorio-de-64-caracteres-ou-mais-aqui-0000',
    'troque-por-outro-valor-aleatorio-diferente-do-jwt-secret-0',
    'troque-por-um-token-aleatorio',
    'sua-senha-aqui',
    'seu-access-token-aqui',
    'APP_USR-seu-access-token-aqui',
    'seu-webhook-secret-aqui',
    'seu-client-id',
    'seu-client-secret',
    'usuario_de_teste'
]);

// Tamanho mínimo aceitável para segredos de assinatura.
const TAMANHO_MINIMO_SEGREDO = 32;

// Bounds aceitáveis para cada inteiro. Fecha o furo de aceitar valores absurdos
// (ex.: DB_CONNECT_TIMEOUT_MS=9999999999) que passavam na validação anterior.
const LIMITES_INTEIROS = {
    FREE_SPOTS_LIMIT:     { min: 1,    max: 10000 },
    DB_CONN_LIMIT:        { min: 1,    max: 100 },
    DB_QUEUE_LIMIT:       { min: 0,    max: 1000 },
    DB_CONNECT_TIMEOUT_MS:{ min: 1000, max: 60000 },
};

const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'];

function estaVazio(value) {
    return typeof value !== 'string' || value.trim() === '';
}

function ehValorInseguro(value) {
    return VALORES_INSEGUROS.has(String(value).trim());
}

function ehSegredoFraco(value) {
    const texto = String(value).trim();
    if (texto.length < TAMANHO_MINIMO_SEGREDO) return true;
    if (ehValorInseguro(texto)) return true;
    // Segredo repetido (ex.: "aaaa...") não tem entropia real.
    return new Set(texto).size < 10;
}

function validarUrl(value, nome, errors) {
    try {
        const url = new URL(value);
        if (!url.protocol.startsWith('http')) {
            errors.push(`${nome} deve usar http ou https.`);
        }
    } catch {
        errors.push(`${nome} deve ser uma URL válida (ex.: https://menteserena.life).`);
    }
}

function normalizarInteiro(value, fallback) {
    if (estaVazio(value)) return fallback;
    return Number(value);
}

/**
 * Valida as variáveis obrigatórias do ambiente.
 * @param {NodeJS.ProcessEnv} env
 * @returns {object} ambiente normalizado (port numérico, flags booleanas).
 * @throws {Error} com a lista de problemas encontrados.
 */
function assertEnv(env = process.env) {
    const errors = [];
    const producao = env.NODE_ENV === 'production';

    // ── Segredos de assinatura ──────────────────────────────────────────────
    // JWT_SECRET é obrigatório. JWT_REFRESH_SECRET é opcional: quando ausente,
    // jwt.helper.js reaproveita o JWT_SECRET (ver src/helpers/jwt.helper.js).
    if (estaVazio(env.JWT_SECRET)) {
        errors.push('JWT_SECRET não está definido.');
    } else if (ehSegredoFraco(env.JWT_SECRET) && (producao || ehValorInseguro(env.JWT_SECRET))) {
        errors.push('JWT_SECRET usa um valor inseguro conhecido. Troque por um valor aleatório forte.');
    }

    if (!estaVazio(env.JWT_REFRESH_SECRET)) {
        if (env.JWT_REFRESH_SECRET === env.JWT_SECRET) {
            errors.push('JWT_REFRESH_SECRET deve ser diferente de JWT_SECRET.');
        } else if (ehSegredoFraco(env.JWT_REFRESH_SECRET) && producao) {
            errors.push('JWT_REFRESH_SECRET usa um valor inseguro conhecido. Troque por um valor aleatório forte.');
        }
    }

    // ── Banco de dados: DATABASE_URL ou os campos separados ──────────────────
    if (estaVazio(env.DATABASE_URL)) {
        for (const key of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
            if (estaVazio(env[key])) {
                errors.push(`${key} não está definido (ou configure DATABASE_URL).`);
            }
        }
    } else if (ehValorInseguro(env.DATABASE_URL)) {
        errors.push('DATABASE_URL usa um valor de exemplo. Informe a conexão real.');
    }

    // ── Mercado Pago ────────────────────────────────────────────────────────
    const tokenMp = env.MP_ACCESS_TOKEN;
    if (producao) {
        if (estaVazio(tokenMp)) {
            errors.push('MP_ACCESS_TOKEN não está definido.');
        } else if (!tokenMp.startsWith('APP_USR-')) {
            errors.push('MP_ACCESS_TOKEN deve ser de produção (prefixo APP_USR-) quando NODE_ENV=production.');
        }
    }

    // ── URLs públicas ───────────────────────────────────────────────────────
    if (!estaVazio(env.FRONTEND_URL)) {
        validarUrl(env.FRONTEND_URL, 'FRONTEND_URL', errors);
        if (producao && env.FRONTEND_URL.trim().endsWith('/')) {
            errors.push('FRONTEND_URL não deve terminar com barra (/).');
        }
    }

    // ── Log ─────────────────────────────────────────────────────────────────
    if (!estaVazio(env.LOG_LEVEL) && !LOG_LEVELS.includes(env.LOG_LEVEL)) {
        errors.push(`LOG_LEVEL inválido (use: ${LOG_LEVELS.join(', ')}).`);
    }

    // ── Pesos e limites numéricos (com bounds) ──────────────────────────────
    for (const [key, { min, max }] of Object.entries(LIMITES_INTEIROS)) {
        if (estaVazio(env[key])) continue;
        const parsed = Number(env[key]);
        if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
            errors.push(`${key} deve ser um inteiro entre ${min} e ${max}.`);
        }
    }

    if (errors.length > 0) {
        throw new Error(
            'Configuração de ambiente inválida:\n' +
            errors.map(e => `  • ${e}`).join('\n') +
            '\n\nCorrija o arquivo .env (ou as variáveis do servidor) e tente novamente.'
        );
    }

    // Retorna o ambiente normalizado. Mantém compatibilidade com chamadas que
    // ignoravam o retorno (antes era `true`, agora é objeto — truthy também).
    return {
        nodeEnv: env.NODE_ENV || 'development',
        producao,
        port: normalizarInteiro(env.PORT, 3000),
        whatsappEnabled: env.WHATSAPP_ENABLED === 'true',
        logLevel: env.LOG_LEVEL || (producao ? 'info' : 'debug'),
        frontendUrl: env.FRONTEND_URL || null,
        databaseUrl: env.DATABASE_URL || null,
        freeSpotsLimit: normalizarInteiro(env.FREE_SPOTS_LIMIT, 0),
        dbConnLimit: normalizarInteiro(env.DB_CONN_LIMIT, 10),
        dbQueueLimit: normalizarInteiro(env.DB_QUEUE_LIMIT, 0),
        dbConnectTimeoutMs: normalizarInteiro(env.DB_CONNECT_TIMEOUT_MS, 10000),
    };
}

module.exports = { assertEnv, VALORES_INSEGUROS };