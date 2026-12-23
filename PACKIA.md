# PACKIA.md — regras e decisões do projeto Presença Magnética

> **Marca:** o site passou a se chamar **Presença Magnética** (antes "Mente Serena").
> O **domínio `menteserena.life` foi mantido** — não troque URLs, `FRONTEND_URL`,
> `MP_WEBHOOK_URL` nem o `statement_descriptor` além do que já está configurado.
> Chaves técnicas (`menteSerena` no localStorage, `window.MenteSerenaInstructors`,
> classes CSS `*-ms`) **continuam com o nome antigo de propósito**: mudá-las
> quebraria login, progresso do aluno e estilos.
>
> **Redirecionamento de domínio (opcional):** `CANONICAL_HOST` + `CANONICAL_REDIRECT=true`
> em `src/app.js` fazem o domínio antigo responder 301 para o novo. Sem essas
> variáveis o comportamento é o de hoje — nada muda.

Arquivo de memória entre sessões. Leia antes de alterar código.

## Regras do projeto

### Equipe de instrutores (definido em 2026)
- O curso tem **exatamente 1 instrutor**: **João Marcelo**.
- Removidos: Victor, Luan Castro, Nilton Lima Filho, Eliseu e Márcia Mariz.
- Fontes que precisam ficar sincronizadas:
  - `src/domain/instructors.js` (backend, fonte de verdade da API)
  - `src/frontend/js/data/instructors.js` (espelho do frontend)
  - `src/domain/curriculumModules.js` e `src/frontend/js/data/curriculum.js`
    (campo `instructorId` de cada módulo)
- Todos os módulos (1 a 5 e os 5 bônus) → João Marcelo.

### Posicionamento do produto (definido em 2026)
- O Presença Magnética é **100% focado em presença, atração e relações**: comunicação,
  relações interpessoais, filosofia aplicada e inteligência emocional.
- **Não** vender formação técnica (programação) nem temas polarizadores
  (política) nesta marca — isso quebra a proposta de valor do curso.
- A formação em TI de João Marcelo não é o cartão de visitas do site; ele se
  apresenta como curador/organizador do método.
- Não usar seções de depoimentos nem "exemplos fictícios" enquanto não houver
  relatos reais: use "Para quem é este curso" e "O que você vai dominar".
- Não prometer "equipe de especialistas": assumir quem conduz o curso.

### Banco de dados
- O banco é **Postgres (Supabase)**. `DB_CLIENT=pg`.
- Driver MySQL não deve ser carregado: `src/config/database.js` faz
  `require` sob demanda, só do driver configurado.
- `DATABASE_URL` precisa de senha com URL-encode (`@` → `%40`).
- Em produção use a URI do **pooler** (porta 6543); o usuário é
  `postgres.<project-ref>`.
- `application_name` NÃO é opção válida do `pg` — não reintroduzir.

### Camada de compatibilidade SQL (pg)
- `src/config/sql-compat.js` traduz o dialeto MySQL em tempo de execução:
  `?` → `$1`, `UTC_TIMESTAMP()` → `NOW() AT TIME ZONE 'UTC'`,
  `CURDATE()` → `CURRENT_DATE`, `INSERT IGNORE` → `ON CONFLICT DO NOTHING`,
  `IFNULL` → `COALESCE`, `FIELD(col,'a','b')` → `CASE col WHEN 'a' THEN 1 ... END`,
  `DATE_SUB(NOW(), INTERVAL n HOUR)` e `INTERVAL n HOUR` → sintaxe Postgres.
- `src/config/database.js` envolve `pool.query` quando o driver é `pg` e
  devolve o retorno no **formato mysql2** (`[rows, fields]` com `insertId` e
  `affectedRows`). Por isso os models podem continuar usando
  `const [rows] = await pool.query(...)`.
- **Nunca** reescrever SQL de MySQL direto em model novo: use o dialeto que
  o `sql-compat` entende, ou escreva SQL válido nos dois bancos.
- Diagnóstico: `DB_DEBUG_SQL=true` imprime o SQL realmente enviado ao banco
  (útil quando o Postgres reclama de coluna/função inexistente).

### Esquema real do banco (não confundir!)
`CREATE TABLE IF NOT EXISTS` **não altera** tabela já existente. O banco de
produção tem o esquema abaixo; os models foram alinhados a ele:

