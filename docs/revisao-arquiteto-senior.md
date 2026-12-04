# Revisão de Arquitetura Sênior — Mente Serena
> Análise de manutenção, acessibilidade e boas práticas, com foco em "SaaS completo" para o **cliente/aluno** e para o **instrutor**.
> Baseada na leitura do código atual (`src/`, `tests/`, configs) e na execução dos validadores do próprio projeto (`html-validate`, `stylelint`).

---

## 0. Veredito em uma frase

O backend é bem estruturado (camadas, serviços, testes), mas o produto **não está completo como SaaS**:
não existe login real, não existe painel do instrutor e o conteúdo das aulas é **estático dentro do frontend**,
enquanto o banco (LMS) fica vazio. Somado a isso, há **código quebrado em produção** (conflitos de Git em 2 arquivos),
**duas fontes de verdade** para o mesmo curso e problemas de renderização/performance na home.

Prioridade sugerida:
1. Desfazer o que está quebrado (bloqueia o site).
2. Unificar a fonte de dados do curso (bloqueia qualquer evolução).
3. Criar login + painel do instrutor (o que falta para "SaaS completo").
4. Performance e acessibilidade (o que falta para "boa renderização").

---

## 1. Erros que quebram o funcionamento hoje

### 1.1 Marcadores de conflito de Git dentro de arquivos-fonte
| Arquivo | Linhas | Impacto |
|---|---|---|
| `src/frontend/js/whatsapp.js` | 73–80 | `SyntaxError`. A página `whatsapp.html` nunca carrega o status. |
| `src/services/whatsapp/handlers/connection.handler.js` | 16–31 | `SyntaxError`. O serviço de WhatsApp derruba o processo ao iniciar. |

**Ação:** remover os marcadores e manter a versão com token na URL de status (a versão "HEAD", que é a mais segura),
adicionando também um teste simples que reprova qualquer `<<<<<<<` no repositório.

### 1.2 `contato.html` corrompido em UTF-8
Duas linhas contêm bytes inválidos (aparece `conte�do`, `acesso � plataforma`).
**Ação:** reescrever o arquivo em UTF-8 sem BOM. Vale adicionar `.editorconfig` com `charset = utf-8`.

### 1.3 Formulário de contato que não envia nada
`src/frontend/contato.html` → `<form action="#" method="POST" id="contatoForm">`.
Não há rota, não há JS, não há retorno para o usuário. Quem preenche perde o texto.
**Ação:** criar `POST /api/v1/contact` (com rate limit e honeypot) **ou** trocar por link direto de WhatsApp/e-mail.

### 1.4 Erro de conteúdo visível ao cliente (contradição de números)
- `index.html` promete "40 aulas (20 iniciais + 20 bônus)".
- O currículo real (`curriculum.js`) tem **31 aulas** (20 iniciais + 11 bônus) e **3 aulas** no Módulo 4 (os outros têm 4).
- O progresso mostra `1/40` enquanto o total real é 31.

**Ação:** o número de aulas deve ser **calculado** a partir do currículo, nunca escrito à mão no HTML.

### 1.5 Dependência invertida de camadas (backend importa o frontend)
```js
// src/services/course/studentCourseService.js
const { UPCOMING_COURSES } = require('../../frontend/js/data/curriculum');
const { getInstructorById } = require('../../frontend/js/data/instructors');
```
O backend depende da pasta de páginas estáticas. Isso:
- quebra o deploy do Worker/Cloudflare (assets não são módulos Node);
- impede o instrutor de cadastrar conteúdo (a fonte é um arquivo versionado no Git);
- duplica regra: `plans.js` (backend) e `checkout.js` (frontend) repetem os mesmos preços.

**Ação:** mover o currículo para `src/domain/` (ou para o banco), e servir via `GET /api/v1/courses`.

---

## 2. "SaaS completo": o que está faltando (visão de produto)

### 2.1 Não existe autenticação de verdade
Hoje o aluno "prova" quem é informando **e-mail + número do pedido** (`POST /api/v1/subscriptions/access-token`).
- Quem souber/descobrir os dois acessa a conta.
- Não há senha, não há recuperação de senha, não há sessão com expiração curta + refresh.
- O token vai para `localStorage`, sem `httpOnly` — qualquer XSS rouba a sessão.

