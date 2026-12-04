/**
 * Verifica as variáveis de ambiente antes de iniciar.
 * Uso: npm run check
 */
require('dotenv').config();
const { validateEnv } = require('../src/config/env');

const { ok, errors, warnings } = validateEnv(process.env);

if (warnings.length > 0) {
    console.log('\nAvisos:');
    warnings.forEach(w => console.log(`  ! ${w}`));
}

if (ok) {
    console.log('\nConfiguração válida.\n');
    process.exit(0);
}

console.error('\nConfigure estes itens no .env (ou nas variáveis do servidor):\n');
errors.forEach(e => console.error(`  - ${e}`));
console.error('\nConsulte .env.example para ver todas as variáveis disponíveis.\n');
process.exit(1);