- `pedidos`: `id, usuario_id, mp_payment_id, mp_status, valor, cupom_id,
  cupom_codigo, cupom_percentual, cupom_valor, criado_em, atualizado_em`
  (**não existe** `order_id`, `preference_id`, `payment_id`, `nome`, `email`)
- `cupons`: `id, codigo, percentual, valor_fixo, ativo, usos_maximos,
  usos_realizados, valido_de, valido_ate, criado_em`
  (**não existe** `desconto`, `limite_usos`, `validade`, `tipo`, `descricao`)
- `sessoes`: `id, usuario_id, token_hash, refresh_hash, user_agent, ip,
  expira_em, revogada_em, criado_em`
  (**não existe** `refresh_token_hash`)
- `usuarios`: `id, nome, email, senha_hash, telefone, role, email_verificado,
  ativo, ultimo_login_em, criado_em, atualizado_em`
- `informacao_chave`: no Postgres use `information_schema.columns` com
  `table_schema = 'public'` — a função `DATABASE()` do MySQL **não existe**.

### Índices únicos relevantes (conferidos no banco)
- `uso_cupons` tem `uk_uso_cupons_order_id` (UNIQUE em `order_id`) → o
  `ON CONFLICT DO NOTHING` de `registrarUsoCupom` funciona e webhooks
  repetidos não duplicam a linha.
- `cupons` tem índice único em `codigo` → `ON CONFLICT (codigo)` ok.
- `sessoes` tem unique em `token_hash` e índice em `refresh_hash`.

### Estado da unificação Postgres (verificado em execução real)
Todos os models e services foram exercitados contra o banco e responderam:
`OrderModel`, `CupomModel`, `UserModel`, `SessionModel`, `CourseModel`,
`LessonModel`, `ModuleModel`, `SubscriptionModel`, `AuditLogModel`,
`couponService`, `userService` e `catalogService`. Rotas conferidas por HTTP:
`/health`, `/api/v1/courses`, `/validar_cupom` — todas 200.

### Deploy (Render)
- `npm start` roda apenas `node src/server.js` (sem nodemon/kill-port).
- O servidor escuta em `process.env.PORT` com bind em `0.0.0.0`.
- Variáveis obrigatórias na aba Environment: `NODE_ENV`, `JWT_SECRET`,
  `JWT_REFRESH_SECRET`, `ADMIN_TOKEN`, `DATABASE_URL`, `DB_CLIENT`, `DB_SSL`,
  `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `FRONTEND_URL`.
- Faltando qualquer uma, o boot falha e o Render devolve 502.

### Segurança
- Nenhum arquivo `.env*` é versionado (ver `.gitignore`).
- Scripts temporários de diagnóstico devem ser apagados depois do uso.
- Nunca colar segredos reais em arquivos de exemplo (`.env.example`).

## Como rodar

```
npm run dev      # local, com nodemon + kill-port
npm start        # produção (Render)
npm test         # 79 testes
npm run lint     # html-validate + stylelint
```

### Planos e preços (página inicial)
- A tabela comparativa dos planos mensais é montada por
  `src/frontend/js/planos.js` a partir de `GET /api/v1/subscriptions/plans`.
  **Nunca escribir preços à mão no HTML** para essa tabela: ela se atualiza
  sozinha quando `src/config/plans.js` mudar.
- Contêineres: `#plan-compare` (tabela) e `#plan-economia` (economia dos
  planos de período), ambos `hidden` até o JS preencher. Se a API falhar,
  eles continuam escondidos e os cards estáticos seguem valendo.
- Preços atuais: trial e mensal1 R$ 30, mensal2 R$ 40, mensal3 R$ 60;
  período (Básico, cobrança única): bimestral R$ 54, trimestral R$ 81,
  anual R$ 300.
- O rótulo do teste grátis no `checkout.html` diz "Grátis hoje" — o
  `sincronizarRotulosDosPlanos()` do checkout sobrescreve qualquer "R$ x"
  do rótulo com o preço do plano, então não escreva "R$ 0,00" nesse rótulo.
- `npm test` usa `node --test "tests/*.test.js"`. A forma antiga
  (`node --test tests`) quebra no Node 24 porque a pasta não vira suíte.

## Segurança (auditoria de 2027)

Corrigido:
- **Path traversal**: `express.static` já bloqueava (`....//`, `%2e%2e%2f`),
  mas `src/app.js` agora tem um middleware próprio que devolve 400 — defesa
  em profundidade. Testado com 9 variantes, todas barradas.
