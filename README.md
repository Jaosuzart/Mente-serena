<h1 align="center">🌱 Mente Serena</h1>

<p align="center">
  Plataforma de cursos online com checkout transparente no Mercado Pago, área do aluno,
  painel do instrutor, teste grátis de 15 dias e bot de WhatsApp.<br/>
  Feita em Node.js + Express, com frontend em HTML/CSS/JS puro.
</p>

<p align="center">
  <img alt="Node" src="https://img.shields.io/badge/Node.js-%E2%89%A522-339933?logo=node.js&logoColor=white" />
  <img alt="Express" src="https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white" />
  <img alt="MySQL" src="https://img.shields.io/badge/MySQL-8.x-4479A1?logo=mysql&logoColor=white" />
  <img alt="Mercado Pago" src="https://img.shields.io/badge/Mercado%20Pago-SDK%20v2-00B1EA" />
</p>

Imagem principal do projeto:
<img width="4080" height="2406" alt="imagem 1" src="https://github.com/user-attachments/assets/2d7ee097-ac39-4701-a2e1-efcd4405f3ee" />

Print do projeto:
<img width="1375" height="704" alt="image" src="https://github.com/user-attachments/assets/ef7318ca-cb1e-4501-adcf-2ed461b5ced1" />

---

## 📌 Índice