Existem `UserModel` (com `senha_hash`) e `password.helper.js` (scrypt) prontos, mas **nenhuma rota de login usa isso**.
`JwtHelper` é chamado com `decoded.id || decoded.userId`, mostrando que o formato do token nunca foi decidido.

**Ação mínima para virar SaaS:**
```
POST /api/v1/auth/login      (email + senha, scrypt)      → access token curto + refresh em cookie httpOnly
POST /api/v1/auth/refresh
POST /api/v1/auth/logout
POST /api/v1/auth/forgot     (envia link por e-mail)
POST /api/v1/auth/activate   (define senha na 1ª compra)
```
E `requireRole` lendo `role` **do banco**, não do token (hoje o papel vem congelado dentro do JWT).

### 2.2 Não existe painel do instrutor
O que existe hoje: 3 endpoints (`/modules`, `/lessons/draft`, `/modules/:id/lessons`). Nenhuma tela.

O instrutor precisa de:
| Tela | Precisa de |
|---|---|
| Meus cursos e módulos | `GET /instructor/courses`, `GET /instructor/modules` ✅ |
| Criar/editar aula | `POST /instructor/lessons` ✅ (rascunho), `PATCH /instructor/lessons/:id` ❌ |
| Enviar vídeo | Upload (S3/R2/Bunny) com URL assinada ❌ — hoje só aceita `video_url` colada |
| Status de revisão | `GET /instructor/lessons?status=em_revisao` ❌ |
| Alunos dos meus módulos | nova consulta em `matriculas` ❌ |
| Meus indicadores | aulas publicadas, aulas em revisão, alunos ativos ❌ |

**Ação:** criar `src/routes/instructor.routes.js` com CRUD completo + `src/frontend/instrutor.html` e `instrutor.js`
(reaproveitando o padrão de `aulas.js`, com `renderLessonsList` genérico).

### 2.3 O LMS existe no banco, mas ninguém usa
Tabelas `cursos`, `modulos`, `aulas`, `matriculas` são criadas em `initialize-courses-database.js` — e ficam **vazias**.
A área do aluno (`aulas.html`) lê `curriculum.js` estático; não consulta a API.
As aulas ainda não têm player: o botão ▶ apenas escreve uma frase no `aria-live`.

**Ação:** `GET /api/v1/courses/mente-serena` alimentando a área do aluno (com fallback para o JSON estático),
e um player real (`<video>` ou embed) com registro de progresso (`POST /api/v1/progress`).

### 2.4 Regras de negócio espalhadas e repetidas
- Preços em `src/config/plans.js` **e** `PRECOS = { trial: 0, mensal1: 20, ... }` em `checkout.js`.
- Cupons fixos no código (`BEMVINDO10`, `MENTE10`) — o incentivo a "novo usuário" depende de `filtros_usuarios`.
- `advancePrice: 10` no currículo do frontend **e** `ADVANCE_PRICING` no backend.

**Ação:** uma única fonte (backend) + endpoint de catálogo (`GET /api/v1/subscriptions/plans` já existe — passar a usá-lo no front).

### 2.5 Erros de HTTP inconsistentes
Quase todo controller devolve `400` para qualquer falha:
```js
catch (error) { return ResponseHelper.error(res, error.message, 400, error); }
```
Isso transforma "banco fora do ar" em "dados inválidos" e impede o front de reagir corretamente (ex.: mostrar "tente mais tarde" em vez de "corrija o campo").

**Ação:** criar `AppError` com `status` próprio (400/403/404/409/422/503) e um middleware único de erro.

---

## 3. Acessibilidade (WCAG 2.2 AA)

