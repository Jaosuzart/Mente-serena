const express = require('express');
const router = express.Router();
const ResponseHelper = require('../helpers/response.helper');
const { AppError } = require('../errors/AppError');
const { authenticateToken } = require('../middlewares/rbac.middleware');
const { CURRICULUM_MODULES } = require('../domain/curriculumModules');
const db = require('../config/database');

const MODULOS_VALIDOS = new Map(CURRICULUM_MODULES.map(m => [Number(m.id), m]));

function aulaPertenceAoModulo(aulaId, moduloId) {
    const modulo = MODULOS_VALIDOS.get(Number(moduloId));
    if (!modulo || !Array.isArray(modulo.lessons)) return false;
    return modulo.lessons.some(lesson => String(lesson.id) === String(aulaId));
}

/**
 * Progresso do aluno por aula.
 * Aulas são identificadas pelo id do domínio (ex.: 'm1a1').
 */

router.use(authenticateToken);

// Lista o progresso do usuário logado
router.get('/', async (req, res, next) => {
    try {
        const [rows] = await db.query(
            `SELECT aula_id, modulo_id, concluida, segundos_assistidos, concluida_em
             FROM progresso_aulas WHERE usuario_id = ?`,
            [req.user.id]
        );

        return ResponseHelper.success(res, {
            lessons: rows.map(row => ({
                lessonId: row.aula_id,
                moduleId: row.modulo_id,
                completed: Boolean(row.concluida),
                secondsWatched: Number(row.segundos_assistidos || 0),
                completedAt: row.concluida_em
            }))
        });
    } catch (error) {
        return next(error);
    }
});

// Marca uma aula como concluída
router.post('/', async (req, res, next) => {
    try {
        const aulaId = String(req.body?.aula_id || '').trim();
        const moduloId = Number(req.body?.modulo_id);
        const segundos = Math.max(0, Number(req.body?.segundos || 0));

        if (!aulaId || !Number.isFinite(moduloId)) {
            throw AppError.unprocessable(
                'Informe a aula e o módulo.',
                { code: 'PROGRESS_FIELDS_REQUIRED' }
            );
        }

        if (!aulaPertenceAoModulo(aulaId, moduloId)) {
            throw AppError.unprocessable(
                'Aula ou módulo inválido.',
                { code: 'PROGRESS_INVALID_LESSON' }
            );
        }

        await db.query(
            `INSERT INTO progresso_aulas (usuario_id, aula_id, modulo_id, concluida, segundos_assistidos, concluida_em)
             VALUES (?, ?, ?, TRUE, ?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE
                concluida = TRUE,
                segundos_assistidos = GREATEST(segundos_assistidos, VALUES(segundos_assistidos)),
                concluida_em = COALESCE(concluida_em, UTC_TIMESTAMP())`,
            [req.user.id, aulaId, moduloId, segundos]
        );

        return ResponseHelper.success(res, { lessonId: aulaId, completed: true }, 'Aula concluída.');
    } catch (error) {
        return next(error);
    }
});

// Desmarca uma aula
router.delete('/', async (req, res, next) => {
    try {
        const aulaId = String(req.body?.aula_id || req.query?.aula_id || '').trim();
        if (!aulaId) {
            throw AppError.unprocessable('Informe a aula.', { code: 'PROGRESS_LESSON_REQUIRED' });
        }

        await db.query(
            `UPDATE progresso_aulas SET concluida = FALSE, concluida_em = NULL
             WHERE usuario_id = ? AND aula_id = ?`,
            [req.user.id, aulaId]
        );

        return ResponseHelper.success(res, { lessonId: aulaId, completed: false }, 'Aula desmarcada.');
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
