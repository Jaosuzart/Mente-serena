const JwtHelper = require('../helpers/jwt.helper');
const ResponseHelper = require('../helpers/response.helper');
const UserModel = require('../models/UserModel');

/**
 * Extrai o token do header Authorization.
 * @param {import('express').Request} req
 * @returns {string|null}
 */
function extractBearerToken(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return null;
    }
    return authHeader.slice(7).trim() || null;
}

/**
 * Autenticação JWT com verificação do usuário no banco.
 * O papel (role) é lido do banco, não do token: revogar acesso tem efeito imediato.
 */
async function authenticateToken(req, res, next) {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return ResponseHelper.error(res, 'Token de autenticação não fornecido.', 401);
        }

        const decoded = JwtHelper.verifyToken(token);
        if (!decoded) {
            return ResponseHelper.error(res, 'Sua sessão expirou ou o token é inválido. Entre novamente.', 401);
        }

        const userId = Number(decoded.sub || decoded.id || decoded.userId);
        if (!userId) {
            return ResponseHelper.error(res, 'Token sem identificação de usuário.', 401);
        }

        const dbUser = await UserModel.findById(userId);
        if (!dbUser || !dbUser.ativo) {
            return ResponseHelper.error(res, 'Conta indisponível. Entre novamente.', 403);
        }

        req.user = {
            id: dbUser.id,
            email: dbUser.email,
            nome: dbUser.nome,
            role: dbUser.role || 'aluno',
            orderId: decoded.orderId || null,
            plan: decoded.plan || null,
            subscriptionActive: decoded.subscriptionActive !== false
        };

        return next();
    } catch (error) {
        return next(error);
    }
}

/**
 * Garante que o usuário possua ao menos um dos papéis informados.
 * @param {Array<string>} allowedRoles
 */
function requireRole(allowedRoles = []) {
    return (req, res, next) => {
        if (!req.user) {
            return ResponseHelper.error(res, 'Usuário não autenticado.', 401);
        }
        if (!allowedRoles.includes(req.user.role)) {
            return ResponseHelper.error(
                res,
                `Acesso negado: operação restrita a [${allowedRoles.join(', ')}]. Seu papel atual é '${req.user.role}'.`,
                403
            );
        }
        return next();
    };
}

const requireAdmin = requireRole(['admin']);
const requireInstructorOrAdmin = requireRole(['admin', 'instrutor']);

module.exports = {
    authenticateToken,
    requireRole,
    requireAdmin,
    requireInstructorOrAdmin,
    extractBearerToken
};
