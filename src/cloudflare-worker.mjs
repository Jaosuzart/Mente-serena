/**
 * Cloudflare Worker: serve os arquivos estáticos e encaminha as rotas de API
 * para o backend Express (definido em BACKEND_URL).
 *
 * IMPORTANTE: o IPN/Webhook do Mercado Pago também é encaminhado aqui,
 * para que o domínio público (menteserena.life) receba as notificações.
 */
const apiRoutes = [
    '/create_preference',
    '/validar_cupom',
    '/claim_free_spot',
    '/webhook',
    '/ipn',
    '/health',
    '/api'
];

function jsonUnavailable(message, status) {
    return Response.json({ success: false, error: message, message }, {
        status,
        headers: { 'Cache-Control': 'no-store' }
    });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        const isApiRoute = apiRoutes.some(route =>
            url.pathname === route || url.pathname.startsWith(`${route}/`)
        );

        if (!isApiRoute) {
            return env.ASSETS.fetch(request);
        }

        let backend;
        try {
            backend = new URL(env.BACKEND_URL);
            if (
                backend.protocol !== 'https:' ||
                backend.origin === url.origin ||
                backend.username ||
                backend.password ||
                backend.pathname !== '/' ||
                backend.search ||
                backend.hash
            ) {
                throw new Error('Invalid backend');
            }
        } catch {
            return jsonUnavailable(
                'O serviço de pagamento ainda não está configurado. Tente novamente mais tarde.',
                503
            );
        }

        const target = new URL(url.pathname + url.search, backend);
        const forwarded = new Request(target, request);
        forwarded.headers.delete('host');

        // Encaminha os cookies do visitante (cookie ms_refresh, ms_mp_state...).
        // Sem isso a sessão cai a cada requisição e o login "não cola".
        const incomingCookies = request.headers.get('cookie');
        if (incomingCookies) {
            forwarded.headers.set('cookie', incomingCookies);
        }

        try {
            // Nunca repetir POSTs de pagamento: um retry pode criar uma segunda assinatura.
            const response = await fetch(forwarded, {
                redirect: 'manual',
                signal: AbortSignal.timeout(30000)
            });

            // Preserva a assinatura do webhook para o backend validar o HMAC.
            return response;
        } catch {
            return jsonUnavailable(
                'Não foi possível conectar ao serviço de pagamento. Tente novamente mais tarde.',
                502
            );
        }
    }
};