| # | Achado | Onde | Correção |
|---|---|---|---|
| A1 | `<div role="progressbar">` em vez de `<progress>` — reprovado pelo `html-validate` | `aulas.html:53` | Usar `<progress max="100" value="0">` e atualizar `value` no JS |
| A2 | `aria-valuenow="7"` fixo no HTML enquanto o texto mostra `1/40` | `aulas.html:53` | Valor inicial `0`; JS atualiza `value` e `aria-valuetext` |
| A3 | Banner de cookies/promo e botão de tema iniciam com `hidden` e só aparecem via JS | `index.html:38,54` | Se o JS falhar, o aviso de cookies (LGPD) nunca aparece. Renderizar no HTML e usar JS só para o "fechar" |
| A4 | Botão ▶ do player anuncia "Reproduzir aula atual" mas não reproduz nada | `aulas.html:96` | Implementar player real ou remover o botão até existir |
| A5 | Vídeo do trailer sem legendas/transcrição | `index.html:170` | `<track kind="captions">` + link para transcrição |
| A6 | Mensagens de erro/sucesso diferenciadas só por cor | `checkout.js:119`, `aulas.js:110` | Ícone + prefixo textual ("Erro:", "Sucesso:") |
| A7 | `aria-pressed` do tema só existe na home; nas outras páginas é só `aria-label` | `aulas.html:37`, `termos-de-uso.html:26` | Padronizar `aria-pressed` (o `theme.js` antigo ainda existe e conflita com `script.js`) |
| A8 | Dois arquivos de tema diferentes (`theme.js` e `script.js`) alterando `class` e `data-bs-theme` | todo o site | Manter **um** (`script.js`) e apagar `theme.js` |
| A9 | Ícones `bootstrap-icons` (`<i class="bi ...">`) sem `aria-hidden="true"` | páginas legais | Adicionar `aria-hidden="true"` em todos os decorativos |
| A10 | Páginas legais usam `<i>` decorativo **antes** do texto do `<h2>` | `termos-de-uso.html:38` etc. | Mover ou esconder do leitor de tela |
| A11 | Contraste: `text-muted small` e `badge-scheduled-ms` sobre fundo claro | `aulas.html`, `style.css` | Garantir 4.5:1 (usar `--color-muted` mais escuro) |
| A12 | Acordeões: `role="region"` em todos os painéis gera muitos marcos para leitor de tela | `script.js:242`, `aulas.js:343` | Remover `role="region"` (padrão ARIA Accordion só recomenda quando há ≤6 painéis) |
| A13 | Foco do `skip-link` sem `:focus-visible` em páginas legais (usam `visually-hidden-focusable`) | legais | Unificar o padrão com o da home (`.skip-link`) |
| A14 | `prefers-reduced-motion` cobre só `.button` | `home.css:951` | Cobrir transições de acordeão e `scroll-behavior` |

---

## 4. Renderização e performance

| # | Achado | Impacto | Correção |
|---|---|---|---|
| P1 | Home renderiza **todo** o conteúdo por JS (instrutores, currículo, cursos) | Sem JS = 3 blocos vazios; LCP atrasado; SEO fraco | Pré-renderizar o HTML estático e usar JS só para interação (ou SSG) |
| P2 | `eliseu.webp` com **1,3 MB** | Peso enorme na home | Redimensionar para 2 tamanhos (~200px/400px) e usar `srcset` |
| P3 | `loading="lazy"` + `decoding="async"` ausentes na imagem do hero em outras páginas | LCP | `fetchpriority="high"` no hero (já existe na home — replicar) |
| P4 | Nenhum arquivo tem versionamento (`?v=`) | Deploy novo = usuário com CSS/JS antigo em cache | Hash no nome (`home.9f2c1.css`) gerado no build |
| P5 | Bootstrap e Google Fonts vêm de CDN externo na maioria das páginas | Bloqueio de render + dependência de terceiro | Self-hostar as fontes (`font-display: swap`) e o CSS crítico |
| P6 | Truque `media="print" onload="this.media='all'"` para CSS | Viola CSP e causa FOUC | `<link rel="preload" as="style">` + `onload` controlado, ou CSS normal |
| P7 | ~10 arquivos HTML repetem header, nav e footer manualmente | Manutenção: mudar o menu exige editar 10 arquivos | Layout parcial (template) ou componente no build |
| P8 | `all_html.json` e `index.json` (117 KB) estão publicados em `src/frontend/` | Exposição de conteúdo duplicado e peso extra no deploy | Remover da pasta pública (mover para `docs/`) |
| P9 | Botão de tema e banners com `hidden` → "salto" visual no carregamento | CLS | Definir estado inicial no HTML, não no JS |
| P10 | `style.css` e `checkout.css` carregados inteiros em todas as páginas | CSS não usado | Separar CSS crítico por página |