- **Arquivos internos**: `all_html.json`, `index.json`, `whatsapp.html`,
  `settings.json` e `package*.json` devolvem 404 (não são mais públicos).
- **Webhook**: rate limit de 120/min em `/webhook` e `/ipn`; `ALLOW_IPN`
  passou a ter default `false` (fail-closed — o MP manda `x-signature`).
- **`POST /api/v1/subscriptions/verify`** exige o `email` do pedido e
  compara com o e-mail da assinatura; divergência → 404 sem revelar nada.
- **`errorHandler`** só devolve `err.message` para `AppError`; erro de
  biblioteca vira texto genérico em produção.
- **`auth_info_baileys`** agora fica relativo a `__dirname`, não ao `cwd`.
- **`progress`**: `modulo_id` e `aula_id` são validados contra
  `CURRICULUM_MODULES` (antes aceitava qualquer número).

Débito aceito (não fazer agora):
- **CSP com `'unsafe-inline'`** — o site usa `onclick=` e scripts inline.
  Tirar sem refatorar quebra todos os botões, inclusive o de pagamento.
- **Zod** — a validação manual (`validateInput.js`) dá conta; migrar é
  refactor grande para ganho pequeno.
- **`throw new Error` em `subscriptionService.js`** (23 ocorrências) — são
  erros de negócio com mensagem boa para o usuário, mas viram 400 genérico.
  Não é falha; o `errorHandler` já blinda o vazamento.

## Débito técnico conhecido

- `tests/frontend-data-and-payments.test.js` — os 79 testes passam desde
  que `OrderModel.getOrderByOrderId` voltou a existir e a apontar para a
  coluna real (`id`).
- Vários models ainda usam `const [rows] = await pool.query(...)` (formato
  mysql2) mesmo com driver `pg`. Funciona porque `src/config/database.js`
  converte o retorno para `[rows, fields]` com `insertId`/`affectedRows`.
  **Isso é intencional hoje** — não é mais dívida bloqueante: a unificação
  completa para Postgres é desejável, mas não é urgente.

### Identificador do pedido: `id` (BIGINT) x `mp_payment_id` (texto)
- O `order_id` que circula pelo checkout, pela assinatura e pelo webhook é o
  **identificador externo** (`MS-...`, UUID ou `adv-...`), gravado em
  `pedidos.mp_payment_id`. `pedidos.id` é BIGINT (chave primária interna).
- Comparar uma referência de texto com `id` derruba a consulta no Postgres com
  `22P02 invalid input syntax for type bigint`. Era a causa do HTTP 500 no
  `/create_preference` (venda perdida depois de o MP já ter criado o pagamento).
- Em `OrderModel`, todas as buscas por referência passam por
  `whereOrderReference()`: numérico → `id = ?`, texto → `mp_payment_id = ?`.
  **Não escreva `WHERE id = ?` novo com valor vindo do checkout/webhook.**
- Modelos que guardam o `order_id` como coluna de texto (`pedidos_assinatura`,
  `assinaturas.order_id`) usam `WHERE order_id = ?` diretamente — isso pode,
  porque essas colunas são VARCHAR. `pedidos` é a exceção: lá não existe
  coluna `order_id`, e o mesmo valor mora em `mp_payment_id`.

### Regras que evitam quebrar o boot de novo
- Toda tabela já existe em produção. `CREATE TABLE IF NOT EXISTS` **nunca**
  altera tabela existente: se o código criar índice ou coluna nova, cheque
  antes com `information_schema.columns` (`table_schema='public'`).
- `pedidos` **não** tem `order_id`, `preference_id`, `payment_id`, `nome`,
  `email`, `plano`, `status`, `created_at`. Use `id`, `mp_payment_id`,
  `mp_status`, `usuario_id`, `valor`, `criado_em`, `atualizado_em`.
- `cupons` **não** tem `desconto`, `limite_usos`, `validade`, `tipo`,
  `descricao`. Use `percentual`, `valor_fixo`, `usos_maximos`, `valido_ate`.
  `ativo` é BOOLEAN → filtre por `ativo = TRUE`, nunca `ativo = 1`.
- `sessoes` usa `token_hash` e `refresh_hash` (não `refresh_token_hash`).
- `usuarios` usa `criado_em` / `atualizado_em` (não `created_at`).
