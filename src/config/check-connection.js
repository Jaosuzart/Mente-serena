/**
 * Diagnóstico de conexão com o banco.
 *
 * Separado do boot para que o erro de credencial apareça com uma explicação
 * clara ("senha recusada", "host não encontrado") em vez de um stack trace
 * genérico que no Render vira apenas 502 Bad Gateway.
 */

/** Traduz os códigos mais comuns do Postgres/MySQL para português. */
function explicarCodigo(error) {
    const codigo = String(error?.code || '');
    const mapa = {
        // Postgres
        '28P01': 'Senha recusada pelo banco (password authentication failed). A senha do usuário na DATABASE_URL está errada.',
        '28000': 'O banco recusou o usuário informado (invalid authorization specification).',
        '3D000': 'O banco (database) informado na URL não existe.',
        '42P01': 'Uma tabela esperada não existe no banco.',
        '42501': 'O usuário do banco não tem permissão para esta operação.',
        '57P03': 'O banco ainda está subindo e não aceita conexões. Tente novamente em instantes.',
        '53300': 'O banco atingiu o limite de conexões simultâneas. Reduza DB_CONN_LIMIT ou use o pooler.',
        ECONNREFUSED: 'O banco recusou a conexão. Verifique host e porta (Supabase direto usa 5432; pooler usa 6543).',
        ENOTFOUND: 'O host do banco não foi encontrado. Provável erro de digitação na DATABASE_URL.',
        ETIMEDOUT: 'A conexão com o banco expirou. Confira se o projeto do Supabase não está pausado e a porta está correta.',
        ECONNRESET: 'A conexão com o banco foi interrompida. Normalmente é a rede ou o banco reiniciando.',
        EAI_AGAIN: 'Falha de DNS ao resolver o host do banco. Tente novamente.',
        // MySQL
        ER_ACCESS_DENIED_ERROR: 'Senha ou usuário do MySQL incorretos.',
        ER_BAD_DB_ERROR: 'O banco (database) informado não existe no MySQL.',
        // TLS
        SELF_SIGNED_CERT_IN_CHAIN: 'Cadeia de certificados TLS incompleta. Defina DB_SSL_CA com o certificado do provedor ou DB_SSL_REJECT_UNAUTHORIZED=false.'
    };
    return mapa[codigo] || null;
}

/**
 * Testa a conexão e devolve `{ ok, mensagem, detalhe }`.
 * Nunca lança: quem chama decide se aborta o boot.
 */
async function verificarConexao(pool) {
    try {
        const resultado = await pool.query('SELECT 1 AS ok');
        const linhas = resultado?.rows || resultado?.[0];
        return {
            ok: true,
            driver: pool.clientType,
            mensagem: `Conexão com o banco (${pool.clientType}) estabelecida.`,
            detalhe: Array.isArray(linhas) ? linhas[0] : linhas
        };
    } catch (error) {
        return {
            ok: false,
            driver: pool.clientType,
            // Mensagem original do driver é preservada: é o que aparece no log
            // do Render e o que permite buscar a causa em um buscador.
            mensagem: error?.message || 'Não foi possível conectar ao banco.',
            explicacao: explicarCodigo(error),
            erroOriginal: error,
            detalhe: {
                name: error?.name,
                message: error?.message,
                code: error?.code
            }
        };
    }
}

module.exports = { verificarConexao, explicarCodigo };
