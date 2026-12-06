<h1 align="center">
  🌱 Mente Serena - Plataforma de Cursos
</h1>
<p align="center">
  Uma plataforma moderna e segura para venda e entrega do curso "Mente Serena - Acesso Completo". <br/>
  Construída com foco em performance, experiência do usuário (UI/UX Premium) e conversão.
</p>
## 🚀 Sobre o Projeto
O **Mente Serena** é uma plataforma de cursos e checkout altamente otimizada, criada com Node.js e Vanilla JS. A plataforma integra diretamente com o **Mercado Pago** para pagamentos transparentes e possui um robô de **WhatsApp** embutido (via Baileys) para suporte e automação.
O projeto conta com uma UI refinada (Modo Noturno / Glassmorphism), políticas de rate-limiting contra ataques DDoS, sanitização de inputs e verificação criptográfica de Webhooks para garantir total segurança financeira.
Print do projeto:
<img width="4080" height="2406" alt="imagem 1" src="https://github.com/user-attachments/assets/2d7ee097-ac39-4701-a2e1-efcd4405f3ee" />
## 🛠️ Tecnologias Utilizadas
### Frontend
- **HTML5 & CSS3** (com tipografia do Google Fonts e animações suaves)
- **Bootstrap 5.3.3** (Layout responsivo e utilitários)
- **Vanilla JavaScript** (Sem frameworks pesados para garantir velocidade máxima de carregamento)
- **Integração Frontend Mercado Pago** (Wallet Bricks)
### Backend
- **Node.js & Express** (API e Servidor Web)
- **MySQL2** (Banco de dados hospedado na Aiven, via Pools de conexão)
- **Mercado Pago SDK** (Integração Oficial v2)
- **Baileys (@whiskeysockets/baileys)** (Conexão e disparo de mensagens via WhatsApp)

### Segurança & Infraestrutura
- **Express Rate Limit** (Prevenção de ataques Brute-force e DDoS)
- **Helmet** (Proteção de cabeçalhos HTTP)
- **Autenticação de Webhooks** (HMAC-SHA256)
- **JWT (JSON Web Tokens)** (Autenticação de usuários, alunos e instrutores)
- **Crypto** (Geração de UUIDs e Hashes seguros)

---
## ⚙️ Funcionalidades
- ✅ **Checkout Transparente**: Integração fluída com Mercado Pago.
- ✅ **Webhooks Seguros**: Escuta de pagamentos aprovados e atualização do status no Banco de Dados em tempo real, verificando a assinatura digital do Mercado Pago.
- ✅ **Sistema de Cupons**: Lógica de descontos e rastreamento de quem utilizou.
- ✅ **WhatsApp Integrado**: O próprio servidor inicia uma instância do WhatsApp Web via terminal, permitindo que a plataforma envie confirmações automáticas para os clientes!
- ✅ **Área do Aluno e Painel do Instrutor**: login com JWT, aulas com progresso salvo e publicação de cursos pelo instrutor.
- ✅ **Teste Grátis de 15 dias**: vagas limitadas por `FREE_SPOTS_LIMIT`, uma por e-mail, com reserva transacional.
- ✅ **Banco de Dados MySQL**: Registro de `pedidos` e `filtros_usuarios` salvos na Aiven com conexão SSL.
- ✅ **Design Premium Noturno**: UI focada em elegância (Cores HSL harmoniosas e micro-animações).

---
## 📦 Como rodar o projeto localmente

### 1. Pré-requisitos
- Node.js (**v22 ou superior** — é o mínimo exigido pelo `package.json`)
- Uma conta de Desenvolvedor no Mercado Pago (Credenciais de Teste e Produção)
- MySQL / Banco de Dados (ex: Aiven)
- WhatsApp no celular para escanear o QR Code de autenticação do bot (opcional).

### 2. Instalação
```bash
# Clone o repositório ou acesse a pasta do projeto
git clone https://github.com/Jaosuzart/Mente-serena.git
cd Mente-serena

# Instale as dependências do Node.js
npm ci        # ou npm install
```

