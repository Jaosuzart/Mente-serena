'use strict';

/**
 * Verifica no Mercado Pago quais valores de assinatura existem hoje.
 *
 * Uso:
 *   node scripts/verificar-planos-mp.js
 *
 * O que ele faz:
 *   1. Mostra qual token esta sendo usado (teste ou producao) e os precos do plans.js.
 *   2. Lista as assinaturas (preapproval) da conta, com valor e status.
 *   3. Aponta divergencia entre o preco do site e o que foi cobrado de fato.
 *
 * Nao altera nada no Mercado Pago: apenas leitura.
 */

require('../src/config/load-env');

const { getPlan, PLANS } = require('../src/config/plans');

const API = 'https://api.mercadopago.com';
const token = process.env.MP_ACCESS_TOKEN;

const COR = {
    ok: '\x1b[32m',
    aviso: '\x1b[33m',
    erro: '\x1b[31m',
    forte: '\x1b[1m',
    fraco: '\x1b[90m',
    fim: '\x1b[0m'
};

function linha(char = '-') {
    return char.repeat(72);
}

function brl(valor) {
    const n = Number(valor);
    if (!Number.isFinite(n)) return 'valor invalido';
    return 'R$ ' + n.toFixed(2).replace('.', ',');
}

async function chamarApi(caminho) {
    const resposta = await fetch(`${API}${caminho}`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    const corpo = await resposta.json().catch(() => ({}));
    return { ok: resposta.ok, status: resposta.status, corpo };
}

function valorDoPlano(plan) {
    return Number(plan.price);
}

function extrairValor(preapproval) {
    const auto = preapproval?.auto_recurring || {};
    const valor = auto.transaction_amount;
    return valor === undefined || valor === null ? null : Number(valor);
}

function statusLegivel(status) {
    const mapa = {
        authorized: 'ativa',
        pending: 'pendente',
        paused: 'pausada',
        cancelled: 'cancelada',
        finished: 'encerrada'
    };
    return mapa[status] || status || 'desconhecido';
}

async function main() {
    console.log(linha('='));
    console.log(`${COR.forte}VERIFICACAO DE PLANOS - MERCADO PAGO${COR.fim}`);
    console.log(linha('='));
    console.log();

    if (!token) {
        console.log(`${COR.erro}MP_ACCESS_TOKEN nao encontrado.${COR.fim}`);
        console.log('Defina a variavel em .env.development ou .env e rode de novo.');
        process.exitCode = 1;
        return;
    }

    const ehTeste = String(token).startsWith('TEST-');
    console.log(`Token: ${ehTeste ? 'TESTE (nao cobra de verdade)' : 'PRODUCAO (cobra de verdade)'}`);
    console.log(`Ambiente: ${process.env.NODE_ENV || 'nao definido'}`);
    console.log();

    // ---- 1. Precos definidos no site ----
    console.log(`${COR.forte}1. PRECOS DEFINIDOS NO SITE (src/config/plans.js)${COR.fim}`);
    console.log(linha());
    console.log('Plano        Valor no site');
    console.log(linha());
    const planos = Object.values(PLANS);
    for (const plan of planos) {
        console.log(`${plan.id.padEnd(12)} ${brl(valorDoPlano(plan)).padStart(13)}   ${COR.fraco}(${plan.name})${COR.fim}`);
    }
    console.log();

    // ---- 2. Assinaturas existentes no Mercado Pago ----
    console.log(`${COR.forte}2. ASSINATURAS NA CONTA DO MERCADO PAGO${COR.fim}`);
    console.log(linha());

    const { ok, status, corpo } = await chamarApi('/preapproval/search?limit=50');

    if (!ok) {
        console.log(`${COR.erro}Falha ao consultar a API (HTTP ${status}).${COR.fim}`);
        if (status === 401 || status === 403) {
            console.log('O token parece invalido ou sem permissao de leitura de assinaturas.');
        } else if (corpo?.message) {
            console.log(`Detalhe: ${corpo.message}`);
        }
        process.exitCode = 1;
        return;
    }

    const resultados = corpo?.results || [];
    if (resultados.length === 0) {
        console.log(`${COR.aviso}Nenhuma assinatura encontrada nesta conta.${COR.fim}`);
        console.log();
        console.log('Isso e esperado se voce nunca vendeu: cada compra cria uma');
        console.log('assinatura nova com o valor vigente na hora. Nesse caso os');
        console.log('precos do site sao os que valem na proxima venda.');
        console.log();
        console.log(linha('='));
        console.log('Nada a corrigir.');
        return;
    }

    console.log(`${resultados.length} assinatura(s) encontrada(s).`);
    console.log();

    let divergencias = 0;
    const porValor = new Map();

    for (const item of resultados) {
        const valor = extrairValor(item);
        const motivo = item.reason || '(sem descricao)';
        const ativa = item.status === 'authorized';
        const chave = valor === null ? 'sem valor' : valor.toFixed(2);
        porValor.set(chave, (porValor.get(chave) || 0) + 1);

        const marca = ativa ? `${COR.ok}ATIVA${COR.fim}` : `${COR.fraco}${statusLegivel(item.status)}${COR.fim}`;
        console.log(`${marca}  ${brl(valor).padStart(12)}  ${COR.fraco}${String(item.id).slice(0, 22)}${COR.fim}`);
        console.log(`${COR.fraco}        ${motivo}${COR.fim}`);
    }

    console.log();
    console.log(`${COR.forte}3. DIVERGENCIAS${COR.fim}`);
    console.log(linha());

    // Compara valores cobrados com os valores atuais do site.
    const valoresSite = new Set(planos.map(p => valorDoPlano(p).toFixed(2)));
    const agrupado = [...porValor.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));

    for (const [valor, quantidade] of agrupado) {
        const conhecido = valoresSite.has(valor);
        if (conhecido) {
            console.log(`${COR.ok}OK${COR.fim}      ${brl(valor).padStart(12)}  ${quantidade} assinatura(s) - valor bate com o site`);
        } else {
            divergencias += 1;
            console.log(`${COR.erro}ANTIGO${COR.fim}  ${brl(valor).padStart(12)}  ${quantidade} assinatura(s) - nao corresponde a nenhum plano atual`);
        }
    }

    console.log();
    if (divergencias > 0) {
        console.log(`${COR.aviso}Existem assinaturas com valores antigos.${COR.fim}`);
        console.log('Assinaturas ja criadas mantem o valor original ate serem');
        console.log('canceladas ou atualizadas individualmente no painel.');
    } else {
        console.log(`${COR.ok}Todas as assinaturas usam os valores atuais do site.${COR.fim}`);
    }

    console.log();
    console.log(linha('='));
    if (divergencias > 0) {
        console.log(`${COR.aviso}RESUMO: ${divergencias} valor(es) fora do padrao atual.${COR.fim}`);
        console.log('Novas compras ja usam os precos do site (30 / 40 / 60).');
        console.log('Assinaturas antigas continuam no valor original.');
    } else {
        console.log(`${COR.ok}RESUMO: tudo certo, nenhuma divergencia.${COR.fim}`);
    }
    console.log('Leitura apenas. Nada foi alterado no Mercado Pago.');
}

main().catch(erro => {
    console.error('Erro inesperado:', erro.message);
    process.exitCode = 1;
});