---

## 5. Manutenção e boas práticas

| # | Achado | Detalhe |
|---|---|---|
| M1 | **Dois middlewares de autenticação** | `auth.middleware.js` e `rbac.middleware.js` com regras diferentes. Só o segundo é usado. Apagar o primeiro. |
| M2 | **Raiz poluída** | `scratch.js`, `scratch_strip.js`, `strip_all_comments.js`, `db_setup.js`, `init_db.js`, `create_table.js`, `test-db.js`, `test_create_payment.js`, `test_preference.json`, `server.js`, `package.json.backup`, `package-lock.json.backup`, `AJUSTES_TAMANHO.md` |
| M3 | **Testes com extensão `.jsx`** sem JSX | Renomear para `.test.js`; ajustar `npm test` |
| M4 | **Validadores existem, mas não rodam no CI** | `lint:home` cobre só 1 HTML e 1 CSS; `html-validate "src/frontend/*.html"` acusa **18 erros** (inline styles, `&` cru, `<button>` sem `type`) |
| M5 | **Estilos inline** em 6 páginas | Bloqueados pelo próprio `.htmlvalidate.json` (`no-inline-style: error`) |
| M6 | **`&` não escapado** em `referencias.html` (5 ocorrências) | Erro de HTML; pode quebrar em parsers rígidos |
| M7 | **`sanitize()` apaga acentos de outras culturas e emoji** | `/g, '')` em `validateInput.js` remove tudo fora de ASCII+latin1. Nome com emoji/árabe é mutilado silenciosamente |
| M8 | **`/api/whatsapp` sem autenticação se `ADMIN_TOKEN` não existir** | O middleware só valida quando a variável está definida — falha aberta. E aceita token por `?token=` (vai para logs) |
| M9 | **`JWT_SECRET` obrigatório mas ausente do `.env.example`** | Deploy novo quebra com 500 sem indicação |
| M10 | **`generateDigitalSignatureHash` usa fallback `'mente-serena-digital-seal'`** | Se `JWT_SECRET` faltar, o selo digital é forjável |
| M11 | **`rateLimit` global com `max: 100`** para todo o site | Um usuário baixando assets estáticos pode ser bloqueado; webhook é o único isento |
| M12 | **404 da API devolve `index.html`** | Cliente recebe HTML quando espera JSON se a rota não começar com `/api/` |
| M13 | **CORS: erro lançado no callback** | Gera 500 em vez de simplesmente negar a origem |
| M14 | **`server.js` duplicado** (raiz + `src/server.js`) | Dois pontos de entrada; `package.json` aponta para a raiz, `render.yaml` também |
| M15 | **`initialize-database.js` cria tabelas no boot** | Em produção deve ser migração versionada (`src/scripts/migrate_db.js` existe e não é usado) |
| M16 | **N+1 queries** | `listPublishedCourses`, `listUpcomingCourses` e `listCourses` chamam instrutores/módulos em `Promise.all` dentro de `map` |
| M17 | **`console.log/error` espalhados** (~30 chamadas) | `pino` está nas dependências e nunca é usado |
| M18 | **`tests/` usam "banco em memória" com `if` por SQL** | Testes validam o `if`, não o SQL real. Um typo no SQL pode passar |
| M19 | **`scripts/kill-port.js` mata processo por porta** | Perigoso: pode matar um app alheio do usuário |
| M20 | **`purchaseFlow` sem transação** | Checkout cria pedido, chama MP e grava assinatura em passos separados; falha no meio deixa estado parcial |
| M21 | **README desatualizado** | Manda rodar `node test-db.js`; não menciona as rotas `/api/v1`, nem o `.env.test.local` |
| M22 | **`ajustes`/docs duplicados** | `REVISAO_ARQUITETURA_SENIOR.md`, `GUIA_FINAL_CLOUDFLARE.md`, `HISTORICO_E_ALTERACOES.md` com conteúdo sobreposto |