### 3. Configuração do Banco de Dados
Não é preciso rodar script nenhum: **as tabelas são criadas e atualizadas automaticamente
quando o servidor inicia** (`src/server.js` chama `initializeDatabase`,
`initializeCoursesDatabase` e `runMigrations`). Basta o banco MySQL estar no ar e as
credenciais do `.env` estarem corretas.

Para deixar o banco com dados de exemplo depois da primeira subida:
```bash
npm run seed:courses   # cria um curso de exemplo
npm run create:admin   # cria o primeiro usuário administrador
```

### 4. Configuração das Variáveis de Ambiente (.env)
Crie um arquivo `.env` na raiz do projeto (se não existir) com base no `.env.example`:

```bash
# Windows (PowerShell)
Copy-Item .env.example .env
```

E preencha as variáveis cruciais:

```env
# Servidor
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:3000

# Segurança (OBRIGATÓRIO)
# Gere com: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=troque-por-um-valor-aleatorio-de-64-caracteres-ou-mais
JWT_REFRESH_SECRET=troque-por-outro-valor-aleatorio-diferente

# Banco de Dados (MySQL)
DB_HOST=seu_host.aivencloud.com
DB_PORT=13329
DB_USER=avnadmin
DB_PASSWORD=sua_senha
DB_NAME=defaultdb
DB_SSL=true

# Mercado Pago
MP_ACCESS_TOKEN=APP_USR-sua-chave-secreta-de-producao-ou-teste
MP_WEBHOOK_SECRET=seu_webhook_secret_do_mercadopago
MP_WEBHOOK_URL=https://menteserena.life/webhook

# Teste grátis (15 dias; depois R$ 20/mês)
FREE_SPOTS_LIMIT=20

# WhatsApp Bot (opcional)
WHATSAPP_ENABLED=false
WHATSAPP_NUMBER=5511999999999
```

> ⚠️ **Antes de subir**, rode `npm run check`: ele confere todas as variáveis sem abrir
> conexões e lista exatamente o que está faltando. O servidor **não inicia** com
> configuração inválida — ele mostra o problema e encerra, em vez de rodar "meio quebrado".

### 5. Iniciando o Servidor
```bash
npm start        # inicia normalmente
npm run dev      # modo desenvolvimento: libera a porta e reinicia a cada alteração
```

Acesse **http://localhost:3000** no navegador (ou a porta que você definiu em `PORT`).

Se `WHATSAPP_ENABLED=true`, um QR Code aparece no terminal — leia com o celular.

---
## 🎟️ Cupons de Desconto

Os cupons ficam na tabela **`cupons`** do banco (modelo em `src/models/CupomModel.js`) e são
aplicados no campo **"Cupom de Desconto"** da página `checkout.html` (ou pela API
`POST /validar_cupom`).

| Cupom | Desconto | Regra |
|---|---|---|
| `BEMVINDO10` | 10% | Só para **novos alunos** — quem já tem pedido aprovado não consegue usar |
| `MENTE10` | 10% | Indicação, aberto para qualquer pessoa |

Os dois são criados automaticamente no primeiro boot (migração idempotente). Para criar um
cupom novo **não é necessário alterar o código**:

```sql
INSERT INTO cupons (codigo, desconto, tipo, descricao, ativo, validade, limite_usos)
VALUES ('NATAL25', 25, 'geral', 'Promoção de fim de ano', 1, '2026-12-31', 100);
```

| Coluna | Para que serve |
|---|---|
| `codigo` | Código digitado pelo cliente (sempre salvo em MAIÚSCULAS) |
| `desconto` | Percentual de 1 a 99 |
| `tipo` | `geral` ou `novo_usuario` |
| `ativo` | `0` desativa o cupom na hora, sem deploy |
| `validade` | Data limite (`NULL` = sem validade) |
| `limite_usos` | Quantidade máxima de compras (`NULL` = ilimitado) |
| `usos_realizados` | Contador incrementado de forma atômica |

