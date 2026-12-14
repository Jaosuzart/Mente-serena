/**
 * Regras de cupom de desconto.
 *
 * Fonte de verdade: tabela `cupons` (ver src/models/CupomModel.js).
 * O código aceito é normalizado (maiúsculas, sem espaços) e as regras de
 * validade, limite de usos e "só novo aluno" são aplicadas aqui, em um lugar
 * só — usado tanto pelo checkout quanto pelo webhook.
 */
const db = require('../../config/database');
const CupomModel = require('../../models/CupomModel');
const { isUsuarioNovo } = require('./userService');

const normalizarCodigo = CupomModel.normalizarCodigo;

/**
 * Consulta o cupom e devolve se ele é aplicável para este e-mail/plano.
 * Não reserva uso: a reserva é feita por `reservarUsoCupom`.
 */
async function validarCupom(email, codigoCupom) {
    if (!codigoCupom || typeof codigoCupom !== 'string' || !codigoCupom.trim()) {
        return { valido: false, desconto: 0, mensagem: 'Nenhum cupom informado.' };
    }

    const codigo = normalizarCodigo(codigoCupom);
    const cupom = await CupomModel.buscarPorCodigo(codigo);

    if (!cupom) {
        return { valido: false, desconto: 0, codigo, mensagem: 'Cupom inválido ou expirado.' };
    }

    const disponibilidade = CupomModel.podeSerUsado(cupom);
    if (!disponibilidade.ok) {
        return { valido: false, desconto: 0, codigo, mensagem: disponibilidade.motivo };
    }

    // Esquema real da tabela `cupons`: `percentual` e `valor_fixo`
    // (a coluna `desconto` do código antigo não existe mais).
    const percentual = Number(cupom.percentual ?? cupom.desconto ?? 0) || 0;
    const tipo = cupom.tipo || 'geral';

    if (tipo === 'novo_usuario') {
        const novo = await isUsuarioNovo(email);
        if (!novo) {
            return {
                valido: false,
                desconto: 0,
                codigo,
                mensagem: 'Este cupom é exclusivo para novos alunos.'
            };
        }
    }

    return {
        valido: true,
        desconto: percentual,
        codigo,
        tipo,
        mensagem: `✅ Cupom aplicado! ${percentual}% de desconto. (${cupom.descricao || codigo})`
    };
}

/**
 * Reserva um uso do cupom antes de criar a cobrança.
 * Chamado apenas depois de `validarCupom` retornar válido. Se a cobrança não
 * for criada, o checkout devolve a reserva com `liberarUsoCupom`.
 */
async function reservarUsoCupom(codigo, client = db) {
    return CupomModel.reservarUso(codigo, client);
}

async function liberarUsoCupom(codigo, client = db) {
    return CupomModel.liberarUso(codigo, client);
}

function aplicarDesconto(precoOriginal, percentual) {
    const preco = Number(precoOriginal);
    const taxa = Number(percentual);

    if (!Number.isFinite(preco)) return precoOriginal;
    if (!Number.isFinite(taxa) || taxa <= 0) return preco;

    return Number((preco - (preco * taxa) / 100).toFixed(2));
}

/**
 * Registra o uso do cupom em `uso_cupons` quando o pagamento é aprovado.
 * A chave única é o `order_id`, então webhooks repetidos não duplicam a linha.
 */
async function registrarUsoCupom(email, codigo, desconto, orderId) {
    if (!codigo || !orderId) return false;

    // Postgres: ON CONFLICT em vez de ON DUPLICATE KEY UPDATE.
    const [result] = await db.query(
        `INSERT INTO uso_cupons (email, cupom, desconto_aplicado, order_id)
         VALUES (?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
        [email, normalizarCodigo(codigo), Number(desconto) || 0, orderId]
    );

    return result.affectedRows > 0;
}

/**
 * Revalida o cupom no momento do pagamento aprovado.
 *
 * Antes o cupom era validado apenas na criação da cobrança: um cupom desativado
 * depois disso, ou com limite estourado, continuava valendo. Esta função é
 * chamada pelo webhook e informa se o cupom registrado no pedido ainda é
 * legítimo. Ela NÃO cancela a compra já paga — apenas devolve o diagnóstico
 * para registro e alerta (o dinheiro já foi recebido do cliente).
 */
async function revalidarCupomDoPedido({ email, codigo, descontoEsperado }) {
    if (!codigo) return { ok: true, motivo: null, ignorado: true };

    const cupom = await CupomModel.buscarPorCodigo(codigo);

    if (!cupom) {
        return { ok: false, motivo: 'cupom_inexistente' };
    }

    if (!Number(cupom.ativo)) {
        return { ok: false, motivo: 'cupom_desativado' };
    }

    if (cupom.tipo === 'novo_usuario') {
        const novo = await isUsuarioNovo(email);
        if (!novo) {
            return { ok: false, motivo: 'cupom_restrito_a_novo_aluno' };
        }
    }

    const percentualAtual = Number(cupom.percentual ?? cupom.desconto ?? 0) || 0;
    if (descontoEsperado !== null && descontoEsperado !== undefined
        && Number(descontoEsperado) !== percentualAtual) {
        return { ok: false, motivo: 'desconto_divergente' };
    }

    return { ok: true, motivo: null };
}

/** Usado por rotas administrativas e pela documentação. */
async function listarCupons() {
    return CupomModel.listarAtivos();
}

module.exports = {
    validarCupom,
    reservarUsoCupom,
    liberarUsoCupom,
    aplicarDesconto,
    registrarUsoCupom,
    revalidarCupomDoPedido,
    listarCupons,
    normalizarCodigo,
};
