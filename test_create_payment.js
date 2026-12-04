const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const https = require('https');
const crypto = require('crypto');

const TEST_ENV_PATH = path.join(__dirname, '.env.test.local');

function loadTestEnvironment() {
    if (!fs.existsSync(TEST_ENV_PATH)) {
        throw new Error('Crie .env.test.local com credenciais e comprador de teste antes de executar. Nenhum pagamento foi enviado.');
    }

    const env = dotenv.parse(fs.readFileSync(TEST_ENV_PATH));

    if (!env.MP_ACCESS_TOKEN || !env.MP_ACCESS_TOKEN.startsWith('TEST-')) {
        throw new Error('MP_ACCESS_TOKEN em .env.test.local precisa ser uma credencial TEST-. Nenhum pagamento foi enviado.');
    }
    if (!env.MP_PUBLIC_KEY || !env.MP_PUBLIC_KEY.startsWith('TEST-')) {
        throw new Error('MP_PUBLIC_KEY em .env.test.local precisa ser uma credencial TEST-. Nenhum pagamento foi enviado.');
    }
    if (!env.MP_TEST_BUYER_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.MP_TEST_BUYER_EMAIL)) {
        throw new Error('Configure MP_TEST_BUYER_EMAIL com o email da conta compradora de teste. Nenhum pagamento foi enviado.');
    }

    return env;
}

function makeRequest(options, data) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body || '{}') }));
        });
        req.on('error', reject);
        if (data) req.write(JSON.stringify(data));
        req.end();
    });
}

async function main() {
    const env = loadTestEnvironment();
    const accessToken = env.MP_ACCESS_TOKEN;
    const publicKey = env.MP_PUBLIC_KEY;

    const cardRes = await makeRequest({
        hostname: 'api.mercadopago.com',
        path: `/v1/card_tokens?public_key=${encodeURIComponent(publicKey)}`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        card_number: env.MP_TEST_CARD_NUMBER || '4235647728025682',
        expiration_month: Number(env.MP_TEST_CARD_EXP_MONTH || 11),
        expiration_year: Number(env.MP_TEST_CARD_EXP_YEAR || 2030),
        security_code: env.MP_TEST_CARD_CVV || '123',
        cardholder: {
            name: env.MP_TEST_CARD_HOLDER || 'APRO',
            identification: { type: 'CPF', number: env.MP_TEST_CPF || '12345678909' }
        }
    });

    const tokenId = cardRes.body.id;
    if (cardRes.status < 200 || cardRes.status >= 300 || !tokenId) {
        throw new Error(`Falha ao tokenizar cartão: ${JSON.stringify(cardRes.body)}`);
    }

    const orderId = crypto.randomUUID();
    const payerEmail = env.MP_TEST_BUYER_EMAIL.trim().toLowerCase();

    const payRes = await makeRequest({
        hostname: 'api.mercadopago.com',
        path: '/v1/payments',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
            'X-Idempotency-Key': crypto.randomUUID()
        }
    }, {
        transaction_amount: 5.00,
        token: tokenId,
        description: 'Mente Serena Teste',
        installments: 1,
        payment_method_id: 'visa',
        statement_descriptor: 'MENTESERENA',
        payer: {
            email: payerEmail,
            first_name: 'Teste',
            last_name: 'Comprador',
            identification: { type: 'CPF', number: env.MP_TEST_CPF || '12345678909' },
            address: {
                zip_code: '40110040',
                street_name: 'Rua Teste',
                street_number: 100,
                neighborhood: 'Centro',
                city: 'Salvador',
                federal_unit: 'BA'
            }
        },
        external_reference: orderId,
        additional_info: {
            items: [{
                id: 'test-item',
                title: 'Mente Serena - Teste',
                quantity: 1,
                unit_price: 5.00
            }],
            payer: {
                first_name: 'Teste',
                last_name: 'Comprador',
                registration_date: '2026-01-01T00:00:00.000-03:00'
            }
        }
    });

    if (payRes.status < 200 || payRes.status >= 300 || !payRes.body.id) {
        throw new Error(`Mercado Pago recusou o pagamento de teste (HTTP ${payRes.status}): ${payRes.body.message || payRes.body.status_detail || 'resposta inválida'}`);
    }

    console.log('\nHTTP Status:', payRes.status);
    console.log('Payment ID (MP):', payRes.body.id);
    console.log('Status:', payRes.body.status);
    console.log('Status Detail:', payRes.body.status_detail);
    console.log('SaaS order_id (external_reference):', payRes.body.external_reference || orderId);
    console.log('Merchant Order ID (MP order.id):', payRes.body.order?.id ?? 'N/A');
    console.log('Date:', payRes.body.date_created);

    if (payRes.body.status === 'approved') {
        console.log('\n✅ PAGAMENTO APROVADO!');
        console.log('order_id do SaaS (usar em sucesso.html / aulas.html):', payRes.body.external_reference || orderId);
        console.log('payment_id do Mercado Pago:', payRes.body.id);
    } else {
        console.log('\n⚠️ Pagamento não aprovado:', payRes.body.status_detail || payRes.body.message);
        console.log('Observação: cartões de teste exigem credenciais de teste (TEST-...) ou comprador de teste homologado.');
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