**Como funciona:**
- O código é aceito com qualquer caixa e espaço sobrando (`mente10 ` vira `MENTE10`).
- O desconto é aplicado sobre o **valor mensal do plano** e o valor final é enviado ao
  Mercado Pago já com o desconto.
- Cupom não vale para o **teste grátis** (o campo é desativado nesse plano).
- **Reserva atômica:** o uso é reservado *antes* de criar a cobrança, com um `UPDATE`
  condicional. Duas compras simultâneas não passam do `limite_usos`, e uma tentativa que
  falha devolve a reserva (não "queima" o cupom).
- **Revalidação no webhook:** quando o pagamento é aprovado, o cupom é conferido novamente
  contra a tabela. O resultado fica em `pedidos.cupom_revalidado` (`ok` ou o motivo, como
  `cupom_desativado`). O pagamento **não** é cancelado — o dinheiro já foi recebido —, mas a
  divergência fica registrada para análise.
- Cada uso é registrado em `uso_cupons` (e-mail, cupom, desconto e `order_id`), com chave
  única por pedido, então webhooks repetidos não duplicam o registro.

---
## 🔒 Segurança Aplicada
Como exigido em projetos financeiros, a plataforma Mente Serena contém:
1. **Validação e Sanitização:** Todo input via POST e GET (nome, email, etc) é purificado removendo tags HTML e caracteres ilegais antes de entrar no MySQL.
2. **Timing Safe Equal:** Comparações de Hash no webhook evitam *timing attacks*.
3. **Prepared Statements:** O banco de dados utiliza `?` em todas as queries para erradicar a possibilidade de injeção de SQL (SQL Injection).
4. **Falha rápida de configuração:** segredos fracos ou valores de exemplo (como `sua-senha-aqui`) são recusados em produção.
5. **Rate limit** global de 600 requisições por 15 minutos por IP, isentando webhook e arquivos estáticos.
6. **Senhas com scrypt** (salt aleatório) e comparação em tempo constante (`timingSafeEqual`).
7. **Link de redefinição de senha de uso único:** além de expirar em 1 hora, o link é
   invalidado automaticamente depois de utilizado (controle por `senha_atualizada_em`), e a
   troca revoga todas as sessões ativas da conta.
8. **Preços vindos de uma fonte única:** o checkout consulta `GET /api/v1/subscriptions/plans`
   em vez de manter cópia própria, evitando divergência entre o valor exibido e o cobrado.

---
## ☁️ Publicação (Deploy)

### API no Render
O `render.yaml` já traz a configuração pronta:
- **Build:** `npm ci --omit=dev`
- **Start:** `npm start` → executa `node src/server.js`
- **Health check:** `/`
- **Variáveis a preencher no painel:** `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DB_*`,
  `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`.

> 🔸 **Não fixe `PORT` no painel do Render.** A plataforma define essa variável
> automaticamente; se o app escutar outra porta, o serviço fica inacessível.

### Site na Cloudflare
Veja `docs/cloudflare-deploy.md`, `wrangler.jsonc` e `src/cloudflare-worker.mjs`.
Comando: `npm run deploy:cloudflare`.

---
## 🧯 Solução de problemas

**`Error: Cannot find module './config/env'` ao iniciar**
O Node está sendo iniciado a partir do arquivo errado. Rode sempre da raiz do projeto com
`npm start` (que executa `node src/server.js`). Este erro aparece quando um `server.js` na
raiz faz `require` de caminho incorreto — o arquivo, se existir, deve ser apenas:

```js
// server.js (raiz) — compatibilidade com hospedagens antigas
require('./src/server').start().catch(error => {
    console.error('Falha no boot do servidor:', error.message);
    process.exit(1);
});
```

**Porta em uso** → `npm run kill` ou `npm run dev` (que já libera a porta).

**`Configuração de ambiente inválida`** → a mensagem lista cada campo com problema. Rode
`npm run check` para ver tudo de uma vez.

**Página não abre no Render, mas o serviço está no ar** → confira se o Start Command é
`npm start` e se `PORT` não foi fixada manualmente.

