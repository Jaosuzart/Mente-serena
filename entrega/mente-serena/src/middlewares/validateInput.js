const { getPlan } = require('../config/plans');
const { sanitizeText, normalizeEmail, isValidEmail } = require('../helpers/sanitize.helper');

/**
 * Remove marcação HTML e caracteres de controle sem destruir acentuação/emoji.
 * @param {string} str
 * @returns {string}
 */
function sanitize(str) {
    return sanitizeText(str);
}

function validateCheckoutInput(req, res, next) {
    const nome = sanitize(req.body?.nome);
    const email = normalizeEmail(req.body?.email);

    if (!nome || nome.length < 3 || nome.length > 100) {
        return res.status(422).json({
            error: 'Dados inválidos',
            message: 'O campo nome deve ter entre 3 e 100 caracteres.'
        });
    }

    if (!isValidEmail(email)) {
        return res.status(422).json({
            error: 'Dados inválidos',
            message: 'Por favor, informe um endereço de e-mail válido.'
        });
    }

    if (!getPlan(req.body?.plan)) {
        return res.status(422).json({ error: 'Dados inválidos', message: 'Selecione um plano válido.' });
    }
    if (req.body.cupom != null && (typeof req.body.cupom !== 'string' || req.body.cupom.length > 50)) {
        return res.status(422).json({ error: 'Dados inválidos', message: 'Cupom inválido.' });
    }

    req.body.nome = nome;
    req.body.email = email;

    return next();
}

function validateEmailOnly(req, res, next) {
    const email = normalizeEmail(req.body?.email);

    if (!isValidEmail(email)) {
        return res.status(422).json({
            error: 'Dados inválidos',
            message: 'Por favor, informe um endereço de e-mail válido.'
        });
    }

    req.body.email = email;
    return next();
}

module.exports = { validateCheckoutInput, validateEmailOnly, sanitize };
