/**
 * Erro de aplicação com código HTTP explícito.
 * Substitui o padrão antigo de devolver 400 para qualquer falha.
 */
class AppError extends Error {
    /**
     * @param {string} message Mensagem exibida ao usuário
     * @param {number} status Código HTTP
     * @param {Object} [options]
     * @param {string} [options.code] Código interno legível (ex.: 'SUBSCRIPTION_NOT_FOUND')
     * @param {Error} [options.cause] Erro original
     * @param {Object} [options.details] Dados extras seguros para o cliente
     */
    constructor(message, status = 400, { code = null, cause = null, details = null } = {}) {
        super(message);
        this.name = 'AppError';
        this.status = status;
        this.code = code;
        this.details = details;
        if (cause) this.cause = cause;
        Error.captureStackTrace?.(this, AppError);
    }

    static badRequest(message, options) {
        return new AppError(message, 400, options);
    }

    static unauthorized(message, options) {
        return new AppError(message, 401, options);
    }

    static forbidden(message, options) {
        return new AppError(message, 403, options);
    }

    static notFound(message, options) {
        return new AppError(message, 404, options);
    }

    static conflict(message, options) {
        return new AppError(message, 409, options);
    }

    static unprocessable(message, options) {
        return new AppError(message, 422, options);
    }

    static tooManyRequests(message, options) {
        return new AppError(message, 429, options);
    }

    static internal(message, options) {
        return new AppError(message, 500, options);
    }

    static serviceUnavailable(message, options) {
        return new AppError(message, 503, options);
    }
}

/**
 * Middleware único de tratamento de erros do Express.
 * Garante resposta JSON consistente e não vaza detalhes em produção.
 */
function errorHandler(err, req, res, _next) {
    const status = Number(err?.status || err?.statusCode || 500);
    const isProduction = process.env.NODE_ENV === 'production';
    const safeStatus = status >= 400 && status <= 599 ? status : 500;

    const logPayload = {
        method: req.method,
        path: req.originalUrl,
        status: safeStatus,
        code: err?.code || null
    };

    if (safeStatus >= 500) {
        console.error('[ERROR]', err?.message || err, logPayload);
        if (err?.stack) console.error(err.stack);
    } else {
        console.warn('[WARN]', err?.message, logPayload);
    }

    // Só mensagens de AppError são seguras para o cliente: são escritas para o
    // usuário final. Erros de biblioteca/banco podem conter host, credencial ou
    // SQL — nesses casos devolvemos um texto genérico.
    const mensagemSegura = err?.name === 'AppError'
        ? err.message
        : (isProduction ? 'Não foi possível concluir a operação.' : (err?.message || 'Erro interno do servidor.'));

    const body = {
        success: false,
        error: mensagemSegura || 'Erro interno do servidor.',
        message: mensagemSegura || 'Erro interno do servidor.'
    };

    if (err?.code && typeof err.code === 'string' && /^[A-Z0-9_]+$/.test(err.code)) {
        body.code = err.code;
    }
    if (err?.details && typeof err.details === 'object') {
        body.details = err.details;
    }
    if (safeStatus >= 500 && isProduction) {
        body.error = 'Erro interno do servidor. Tente novamente em instantes.';
        body.message = body.error;
        delete body.details;
    }
    if (!isProduction && err?.stack) {
        body.stack = err.stack;
    }

    if (res.headersSent) return undefined;
    return res.status(safeStatus).json(body);
}

module.exports = { AppError, errorHandler };