- [O que é o projeto](#-o-que-é-o-projeto)
- [Funcionalidades](#-funcionalidades)
- [Tecnologias](#-tecnologias)
- [Requisitos](#-requisitos)
- [Instalação em 5 passos](#-instalação-em-5-passos)
- [Variáveis de ambiente](#-variáveis-de-ambiente)
- [Comandos do dia a dia](#-comandos-do-dia-a-dia)
- [Como o servidor inicia](#-como-o-servidor-inicia)
- [Rotas da API](#-rotas-da-api)
- [Estrutura de pastas](#-estrutura-de-pastas)
- [Segurança](#-segurança)
- [Publicação (deploy)](#-publicação-deploy)
- [Solução de problemas](#-solução-de-problemas)
- [Limites conhecidos](#-limites-conhecidos)
- [Testes](#-testes)

---

## 🧘 O que é o projeto

O **Mente Serena** começou como uma landing page e virou uma plataforma de cursos:

- **Visitante** vê a página de vendas, pode pegar o **teste grátis de 15 dias** (limitado a
  `FREE_SPOTS_LIMIT` vagas, uma por e-mail) e comprar pelo checkout transparente.
- **Aluno** entra com login próprio e assiste às aulas na área do aluno, com progresso salvo.
- **Instrutor** usa um painel para publicar e organizar cursos e aulas.
- **Pagamentos** são confirmados por webhook: quando o Mercado Pago avisa que o pagamento foi
  aprovado, o pedido muda de status no banco e o cliente recebe a confirmação.

O site (HTML/CSS/JS) pode ser servido pelo próprio Express ou publicado separadamente na
Cloudflare, com a API rodando no Render.

---

## ✅ Funcionalidades

| Área | O que existe hoje |
|---|---|
| Vendas | Checkout transparente Mercado Pago (Wallet Bricks), planos em `src/config/plans.js` |
| Teste grátis | 15 dias, virando Plano Básico de R$ 20/mês depois; reserva de vaga transacional |
| Cupons | Validação de cupom, regras de desconto e registro de quem usou |
| Pagamentos | Webhook com assinatura HMAC-SHA256, IPN clássico opcional, atualização de status |
| Aluno | Login (JWT), área do aluno, marcação de aulas concluídas |
| Instrutor | Painel para criar/editar cursos e aulas |
| WhatsApp | Bot opcional (Baileys) que envia mensagens automáticas, com QR Code no terminal |
| Design | Interface noturna, micro-animações, responsiva |

---

## 🛠 Tecnologias

**Backend** — Node.js ≥ 22, Express 4, MySQL (driver `mysql2` com pool), SDK oficial
`mercadopago` v2, `jsonwebtoken`, `helmet`, `express-rate-limit`, `pino` (logs) e
`@whiskeysockets/baileys` (WhatsApp).

**Frontend** — HTML5, CSS3, Bootstrap 5.3.3 e JavaScript puro (sem framework).

**Infra** — MySQL na Aiven (conexão com TLS), API no Render e site na Cloudflare
(veja `wrangler.jsonc`, `src/cloudflare-worker.mjs` e `docs/cloudflare-deploy.md`).

---

## 📋 Requisitos

- **Node.js 22 ou superior** (o `package.json` exige `>=22`).
- Um banco **MySQL** acessível (local ou Aiven).
- Credenciais do **Mercado Pago** (teste e produção).
- *(Opcional)* WhatsApp no celular para ler o QR Code do bot.

---

## 🚀 Instalação em 5 passos

```bash
# 1. Baixe o projeto
git clone https://github.com/Jaosuzart/Mente-serena.git
cd Mente-serena

# 2. Instale as dependências
npm ci          # ou npm install

# 3. Crie o seu arquivo de ambiente
#    Windows (PowerShell):  Copy-Item .env.example .env
#    Linux/macOS:           cp .env.example .env
#    Depois abra o .env e preencha os segredos (veja a seção abaixo)

# 4. Confira se o ambiente está completo antes de subir
npm run check

# 5. Suba o servidor
npm start
```

Abra **http://localhost:3000** (ou a porta definida em `PORT`).

As tabelas do banco são criadas/atualizadas automaticamente no boot
(`initializeDatabase`, `initializeCoursesDatabase` e `runMigrations`). O script
`npm run seed:courses` popula um curso de exemplo, e `npm run create:admin` cria o
primeiro usuário administrador.

> Em desenvolvimento, prefira `npm run dev`: ele libera a porta antes de iniciar e
> reinicia sozinho a cada alteração. Se o WhatsApp estiver ligado
> (`WHATSAPP_ENABLED=true`), um QR Code aparece no terminal.

---

## 🔐 Variáveis de ambiente

O `.env.example` é o modelo completo. Resumo dos grupos:

**Servidor**
| Variável | Para que serve |
|---|---|
| `PORT` | Porta HTTP (padrão `3000`; o Render injeta a dele) |
| `NODE_ENV` | `development` ou `production` (em produção as verificações de segurança são mais rígidas) |
| `LOG_LEVEL` | `trace`, `debug`, `info`, `warn`, `error`, `fatal` ou `silent` |
| `FRONTEND_URL` | URL do site **sem barra no final** (ex.: `https://menteserena.life`) |
| `CORS_ORIGIN` | Origens extras liberadas no CORS, separadas por vírgula |

**Segurança (obrigatório)**
| Variável | Observação |
|---|---|
| `JWT_SECRET` | Mínimo 32 caracteres, aleatório e único |
| `JWT_REFRESH_SECRET` | Deve ser **diferente** do `JWT_SECRET` |
| `ADMIN_TOKEN` | Token do painel administrativo do WhatsApp (header `x-admin-token`) |

Gere segredos com: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

**Mercado Pago**
| Variável | Observação |
|---|---|
| `MP_ACCESS_TOKEN` | Em produção precisa começar com `APP_USR-` |
| `MP_WEBHOOK_SECRET` | Chave secreta do webhook (painel do Mercado Pago) |
| `MP_WEBHOOK_URL` | URL pública que o Mercado Pago chama (aceita `/webhook` ou `/ipn`) |
| `ALLOW_IPN` | `true` para aceitar o formato IPN antigo |
| `MP_OAUTH_CLIENT_ID` / `MP_OAUTH_CLIENT_SECRET` / `MP_OAUTH_REDIRECT_URI` | Login com Mercado Pago (OAuth) |

**Banco de dados**
| Variável | Observação |
|---|---|
| `DATABASE_URL` | Opcional; se existir, tem prioridade sobre os campos `DB_*` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexão MySQL |
| `DB_SSL` / `DB_SSL_REJECT_UNAUTHORIZED` | TLS do banco (`false` apenas para banco local) |
| `DB_CONN_LIMIT` | Conexões por processo (padrão `10`) |
| `DB_QUEUE_LIMIT` | Requisições esperando conexão (padrão `100`) |
| `DB_CONNECT_TIMEOUT_MS` | Tempo máximo para conectar (padrão `10000`) |

**WhatsApp e regras de negócio**
| Variável | Observação |
|---|---|
| `WHATSAPP_ENABLED` | `true` inicia o bot; mantenha `false` em produção se não usar |
| `WHATSAPP_NUMBER` / `WHATSAPP_WELCOME_MSG` | Número e mensagem de boas-vindas |
| `FREE_SPOTS_LIMIT` | Vagas do teste grátis (padrão `20`) |

> 🔸 O servidor **não sobe** com configuração inválida: ele lista exatamente o que falta
> (por exemplo `JWT_SECRET não está definido`) e encerra. Isso evita rodar "meio quebrado".

---

## ⚙️ Comandos do dia a dia

| Comando | O que faz |
|---|---|
| `npm start` | Sobe o servidor a partir de `src/server.js` |
| `npm run dev` | Modo desenvolvimento (libera a porta + reinício automático) |
| `npm run dev:safe` | Igual ao `dev`, sem o reinício automático |
| `npm run kill` | Libera a porta se ela estiver presa |
| `npm run check` | Confere as variáveis de ambiente sem abrir conexões |
| `npm test` | Testes locais (sem pagamentos, mensagens ou banco externo) |
| `npm run test:config` | Valida o ambiente de teste (`.env.test.local`) sem conectar |
| `npm run test:all` | Todos os testes, incluindo os de integração |
| `npm run lint` | Valida HTML e CSS |
| `npm run seed:courses` | Cria curso de exemplo no banco |
| `npm run create:admin` | Cria o primeiro usuário administrador |
| `npm run configure:payments` | Configura planos/pagamentos |
| `npm run planos:mp` | Consulta os planos existentes no Mercado Pago |
| `npm run deploy:cloudflare` | Publica o site na Cloudflare |

---

## 🧩 Como o servidor inicia

1. `src/server.js` valida o ambiente (`src/config/env.js`). Erro aqui = processo encerra
   com mensagem clara.
2. Cria/atualiza as tabelas e roda as migrações. Banco fora do ar = o servidor **não** aceita
   requisições.
3. Abre a porta e passa a atender.
4. Se `WHATSAPP_ENABLED=true`, liga o bot em segundo plano.
5. Em `SIGINT`/`SIGTERM` (Ctrl+C, restart do Render) para de aceitar conexões, fecha o pool do
   banco e encerra — com limite de 15 segundos.

`src/app.js` apenas monta o Express e pode ser importado em testes sem abrir porta.

---

## 🔌 Rotas da API

**Legadas**
| Método | Rota |
|---|---|
| POST | `/create_preference` |
| POST | `/webhook` e `/ipn` |
| POST | `/validar_cupom` |
| POST | `/claim_free_spot` |
| — | `/api/whatsapp/*` |

**Versionadas (`/api/v1`)**
| Área | Base |
|---|---|
| Autenticação (inclui OAuth Mercado Pago) | `/api/v1/auth` |
| Cursos (público) | `/api/v1/courses` |
| Cursos (instrutor) | `/api/v1/instructor/courses` |
| Cursos (administração) | `/api/v1/admin/courses` |
| Assinaturas | `/api/v1/subscriptions` |
| Contato | `/api/v1/contact` |
| Progresso do aluno | `/api/v1/progress` |

**Saúde do serviço:** `GET /health` → `{ "status": "ok", "uptime": ... }`

---

## 🗂 Estrutura de pastas

| Caminho | Conteúdo |
|---|---|
| `src/server.js` | Inicialização do serviço (único ponto de entrada) |
| `src/app.js` | Express, middlewares globais e rotas |
| `src/config/` | Ambiente, banco, logger, planos, migrações |
| `src/routes/` · `controllers/` · `services/` · `models/` | Camadas da API (rota → controller → service → model) |
| `src/middlewares/` | Autenticação, permissões, limites, validação |
| `src/domain/` | Dados de cursos e instrutores |
| `src/helpers/` · `src/errors/` | Utilitários e erros padronizados |
| `src/frontend/` | Site: HTML, CSS, JS, imagens e vídeos |
| `src/services/filters/` | Regras internas de cupons/usuários/pagamentos (fora da pasta pública) |
| `tests/` | Testes locais; `tests/integration/` depende de serviços externos |
| `scripts/` | Tarefas de apoio (checar ambiente, criar admin, popular cursos, imagens) |
| `docs/` | Guias de deploy, pagamentos, arquitetura |
| `server.js` (raiz) | Arquivo legado mantido só para não quebrar hospedagens antigas. **Não é usado**: o comando de start é `node src/server.js` |

Regras de organização completas em [`ESTRUTURA.md`](ESTRUTURA.md).

---

## 🔒 Segurança

- **Validação e sanitização** de todos os dados de entrada (POST e GET).
- **Prepared statements** (`?`) em todas as consultas — sem concatenação de SQL.
- **Webhook autenticado** com HMAC-SHA256 e comparação em tempo constante
  (`timingSafeEqual`).
- **JWT** com segredo forte validado no boot e segredo de refresh separado.
- **Helmet** com Content Security Policy, HSTS e cabeçalhos restritivos.
- **Rate limit** global (600 requisições / 15 min por IP), isentando webhook e arquivos
  estáticos; webhooks e pagamentos têm limites próprios.
- **Falha rápida** de configuração: valores de exemplo (como `sua-senha-aqui`) são recusados
  em produção.
- Regras de negócio sensíveis ficam em `src/services/filters/`, fora da pasta servida
  publicamente.

---

## ☁️ Publicação (deploy)

**API no Render** (`render.yaml` já configurado):
- Build: `npm ci --omit=dev`
- Start: `npm start` → `node src/server.js`
- Health check: `/`
- Preencha no painel: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DB_*`, `MP_ACCESS_TOKEN`,
  `MP_WEBHOOK_SECRET`. O Render define `PORT` automaticamente — **não** fixe `PORT` no painel.

**Site na Cloudflare:** veja `docs/cloudflare-deploy.md`, `wrangler.jsonc` e
`src/cloudflare-worker.mjs`. Lembre de apontar a URL da API no frontend.

Guias detalhados: `docs/ativar-pagamentos.md` e `docs/sistema-assinatura.md`.

---

## 🧯 Solução de problemas

**`Error: Cannot find module './config/env'` (ou outro módulo) ao iniciar**

O Node está sendo iniciado a partir de um arquivo no lugar errado. Sempre rode a partir da
raiz do projeto, com `npm start` (que executa `node src/server.js`). Se existir um
`server.js` na raiz, ele precisa estar exatamente assim, para apenas encaminhar o boot:

```js
// server.js (raiz) — compatibilidade com hospedagens antigas
require('./src/server').start().catch(error => {
    console.error('Falha no boot do servidor:', error.message);
    process.exit(1);
});
```

**Serviço no ar mas a página não abre no Render**

Confira se o app escuta a porta que a plataforma informa. O padrão é `PORT`; sem ela, o
servidor usa `3000`, que fica inacessível no Render.

**`Configuração de ambiente inválida`**

A mensagem lista cada campo com problema. Rode `npm run check` para ver tudo de uma vez.

**Porta em uso**

`npm run kill` ou `npm run dev` (que já libera a porta).

**WhatsApp não conecta**

O bot exige `WHATSAPP_ENABLED=true`, internet estável e leitura do QR Code. Ele é local:
apenas **um** processo pode estar logado por vez.

**Banco recusa conexão**

Verifique `DB_SSL=true` e, na Aiven, se o IP do servidor está liberado. Para MySQL local,
use `DB_SSL=false`.

---

## ⚠️ Limites conhecidos

- **Um processo com WhatsApp**: a sessão do bot é local (arquivos em disco). Ao rodar várias
  instâncias, só uma deve ter `WHATSAPP_ENABLED=true`; o ideal é um serviço dedicado.
- **Rate limit em memória**: múltiplas instâncias precisam de armazenamento compartilhado
  (ex.: Redis) para o limite valer no conjunto.
- **Conexões do banco**: `DB_CONN_LIMIT` vale por processo — calcule considerando todas as
  instâncias.
- **Idempotência do checkout** e **webhooks duráveis** (com fila/reprocessamento) ainda são
  evoluções pendentes antes de operar em grande escala.
- Testes locais **não substituem** a homologação com MySQL real e Mercado Pago de teste.

---

## 🧪 Testes

```bash
npm test                   # testes locais, sem serviços externos
npm run test:config        # valida o .env.test.local (sem abrir conexões)
npm run test:integration   # requer MySQL + Mercado Pago de teste
```

Os testes de integração leem apenas `.env.test.local` (arquivo ignorado pelo Git), criam
tabelas temporárias destruídas ao final, não leem dados de clientes e consultam a conta
Mercado Pago somente para leitura. O teste de prontidão falha se a conta não for de teste
(`test_user`). Aprovar esses testes **não** conclui uma compra: isso exige vendedor e
comprador de teste e validação do webhook.

---

<p align="center">Feito com dedicação para maximizar a tranquilidade e a conversão do <strong>Mente Serena</strong> 🧘‍♂️✨</p>
