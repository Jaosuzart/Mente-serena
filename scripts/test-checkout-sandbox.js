/**
 * Teste de FLUXO DE CHECKOUT em sandbox do Mercado Pago.
 *
 * SEGURO: usa a conta de teste (tag test_user). Nenhum dinheiro real.
 * Nao altera o banco de producao: cria apenas um pedido e uma preferencia.
 *
 * Uso:  node scripts/test-checkout-sandbox.js [plano] [metodo]
 *   plano:  mensal1 | mensal2 | mensal3 | trial   (padrao: mensal1)
 *   metodo: credit_card | pix | boleto | todos     (padrao: credit_card)
 */
require('../src/config/load-env');

const { MercadoPagoConfig, Preference, Payment } = require('mercadopago');
const { getPlan, listPlans } = require('../src/config/plans');
const { getPaymentMethodConfig } = require('../src/services/checkout/paymentService');

const planoId = process.argv[2] || 'mensal1';
const metodo = process.argv[3] || 'credit_card';

const linha = () => console.log('-'.repeat(62));

function mascarar(valor) {
    const t = String(valor || '');
    return t.length <= 10 ? '***' : `${t.slice(0, 9)}...${t.slice(-3)}`;
}

async function main() {
    linha();
    console.log('TESTE DE CHECKOUT — MERCADO PAGO SANDBOX');
    linha();

    // 1. Credencial
    const token = process.env.MP_ACCESS_TOKEN;
    if (!token) {
        console.error('MP_ACCESS_TOKEN ausente. Abortado.');
        process.exitCode = 1;
        return;
    }
    console.log('1. Credencial:', mascarar(token));

    // 2. Identifica a conta dona do token (leitura, nao cobra)
    const meResp = await fetch('https://api.mercadopago.com/users/me', {
        headers: { Authorization: `Bearer ${token}` }
    });
    const me = await meResp.json();
    if (!meResp.ok) {
        console.error('   Credencial invalida:', me.message);
        process.exitCode = 1;
        return;
    }
    const ehTeste = (me.tags || []).includes('test_user');
    console.log(`   Conta: ${me.nickname} | ID ${me.id} | site ${me.site_id}`);
    console.log(`   Ambiente: ${ehTeste ? 'SANDBOX (conta de teste)' : '*** PRODUCAO — RISCO REAL ***'}`);
    if (!ehTeste) {
        console.error('\n   ABORTADO: a conta nao tem a tag test_user. Nenhuma cobranca foi criada.');
        process.exitCode = 1;
        return;
    }

    // 3. Plano e valor
    const plano = getPlan(planoId);
    if (!plano) {
        console.error('');
        console.error(`  ERRO: o plano "${planoId}" nao existe.`);
        console.error('  Planos validos (copie exatamente):');
        for (const p of listPlans()) {
            console.error(`    ${p.id.padEnd(9)} -> ${p.name} (R$ ${Number(p.price).toFixed(2)})`);
        }
        console.error('');
        process.exitCode = 1;
        return;
    }
    linha();
    console.log('2. Plano:', plano.name);
    console.log('   Valor esperado: R$', Number(plano.price).toFixed(2).replace('.', ','));
    console.log('   Produto:', plano.productId);

    // 4. Cria a preferencia (equivale a abrir o checkout)
    const client = new MercadoPagoConfig({ accessToken: token, options: { timeout: 15000 } });
    const preference = new Preference(client);
    const orderId = `sandbox-${Date.now()}`;

    let pref;
    try {
        pref = await preference.create({
            body: {
                items: [{
                    id: plano.productId,
                    title: plano.title,
                    quantity: 1,
                    unit_price: Number(plano.price),
                    currency_id: 'BRL'
                }],
                payer: { email: 'comprador.teste@testuser.com' },
                external_reference: orderId,
                payment_methods: getPaymentMethodConfig(metodo),
                back_urls: {
                    success: 'https://menteserena.life/sucesso.html',
                    failure: 'https://menteserena.life/falha.html',
                    pending: 'https://menteserena.life/pendente.html'
                },
                auto_return: 'approved',
                statement_descriptor: 'MENTE SERENA'
            }
        });
    } catch (erro) {
        console.error('\n   FALHA ao criar a preferencia:', erro.message);
        if (erro.cause) console.error('   Detalhe:', JSON.stringify(erro.cause).slice(0, 400));
        process.exitCode = 1;
        return;
    }

    linha();
    console.log('3. Preferencia criada com sucesso');
    console.log('   ID:', pref.id);
    console.log('   order_id (external_reference):', orderId);
    console.log('   Link do checkout:', pref.init_point);
    console.log('   Sandbox:', pref.sandbox_init_point || '(nao retornado)');

    // 5. Confere o valor de volta
    const valorMP = Number(pref.items?.[0]?.unit_price);
    const valorOK = Math.abs(valorMP - Number(plano.price)) <= 0.01;
    linha();
    console.log('4. Conferencia do valor');
    console.log('   Enviado: R$', Number(plano.price).toFixed(2), '| Recebido do MP: R$', valorMP.toFixed(2));
    console.log('   Resultado:', valorOK ? 'OK — valores batem' : '*** DIVERGENCIA ***');

    // 6. Meios de pagamento disponiveis na preferencia
    const excluidos = (pref.payment_methods?.excluded_payment_types || []).map(p => p.id);
    linha();
    console.log('5. Metodo solicitado:', metodo);
    console.log('   Tipos excluidos:', excluidos.length ? excluidos.join(', ') : '(nenhum)');

    linha();
    console.log('PROXIMO PASSO MANUAL (nao automatizavel com seguranca):');
    console.log('   Abra o link do checkout acima, pague com o usuario de teste');
    console.log('   e o webhook deve mudar o pedido para "aprovado".');
    linha();
}

main().catch(e => {
    console.error('Erro inesperado:', e.message);
    process.exitCode = 1;
});