**Banco recusa conexão** → verifique `DB_SSL=true` e, na Aiven, se o IP do servidor está
liberado. Para MySQL local, use `DB_SSL=false`.

**WhatsApp não conecta** → exige `WHATSAPP_ENABLED=true`, internet estável e leitura do QR
Code. Apenas **um** processo pode estar logado por vez.

---
## 🧪 Testes

```bash
npm test                   # testes locais, sem serviços externos
npm run test:config        # valida o .env.test.local (sem abrir conexões)
npm run test:integration   # requer MySQL + Mercado Pago de teste
npm run lint               # valida HTML e CSS
```

**Cobertura relevante dos testes locais** (`npm test`):

| Arquivo | O que garante |
|---|---|
| `pricing-and-coupons.test.js` | Preços do checkout batem com a API; desconto calculado certo |
| `coupon-rules.test.js` | Validade, limite de usos e normalização do código |
| `password-reset-security.test.js` | Link de reset de uso único, assinatura e expiração |
| `lifecycle.test.js` | Boot, falha de banco e encerramento gracioso |

**`coupon-concurrency.test.js`** (integração) prova que a reserva de cupom é atômica: 10
checkouts simultâneos disputando o último uso resultam em **exatamente 1** sucesso.

Os testes de integração leem apenas `.env.test.local` (arquivo ignorado pelo Git), criam
tabelas temporárias destruídas ao final, não leem dados de clientes e consultam a conta
Mercado Pago somente para leitura. O teste de prontidão falha se a conta não for de teste
(`test_user`). Aprovar esses testes **não** conclui uma compra: isso exige vendedor e
comprador de teste e validação do webhook.

---
## 🧰 Comandos úteis

| Comando | O que faz |
|---|---|
| `npm start` | Sobe o servidor (`src/server.js`) |
| `npm run dev` | Desenvolvimento com reinício automático |
| `npm run dev:safe` | Igual ao `dev`, sem reinício automático |
| `npm run kill` | Libera a porta se estiver presa |
| `npm run check` | Confere as variáveis de ambiente |
| `npm test` | Testes locais |
| `npm run test:all` | Todos os testes, incluindo integração |
| `npm run seed:courses` | Cria curso de exemplo |
| `npm run create:admin` | Cria o primeiro administrador |
| `npm run planos:mp` | Consulta os planos no Mercado Pago |
| `npm run deploy:cloudflare` | Publica o site na Cloudflare |

---
# Mente-serena
## Manutenção e limites operacionais
- `npm test`: executa testes locais de validação, configuração, inicialização e rotas HTTP, sem pagamentos, mensagens ou acesso ao banco externo.
- `src/app.js` exporta a aplicação Express sem abrir a porta nem iniciar integrações ao ser importado. Para subir o serviço, use `npm start` (equivalente a `node src/server.js`).
- `src/server.js` prepara as tabelas de controle do teste grátis antes de aceitar requisições. Uma falha no banco aborta a inicialização. Em SIGINT/SIGTERM, o servidor para de aceitar conexões e encerra o pool, com prazo máximo de 15 segundos.
- As regras internas de cupons, usuários e pagamentos ficam em `src/services/filters`, fora da pasta pública. O catálogo aceito pelo checkout está em `src/config/plans.js`.
- `DB_CONN_LIMIT` limita conexões por processo (padrão 10); `DB_QUEUE_LIMIT` limita requisições aguardando conexão (padrão 100); `DB_CONNECT_TIMEOUT_MS` limita o estabelecimento da conexão (padrão 10000 ms). Valores inválidos interrompem a inicialização. Fila cheia produz erro, em vez de acumular espera sem limite.
- `DATABASE_URL`, quando definida, tem prioridade sobre os campos `DB_*` de conexão. Sem URL, as credenciais são passadas diretamente ao driver, preservando caracteres especiais. `DB_SSL=false` permite conexão local sem TLS; a política de certificados existente foi preservada.

