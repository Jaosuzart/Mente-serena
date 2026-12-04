/**
 * Cria ou promove um usuário administrador.
 *
 * Uso:
 *   node scripts/create-admin.js "Nome Completo" email@exemplo.com senhaForte123
 *
 * Ou informe pelas variáveis ADMIN_EMAIL e ADMIN_PASSWORD.
 */
require('dotenv').config();
const pool = require('../src/config/database');
const UserModel = require('../src/models/UserModel');
const PasswordHelper = require('../src/helpers/password.helper');
const { isValidEmail } = require('../src/helpers/sanitize.helper');

async function main() {
    const [nomeArg, emailArg, senhaArg] = process.argv.slice(2);
    const nome = (nomeArg || process.env.ADMIN_NAME || 'Administrador').trim();
    const email = (emailArg || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const senha = senhaArg || process.env.ADMIN_PASSWORD || '';

    if (!isValidEmail(email)) {
        console.error('Informe um e-mail válido.');
        console.error('Exemplo: node scripts/create-admin.js "João Marcelo" joao@menteserena.life MinhaSenha123');
        process.exitCode = 1;
        return;
    }

    const strength = PasswordHelper.validateStrength(senha);
    if (!strength.ok) {
        console.error(strength.message);
        process.exitCode = 1;
        return;
    }

    await UserModel.ensureSchema(pool);

    const existing = await UserModel.findByEmail(email);
    const senhaHash = await PasswordHelper.hashPassword(senha);

    if (existing) {
        await UserModel.updatePassword(existing.id, senhaHash);
        await UserModel.updateRole(existing.id, 'admin');
        await pool.query('UPDATE usuarios SET ativo = TRUE, nome = ? WHERE id = ?', [nome, existing.id]);
        console.log(`Usuário ${email} atualizado para administrador e senha redefinida.`);
    } else {
        const id = await UserModel.create({ nome, email, senha_hash: senhaHash, role: 'admin' });
        console.log(`Administrador criado: ${email} (id ${id}).`);
    }

    await pool.end();
}

main().catch(async (error) => {
    console.error('Erro:', error.message);
    await pool.end().catch(() => {});
    process.exitCode = 1;
});
