# Mente Serena — Mapa das pastas

Este arquivo explica onde fica cada coisa. Leia antes de mexer no projeto.

## Raiz do projeto

Ficam aqui apenas arquivos de configuração e documentação:

| Item | Para que serve |
|---|---|
| `package.json` | lista as bibliotecas e os comandos do projeto |
| `package-lock.json` | trava as versões exatas das bibliotecas |
| `server.js` | atalho que inicia o servidor |
| `wrangler.jsonc` | configuração de publicação na Cloudflare |
| `render.yaml` | configuração de publicação no Render |
| `.env.example` | modelo das variáveis de ambiente (sem segredos) |
| `.gitignore` | o que o Git não deve enviar ao GitHub |
| `README.md` | instruções gerais |
| `ATUALIZAR-DO-GITHUB.bat` | recupera o projeto do GitHub se algo se perder |
| `docs/`, `src/`, `tests/`, `scripts/` | as pastas do projeto (abaixo) |

## `src/` — o sistema

O backend segue o padrão em camadas. Cada requisição passa por:
**rota → middleware → controller → service → model → banco**.

| Pasta | Responsabilidade |
|---|---|
| `src/app.js` | monta o Express, middlewares globais e rotas |
| `src/server.js` | sobe o servidor HTTP |
| `src/config/` | configurações: banco, logger, planos, migrações |
| `src/domain/` | dados do curso e instrutores (regras de conteúdo) |
| `src/routes/` | define os endereços da API |
| `src/middlewares/` | autenticação, permissões, limites, validação |
| `src/controllers/` | recebem a requisição e devolvem a resposta |
| `src/services/` | a regra de negócio de verdade (dividida por assunto) |
| `src/models/` | acesso ao banco de dados (SQL) |
| `src/helpers/` | funções utilitárias reutilizáveis |
| `src/errors/` | erros padronizados da aplicação |
| `src/frontend/` | o site: HTML, CSS, JS, imagens e vídeos |

### `src/frontend/`

| Pasta | Conteúdo |
|---|---|
| `*.html` | as páginas do site |
| `css/` | estilos, um arquivo por área |
| `js/` | scripts, um arquivo por página + `data/` com dados |
| `assets/images/` | imagens, vídeos e logotipos |

## `tests/` — testes automáticos

Ficam os testes executados com `npm test`. A subpasta `integration/` guarda os
testes que dependem de serviços externos.

## `scripts/` — tarefas de apoio

Scripts de linha de comando: checar ambiente, criar administrador, popular
cursos, otimizar imagens, configurar pagamentos.

## `docs/` — documentação

Guias de deploy, ativação de pagamentos e revisões de arquitetura.

## Regras para manter a organização

1. Regra de negócio vai em `src/services/`, nunca no controller.
2. SQL fica apenas em `src/models/`.
3. Preços ficam apenas em `src/config/plans.js`.
4. Nada de senha no código: use `.env`.
5. Arquivo solto na raiz só se for configuração ou documentação.
