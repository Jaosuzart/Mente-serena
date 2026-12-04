// Carrega o .env antes de tudo: banco, JWT e pagamentos dependem disso.
require('./src/config/load-env');

require('./src/server').start().catch(error => {
    console.error('Falha ao iniciar servidor:', error.message);
    process.exitCode = 1;
});