### Antes de executar várias instâncias
Estas melhorias não tornam o sistema automaticamente distribuído. O limite de conexões deve considerar a soma de todos os processos. O rate limit atual usa memória local; múltiplas instâncias precisam compartilhar seu armazenamento. A sessão WhatsApp ainda é local: mantenha apenas um processo com `WHATSAPP_ENABLED=true` e planeje um serviço dedicado para compartilhar seu estado. Os endpoints de status das demais instâncias não representam o processo do bot.

O teste grátis dura 15 dias e depois renova no Plano Básico por R$ 20/mês. A reserva de vagas é transacional, respeita `FREE_SPOTS_LIMIT` (padrão 20) e permite somente um teste por e-mail. Idempotência completa do checkout e tratamento durável de webhooks permanecem como trabalho adicional antes de operar em grande escala. Os testes locais não substituem a homologação com MySQL e Mercado Pago de teste.

## 🛡️ Usuário de banco com privilégio mínimo

A aplicação **não deve** usar `avnadmin` nem qualquer superusuário. Um superusuário
significa que qualquer falha (SQL injection, dependência comprometida, bug em query) dá
acesso total ao banco: `DROP`, leitura de outros bancos, alteração de usuários.

### Criar o usuário (uma vez)

```bash
mysql -h SEU_HOST -P 13329 -u avnadmin -p < src/scripts/create-app-db-user.sql
```

Depois troque no ambiente:

```env
DB_USER=mente_serena_app
DB_PASSWORD=senha-forte-e-unica
```

### Privilégios concedidos — e por quê

| Privilégio | Necessário para |
|---|---|
| `SELECT`, `INSERT`, `UPDATE` | Operação normal do site |
| `CREATE`, `ALTER`, `INDEX` | Migrações automáticas no boot (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN`) |
| `CREATE TEMPORARY TABLES` | Testes de integração (tabelas que somem ao fechar a conexão) |

### Privilégios **negados** — verificado contra o banco real

| Operação | Resultado |
|---|---|
| `DELETE` | ❌ `ER_TABLEACCESS_DENIED_ERROR` |
| `DROP TABLE` | ❌ `ER_TABLEACCESS_DENIED_ERROR` |
| `TRUNCATE` | ❌ `ER_TABLEACCESS_DENIED_ERROR` |
| `CREATE DATABASE` | ❌ `ER_DBACCESS_DENIED_ERROR` |
| `SELECT * FROM mysql.user` | ❌ `ER_TABLEACCESS_DENIED_ERROR` |
| `GRANT ...` | ❌ `ER_ACCESS_DENIED_ERROR` |

A aplicação **nunca apaga registros** — nenhuma query usa `DELETE`. Se um dia precisar,
o certo é marcar como inativo (`ativo = 0`), não apagar.

> **Nota:** `CREATE`, `ALTER` e `INDEX` continuam necessários porque as migrações rodam
> junto com o boot do servidor. Para remover isso também, separe um segundo usuário só
> para deploy — o comentário no fim de `create-app-db-user.sql` explica como.

---
### Testes de integração externos
Execute `npm run test:integration` para verificar a conexão MySQL, o schema necessário, as consultas dos modelos em tabelas temporárias, o limite de fila e a autenticação no Mercado Pago. O comando exige `.env.test.local` preenchido e não utiliza `.env` nem credenciais herdadas do sistema. Execute `npm run test:config` para verificar os campos sem abrir conexões. O arquivo `.env.test.local` já é ignorado pelo Git e deve conter a configuração completa do ambiente de teste.

Os testes não alteram tabelas permanentes, não leem registros de clientes e não criam pagamentos ou assinaturas. Tabelas temporárias são destruídas ao encerrar a conexão. A conta Mercado Pago é consultada em modo somente leitura e o teste de prontidão falha se ela não tiver a identificação `test_user`. Aprovar esses testes não equivale a concluir uma compra: a homologação de criação e aprovação de assinatura exige vendedor e comprador de teste e validação do webhook.

---
Feito com dedicação para maximizar a tranquilidade e a conversão do **Mente Serena**! 🧘‍♂️✨
