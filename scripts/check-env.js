/**
 * Verifica as variáveis de ambiente antes de iniciar.
 * Uso: npm run check
 *
 * Usa a MESMA validação do boot (assertEnv), então o resultado aqui é
 * exatamente o que o servidor faria ao iniciar.
 */
require('../src/config/load-env');
const { assertEnv } = require('../src/config/env');

try {
    const config = assertEnv();
    console.log('\nConfiguração válida.');
    console.log(`  Ambiente: ${config.nodeEnv}`);
    console.log(`  Porta:    ${config.port}`);
    console.log(`  Site:     ${config.frontendUrl || '(não definido)'}`);
    console.log(`  WhatsApp: ${config.whatsappEnabled ? 'ligado' : 'desligado'}`);
    console.log('');
    process.exit(0);
} catch (error) {
    console.error(error.message);
    console.error('Consulte .env.example para ver todas as variáveis disponíveis.\n');
    process.exit(1);
}
