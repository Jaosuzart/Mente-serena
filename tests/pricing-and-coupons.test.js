/**
 * Garante que o checkout não mostra um preço diferente do que a API cobra.
 *
 * Histórico: src/frontend/js/checkout.js tinha uma cópia fixa dos preços
 * ({ mensal1: 20, mensal2: 30, mensal3: 40 }) enquanto src/config/plans.js
 * cobrava 30/40/60. O cliente via R$ 20 e o Mercado Pago cobrava R$ 30.
 *
 * Correção definitiva: o checkout passou a buscar o catálogo em
 * GET /api/v1/subscriptions/plans. Os valores que sobraram no arquivo são
 * apenas reserva para quando a chamada falhar, e precisam continuar iguais.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { PLANS } = require('../src/config/plans');

const CAMINHO_CHECKOUT = path.join(__dirname, '..', 'src', 'frontend', 'js', 'checkout.js');

/** Plano cujo preço cobrado na contratação é zero (só depois passa a cobrar). */
const PLANO_GRATIS_NA_ENTRADA = 'trial';

function lerFonteDoCheckout() {
    return fs.readFileSync(CAMINHO_CHECKOUT, 'utf8');
}

test('checkout busca os preços na API (fonte única de verdade)', () => {
    const fonte = lerFonteDoCheckout();

    assert.match(
        fonte,
        /\/api\/v1\/subscriptions\/plans/,
        'O checkout precisa consultar /api/v1/subscriptions/plans para exibir os preços.'
    );

    assert.match(
        fonte,
        /carregarPlanos\s*\(\s*\)/,
        'carregarPlanos() precisa ser chamada ao abrir o checkout.'
    );
});

test('valores de reserva do checkout são iguais aos planos da API', () => {
    const fonte = lerFonteDoCheckout();
    const bloco = fonte.match(/let\s+planos\s*=\s*\{([\s\S]*?)\};/);

    assert.ok(bloco, 'objeto de reserva "planos" não encontrado em checkout.js');

    const precosReserva = {};
    for (const par of bloco[1].split(',')) {
        const chave = (par.split(':')[0] || '').trim().replace(/^['"]|['"]$/g, '');
        if (!chave) continue;
        const preco = par.match(/price:\s*(\d+(?:\.\d+)?)/);
        if (preco) precosReserva[chave] = Number(preco[1]);
    }

    for (const plano of Object.values(PLANS)) {
        const esperado = plano.id === PLANO_GRATIS_NA_ENTRADA ? 0 : plano.price;

        assert.equal(
            precosReserva[plano.id],
            esperado,
            `Reserva divergente no plano "${plano.id}": checkout mostra R$ ${precosReserva[plano.id]} e a API cobra R$ ${esperado}`
        );
    }
});

test('preços exibidos no HTML do checkout também seguem a API', () => {
    const html = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'frontend', 'checkout.html'),
        'utf8'
    );

    for (const plano of Object.values(PLANS)) {
        if (plano.id === PLANO_GRATIS_NA_ENTRADA) continue;

        const valorHtml = plano.price.toFixed(2).replace('.', ',');
        const trechoPlano = html.split(`value="${plano.id}"`)[1];
        assert.ok(trechoPlano, `plano ${plano.id} não encontrado no checkout.html`);

        const label = trechoPlano.slice(0, 400);
        assert.ok(
            label.includes(valorHtml),
            `checkout.html mostra preço diferente de R$ ${valorHtml} para ${plano.id}`
        );
    }
});

test('aplicarDesconto calcula o valor final corretamente', () => {
    const { aplicarDesconto } = require('../src/services/checkout/couponService');

    assert.equal(aplicarDesconto(30, 10), 27);
    assert.equal(aplicarDesconto(40, 10), 36);
    assert.equal(aplicarDesconto(60, 10), 54);
    assert.equal(aplicarDesconto(30, 0), 30, 'sem desconto deve manter o preço');
    assert.equal(aplicarDesconto(30, null), 30);
});
