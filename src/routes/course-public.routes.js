const express = require('express');
const router = express.Router();
const CoursePublicController = require('../controllers/course-public.controller');
const JwtHelper = require('../helpers/jwt.helper');

/**
 * Autenticação opcional: se o token existir e for válido, popula req.user.
 * Não bloqueia a requisição quando o token está ausente ou inválido.
 */
function optionalAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        const decoded = JwtHelper.verifyToken(token);
        if (decoded) {
            req.user = {
                id: Number(decoded.sub || decoded.id || decoded.userId) || null,
                email: decoded.email || null,
                role: decoded.role || 'aluno'
            };
        }
    }
    return next();
}

router.use(optionalAuth);

// Catálogo (fonte única de verdade para o frontend)
router.get('/catalog', CoursePublicController.getCatalog);
router.get('/instructors', CoursePublicController.listInstructors);
router.get('/stats', CoursePublicController.getStats);

// Cursos
router.get('/', CoursePublicController.listCourses);
router.get('/upcoming', CoursePublicController.listUpcomingCourses);
router.get('/:slug', CoursePublicController.getCourseDetails);

module.exports = router;
