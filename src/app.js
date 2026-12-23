require('./config/load-env');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const path = require('path');

const { errorHandler } = require('./errors/AppError');
const logger = require('./config/logger');

const checkoutRoutes = require('./routes/checkout.routes');
const webhookRoutes = require('./routes/webhook.routes');
const cupomRoutes = require('./routes/cupom.routes');
const whatsappRoutes = require('./routes/whatsapp.routes');
const freeSpotsRoutes = require('./routes/free_spots.routes');
const courseAdminRoutes = require('./routes/course-admin.routes');
const instructorRoutes = require('./routes/instructor.routes');
const coursePublicRoutes = require('./routes/course-public.routes');
const subscriptionRoutes = require('./routes/subscription.routes');
const authRoutes = require('./routes/auth.routes');
const contactRoutes = require('./routes/contact.routes');
const progressRoutes = require('./routes/progress.routes');

const app = express();

// Necessário para req.ip correto atrás de proxy (Cloudflare/Render).
app.set('trust proxy', 1);

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://sdk.mercadopago.com'],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
            connectSrc: ["'self'", 'https://api.mercadopago.com'],
            frameSrc: [
                "'self'",
                'https://www.mercadopago.com.br',
                'https://www.mercadopago.com',
                'https://www.youtube.com',
                'https://www.youtube-nocookie.com',
                'https://player.vimeo.com'
            ],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            frameAncestors: ["'self'"],
            formAction: ["'self'", 'https://www.mercadopago.com.br']
        }
    },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    },
    crossOriginEmbedderPolicy: false
}));

// Defesa em profundidade contra path traversal.
// O express.static já normaliza e bloqueia `../`, `....//`, `%2e%2e%2f` etc.
// (conferido no send 0.19.2), mas adicionamos uma checagem própria antes de
// qualquer rota dinâmica — se um dia alguém trocar o static por uma rota
// manual, o bloqueio continua valendo.
app.use((req, res, next) => {
    const alvo = `${req.path || ''}${req.url ? '' : ''}`;
    // Caminho bruto, ainda não decodificado pelo Express.
    const bruto = req.originalUrl || '';
    let decodificado = '';
    try {
        decodificado = decodeURIComponent(bruto);
    } catch (_) {
        return res.status(400).json({ success: false, error: 'Requisição inválida.' });
    }

    const suspeito = /(\.\.(\/|\\|$))|(%2e%2e)|(\/etc\/passwd)|(\bproc\/self\b)/i.test(decodificado)
        || /(\.\.(\/|\\|$))/.test(alvo);

    if (suspeito) {
        logger.warn({ path: bruto, ip: req.ip }, 'Requisição com caminho suspeito bloqueada');
        return res.status(400).json({ success: false, error: 'Requisição inválida.' });
    }

    return next();
});

// Arquivos de trabalho que não devem ser públicos.
// (`all_html.json` e `index.json` são cópias geradas do HTML; `whatsapp.html`
// é página interna.) Bloqueamos antes do express.static servir.
const ARQUIVOS_NAO_PUBLICOS = /(^|\/)(all_html\.json|index\.json|whatsapp\.html|settings\.json|package(-lock)?\.json)$/i;
app.use((req, res, next) => {
    if (ARQUIVOS_NAO_PUBLICOS.test(req.path || '')) {
        return res.status(404).json({ success: false, error: 'Rota não encontrada.' });
    }
    return next();
});

const normalizeOrigin = (value) => (typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '');

// Redirecionamento de domínio (opcional).
// Se um dia a marca migrar para outro domínio, basta definir
// CANONICAL_HOST (ex.: presencamagnetica.com.br) e CANONICAL_REDIRECT=true.
// O domínio antigo passa a responder 301 para o novo, sem quebrar link
// compartilhado. Sem essas variáveis, nada muda.
const canonicalHost = (process.env.CANONICAL_HOST || '').trim().toLowerCase();
const canonicalRedirect = String(process.env.CANONICAL_REDIRECT || '').toLowerCase() === 'true';
if (canonicalHost && canonicalRedirect) {
    app.use((req, res, next) => {
        const host = (req.headers.host || '').toLowerCase();
        if (host && host !== canonicalHost && host !== `www.${canonicalHost}`) {
            const destino = `https://${canonicalHost}${req.originalUrl || '/'}`;
            // 301: permanente. Preserva o caminho e a query (links de checkout).
            return res.redirect(301, destino);
        }
        return next();
    });
}

