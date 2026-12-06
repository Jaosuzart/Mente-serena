/**
 * Segurança do link de redefinição de senha.
 *
 * Histórico: o token de reset tinha validade de 1 hora, mas continuava sendo
 * aceito depois de usado. Quem tivesse o link (histórico do navegador, e-mail
 * compartilhado) podia trocar a senha de novo. Agora o link vale uma vez só.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const SECRET = 'teste-de-seguranca-do-reset-000000000000000000';
process.env.JWT_SECRET = SECRET;

const UserModel = require('../src/models/UserModel');
const AuthService = require('../src/services/auth/authService').AuthService;

function criarToken(usuarioId, emitidoEmSegundos) {
    const payload = { sub: String(usuarioId), kind: 'reset', nonce: 'abc123' };
    if (emitidoEmSegundos) payload.iat = emitidoEmSegundos;
    return jwt.sign(payload, SECRET, { expiresIn: '1h' });
}

test('token de reset válido é aceito quando a senha nunca foi trocada', async (t) => {
    t.mock.method(UserModel, 'getSenhaAtualizadaEm', async () => null);

    const token = criarToken(1);
    const decoded = await AuthService.validarTokenDeReset(token);

    assert.ok(decoded, 'token deveria ser aceito');
    assert.equal(decoded.sub, '1');
});

test('token emitido antes da última troca de senha é recusado', async (t) => {
    const agoraEmSegundos = Math.floor(Date.now() / 1000);
    // Senha trocada 5 minutos atrás: o token antigo já foi usado.
    t.mock.method(UserModel, 'getSenhaAtualizadaEm', async () =>
        new Date((agoraEmSegundos - 300) * 1000)
    );

    const tokenAntigo = criarToken(1, agoraEmSegundos - 600);
    const decoded = await AuthService.validarTokenDeReset(tokenAntigo);

    assert.equal(decoded, null, 'link já utilizado não pode ser aceito de novo');
});

test('token emitido depois da última troca continua valendo', async (t) => {
    const agoraEmSegundos = Math.floor(Date.now() / 1000);
    t.mock.method(UserModel, 'getSenhaAtualizadaEm', async () =>
        new Date((agoraEmSegundos - 600) * 1000)
    );

    const tokenNovo = criarToken(1, agoraEmSegundos);
    const decoded = await AuthService.validarTokenDeReset(tokenNovo);

    assert.ok(decoded, 'link recém-gerado deve funcionar');
});

test('token com assinatura inválida é recusado', async () => {
    const tokenForjado = jwt.sign(
        { sub: '1', kind: 'reset' },
        'segredo-errado-que-nao-e-o-do-servidor',
        { expiresIn: '1h' }
    );

    const decoded = await AuthService.validarTokenDeReset(tokenForjado);
    assert.equal(decoded, null);
});

test('token expirado é recusado', async () => {
    const tokenExpirado = jwt.sign(
        { sub: '1', kind: 'reset', iat: Math.floor(Date.now() / 1000) - 7200 },
        SECRET,
        { expiresIn: '1h' }
    );

    const decoded = await AuthService.validarTokenDeReset(tokenExpirado);
    assert.equal(decoded, null);
});
test('token de outro tipo (não reset) é recusado', async (t) => {
    t.mock.method(UserModel, 'getSenhaAtualizadaEm', async () => null);

    const tokenAcesso = jwt.sign({ sub: '1', kind: 'access' }, SECRET, { expiresIn: '1h' });
    const decoded = await AuthService.validarTokenDeReset(tokenAcesso);

    assert.equal(decoded, null, 'token de acesso não pode redefinir senha');
});

test('origem do reset não altera a senha de outro usuário', async (t) => {
    t.mock.method(UserModel, 'getSenhaAtualizadaEm', async () => null);

    const token = criarToken(42);
    const decoded = await AuthService.validarTokenDeReset(token);

    assert.equal(decoded.sub, '42', 'o id vem do token assinado, nunca do corpo da requisição');
});
