/**
 * Carrega as variáveis de ambiente ANTES de qualquer outro módulo.
 *
 * Ordem de leitura:
 *   1. Variáveis já definidas no sistema (Render/Cloudflare) têm prioridade.
 *   2. Em desenvolvimento, completa o que faltar com .env.development.
 *   3. Fallback final: .env
 *
 * Isso elimina a dependência do `dotenv-cli` no terminal e funciona igual
 * em `npm start`, `npm run dev` e nos testes.
 */
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

// __dirname = src/config → sobe dois níveis para chegar na raiz do projeto.
const raiz = path.join(__dirname, '..', '..');

function carregar() {
    const producao = process.env.NODE_ENV === 'production';
    const candidatos = producao
        ? ['.env']
        : ['.env.development', '.env'];

    for (const arquivo of candidatos) {
        const caminho = path.join(raiz, arquivo);
        if (fs.existsSync(caminho)) {
            // override: false → não sobrescreve o que o servidor já definiu.
            dotenv.config({ path: caminho, override: false, quiet: true });
        }
    }
}

carregar();
