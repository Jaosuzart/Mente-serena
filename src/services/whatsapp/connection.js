const { default: makeWASocket, useMultiFileAuthState } = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');

async function createConnection() {
    // Caminho relativo ao projeto, não ao diretório de onde o processo foi
    // iniciado — evita que a pasta de credenciais caia em outro lugar.
    const authPath = path.join(__dirname, '..', '..', '..', 'auth_info_baileys');
    const { state, saveCreds } = await useMultiFileAuthState(authPath);

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false
    });

    return { sock, saveCreds };
}

module.exports = { createConnection };