---

## 6. Segurança (resumo acionável)

1. Trocar `localStorage` por cookie `httpOnly` + `Secure` + `SameSite=Lax` para a sessão.
2. Remover `'unsafe-inline'` da CSP: mover os `<script>` inline (`sucesso.html`, `pendente.html`) para arquivos `.js`.
3. `ADMIN_TOKEN`: **falhar fechado** (negar se não configurado) e não aceitar token por query string.
4. `JWT_SECRET`: exigir no boot (`assertEnv()`), sem fallback para o selo digital.
5. `role` do usuário: ler do banco a cada requisição sensível (hoje vem congelado no JWT por 7 dias).
6. `sanitize()`: usar `validator.escape` (ou normalizar NFC) sem destruir caracteres válidos.
7. Adicionar `npm audit`/`npm ci` + `--omit=dev` no pipeline.
8. Rotacionar `MP_ACCESS_TOKEN` (conforme já registrado em `REVISAO_ARQUITETURA_SENIOR.md`).

---

## 7. Plano de correção priorizado

### Fase 0 — Estancar o sangramento (meio dia)
- [ ] Remover conflitos de Git (`whatsapp.js`, `connection.handler.js`)
- [ ] Corrigir encoding de `contato.html`
- [ ] Fazer `npm run lint:all` (novo script) rodar em todos os HTML/CSS e corrigir os 18 erros
- [ ] Corrigir a contagem de aulas (calcular, não escrever à mão)

### Fase 1 — Fonte única de verdade (1–2 dias)
- [ ] Mover currículo para `src/domain/curriculum.js`
- [ ] `GET /api/v1/courses/:slug` usando o domínio
- [ ] `aulas.html` consumir a API com fallback estático
- [ ] Preços só em `plans.js`; frontend lê `/api/v1/subscriptions/plans`

### Fase 2 — Login e painel do instrutor (1 semana)
- [ ] Auth: login, refresh, logout, forgot, ativação (scrypt + cookie httpOnly)
- [ ] `instrutor.html` + `instrutor.js` (meus módulos, minhas aulas, enviar rascunho, ver status)
- [ ] CRUD de aula pelo instrutor (`PATCH /instructor/lessons/:id`)
- [ ] Upload de vídeo com URL assinada
- [ ] Tela de revisão para o admin (`admin.html`)

### Fase 3 — Renderização e acessibilidade (3–5 dias)
- [ ] Pré-renderizar home (ou gerar HTML no build)
- [ ] Otimizar `eliseu.webp` (1,3 MB → ~60 KB) + `srcset` em todas as fotos
- [ ] Self-host de fontes e Bootstrap
- [ ] Versionamento de assets
- [ ] Corrigir A1–A14 da seção 3
- [ ] Teste automatizado de acessibilidade (`axe-core` no CI)

### Fase 4 — Robustez (contínuo)
- [ ] `AppError` + middleware de erro único
- [ ] Logger `pino` no lugar de `console.*`
- [ ] Testes de integração com banco real (docker-compose MySQL)
- [ ] Migrações versionadas no boot (substituir `CREATE TABLE IF NOT EXISTS`)
- [ ] Limpar a raiz do projeto e o `src/frontend` (mover JSONs para `docs/`)

---

## 8. Checklist rápido de "pronto para produção"

- [ ] `grep -r "<<<<<<<" src` retorna vazio
- [ ] Todos os HTML passam em `html-validate`
- [ ] Todo CSS passa em `stylelint` (ou regras ajustadas com justificativa)
- [ ] Login funciona com senha real e senha pode ser redefinida
- [ ] Painel do instrutor permite criar, editar e ver status de uma aula
- [ ] Área do aluno carrega aulas da API e registra progresso
- [ ] Nenhum console.log no caminho de produção; logs em `pino`
- [ ] Nenhum token em `localStorage`
- [ ] Lighthouse mobile ≥ 90 em performance e acessibilidade na home, `aulas.html` e `checkout.html`
- [ ] Teste de compra em sandbox do Mercado Pago concluído com webhook validado