const configuredOrigins = [
    process.env.FRONTEND_URL,
    process.env.CORS_ORIGIN,
    process.env.NODE_ENV === 'production' ? 'https://menteserena.life' : 'http://localhost:3000',
    process.env.NODE_ENV === 'production' ? 'https://www.menteserena.life' : 'http://localhost:3001'
]
    .flatMap(v => (typeof v === 'string' ? v.split(',') : []))
    .map(normalizeOrigin)
    .filter(Boolean);

const allowedOrigins = new Set(configuredOrigins);

app.use(cors({
    origin(origin, callback) {
        // Requisições sem Origin (curl, webhook, same-origin) são permitidas.
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(normalizeOrigin(origin))) return callback(null, true);
        // Nega sem lançar erro: o navegador bloqueia e a API responde normalmente.
        return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-token', 'x-request-id']
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// Rate limit global — isenta webhook/IPN e assets estáticos.
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: 'Muitas requisições geradas por este IP. Tente novamente em 15 minutos.'
    },
    skip: (req) => (
        req.path === '/webhook' ||
        req.path === '/ipn' ||
        req.path.startsWith('/webhook/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/css/') ||
        req.path.startsWith('/js/') ||
        /\.(css|js|webp|png|jpg|jpeg|svg|ico|mp4|woff2?)$/i.test(req.path)
    )
});
app.use(globalLimiter);

// Rate limit específico para o webhook. O global isenta essas rotas (o Mercado
// Pago pode reenviar notificações), mas a rota precisa de um teto próprio:
// cada chamada anônima gera uma consulta à API do Mercado Pago.
const webhookLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Muitas notificações.' }
});
app.use('/webhook', webhookLimiter);
app.use('/ipn', webhookLimiter);

app.use(express.static(path.join(__dirname, 'frontend'), {
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
    setHeaders(res, filePath) {
        if (/\.(css|js)$/.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
    }
}));

// ─── Rotas legadas ───────────────────────────────────────────────────────────
app.use('/create_preference', checkoutRoutes);
app.use('/webhook', webhookRoutes);
app.use('/ipn', webhookRoutes); // IPN (Instant Payment Notification) do Mercado Pago
app.use('/validar_cupom', cupomRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/claim_free_spot', freeSpotsRoutes);

// ─── Rotas versionadas ───────────────────────────────────────────────────────
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/admin/courses', courseAdminRoutes);
app.use('/api/v1/instructor/courses', instructorRoutes);
app.use('/api/v1/courses', coursePublicRoutes);
app.use('/api/v1/subscriptions', subscriptionRoutes);
app.use('/api/v1/contact', contactRoutes);
app.use('/api/v1/progress', progressRoutes);

// ─── Health check ────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

// ─── 404 ─────────────────────────────────────────────────────────────────────
app.use((req, res) => {
    const wantsJson = req.path.startsWith('/api/') ||
        req.path.startsWith('/webhook') ||
        req.path.startsWith('/ipn') ||
        !req.accepts('html');

    if (wantsJson) {
        return res.status(404).json({ success: false, error: 'Rota não encontrada.', message: 'Rota não encontrada.' });
    }
    return res.status(404).sendFile(path.join(__dirname, 'frontend', '404.html'));
});

// ─── Erro central ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, error: 'JSON inválido na requisição.' });
    }

    const status = err?.statusCode || err?.status || 500;

    // 4xx são erros do cliente e esperados no fluxo normal (ex.: 401 em
    // /auth/refresh quando o visitante ainda não tem sessão). Registrar como
    // "error" poluía o monitoramento com falsos positivos.
    if (status >= 400 && status < 500) {
        logger.warn({ err: err?.message, path: req.path, status }, 'Requisição recusada');
        return errorHandler(err, req, res, next);
    }

    logger.error({ err: err?.message, path: req.path, status }, 'Erro não tratado');
    return errorHandler(err, req, res, next);
});

module.exports = app;

if (require.main === module) {
    require('./server').start().catch(error => {
        console.error('Falha ao iniciar servidor:', error.message);
        process.exitCode = 1;
    });
}
