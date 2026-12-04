const express = require('express');
const router = express.Router();
const ResponseHelper = require('../helpers/response.helper');
const { AppError } = require('../errors/AppError');
const { authLimiter } = require('../middlewares/rateLimit');
const { sanitizeText, sanitizeMultiline, isValidEmail, normalizeEmail } = require('../helpers/sanitize.helper');
const db = require('../config/database');
const logger = require('../config/logger');

const SUBJECTS = new Set(['duvida', 'acesso', 'financeiro', 'outro']);

/**
 * Recebe mensagens do formulário de contato.
 * Grava em `mensagens_contato` para que o administrador possa responder.
 * Honeypot: campo `website` invisível — se preenchido, é bot.
 */
router.post('/', authLimiter, async (req, res, next) => {
    try {
        // Honeypot contra bots
        if (req.body?.website) {
            return ResponseHelper.success(res, { received: true }, 'Mensagem enviada.');
        }

        const nome = sanitizeText(req.body?.nome);
        const email = normalizeEmail(req.body?.email);
        const assunto = sanitizeText(req.body?.assunto);
        const mensagem = sanitizeMultiline(req.body?.mensagem);

        if (nome.length < 3 || nome.length > 120) {
            throw AppError.unprocessable('Informe seu nome completo.', { code: 'CONTACT_NAME_INVALID' });
        }
        if (!isValidEmail(email)) {
            throw AppError.unprocessable('Informe um e-mail válido.', { code: 'CONTACT_EMAIL_INVALID' });
        }
        if (!SUBJECTS.has(assunto)) {
            throw AppError.unprocessable('Selecione o motivo do contato.', { code: 'CONTACT_SUBJECT_INVALID' });
        }
        if (mensagem.length < 10 || mensagem.length > 4000) {
            throw AppError.unprocessable(
                'A mensagem precisa ter entre 10 e 4000 caracteres.',
                { code: 'CONTACT_MESSAGE_INVALID' }
            );
        }

        try {
            await db.query(
                `INSERT INTO mensagens_contato (nome, email, assunto, mensagem, ip)
                 VALUES (?, ?, ?, ?, ?)`,
                [nome, email, assunto, mensagem, req.ip]
            );
        } catch (dbError) {
            logger.error({ err: dbError.message }, '[CONTATO] Falha ao gravar mensagem');
            throw AppError.serviceUnavailable(
                'Não foi possível registrar sua mensagem agora. Tente novamente ou fale pelo WhatsApp.',
                { code: 'CONTACT_STORAGE_FAILED' }
            );
        }

        logger.info({ assunto }, '[CONTATO] Nova mensagem recebida');
        return ResponseHelper.success(
            res,
            { received: true },
            'Mensagem enviada! Responderemos em até 2 dias úteis.',
            201
        );
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
