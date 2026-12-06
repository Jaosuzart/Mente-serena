/**
 * Garante que os preços exibidos no checkout são os mesmos cobrados pela API.
 *
 * Motivo: src/frontend/js/checkout.js tem uma cópia de PRECOS para mostrar o
 * valor no botão. Se essa cópia divergir de src/config/plans.js, o cliente vê
 * um preço e o Mercado Pago cobra outro — erro grave em produto financeiro.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { PLANS } = require('../src/config/plans');

function lerPrecosDoFrontend() {
    const caminho = path.join(__dirname, '..', 'src', 'frontend', 'js', 'checkout.js');
    const fonte = fs.readFileSync(caminho, 'utf8');
    const match = fonte.match(/const\s+PRECOS\s*=\s*\{([^}]*)\}/);

    assert.ok(match, 'PRECOS não encontrado em src/frontend/js/checkout.js');

    const precos = {};
    for (const par of match[1].split(',')) {
        const [chave, valor] = par.split(':').map(parte => parte && parte.trim());
        if (!chave) continue;
        precos[chave] = Number(valor);
    }
    return precos;
}

/** Planos cobrados na hora da contratação. O trial tem preço 0 hoje. */
const PLANO_GRATIS_NA_ENTRADA = 'trial';

test('preços do checkout são iguais aos planos da API', () => {
    const precosFrontend = lerPrecosDoFrontend();

    for (const plano of Object.values(PLANS)) {
        const esperado = plano.id === PLANO_GRATIS_NA_ENTRADA ? 0 : plano.price;

        assert.equal(
            precosFrontend[plano.id],
            esperado,
            `Preço divergente no plano "${plano.id}": checkout mostra R$ ${precosFrontend[plano.id]} e a API cobra R$ ${esperado}`
        );
    }
});

test('cupons de desconto existem e estão ativos', () => {
    const { CUPONS_DISPONIVEIS } = require('../src/services/checkout/couponService');
    const codigos = Object.keys(CUPONS_DISPONIVEIS);

    assert.ok(codigos.length > 0, 'nenhum cupom cadastrado');

    for (const codigo of codigos) {
        const cupom = CUPONS_DISPONIVEIS[codigo];
        assert.equal(cupom.ativo, true, `cupom ${codigo} está inativo`);
        assert.equal(codigo, codigo.toUpperCase(), `cupom ${codigo} deve ser escrito em maiúsculas`);
        assert.ok(cupom.desconto > 0 && cupom.desconto < 100, `desconto inválido em ${codigo}`);
        assert.ok(typeof cupom.descricao === 'string' && cupom.descricao.length > 0);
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
