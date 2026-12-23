# Análise de produto — Mente Serena (visão de arquiteto de software)

Data: 2027. Análise feita sobre o estado real do repositório, não sobre
suposições. Cada item abaixo cita o que existe (ou não existe) em `src/`.

---

## Veredito

O diagnóstico externo está **correto no essencial**: o Mente Serena hoje é um
curso por assinatura bem embalado, não um SaaS. O valor está 100% no conteúdo
(40 aulas) e conteúdo tem consumo finito — quem termina, cancela.

Mas a análise externa **errou em um ponto grave** e **exagerou em outro**.
Vou separar os três blocos: o que já está pronto, o que foi superestimado e
o que realmente falta.

---

## 1. O encanamento de pagamento — JÁ ESTÁ FECHADO

A análise diz: *"não fica claro se o webhook libera acesso automático"* e
*"fechar o encanamento — Mercado Pago, webhook, liberação automática,
cancelamento self-service"*.

**Isso já está implementado.** Verificado no código:

| Item da análise | Estado real | Onde |
|---|---|---|
| Webhook recebe notificação | ✅ | `src/routes/webhook.routes.js` |
| Webhook valida assinatura HMAC | ✅ | `src/middlewares/verifyWebhook.js` |
| Consulta a API oficial do MP | ✅ | `subscriptionService.reconcileWithMercadoPago` |
| Compara valor e moeda | ✅ | `transaction_amount` + `currency_id === 'BRL'` |
| Idempotência (webhook repetido) | ✅ | `ON CONFLICT DO NOTHING` em `uso_cupons` |
| Libera acesso automático | ✅ | `processWebhook` → status da assinatura |
| Cancela assinatura | ✅ | `POST /api/v1/subscriptions/cancel` (autenticado) |
| Plano de período / upgrade | ✅ | `requestAdvance`, `plans.js` |
| Verify com e-mail do comprador | ✅ | reforçado na auditoria de segurança |

**Conclusão:** este bloco **não** é trabalho pendente. Crescer agora não
"multiplica problema" — o encanamento já aguenta. O que falta aqui é só
**e-mail transacional** (ver item 4).

### 4. E-mails transacionais — FALTA DE VERDADE

Não existe **nenhuma** biblioteca de e-mail no `package.json`
(sem nodemailer, sem sendgrid, sem resend). O sistema não envia:

- boas-vindas
- falha de cobrança
- renovação próxima
- recibo

Isso é **churn involuntário puro**: o cartão falha, o aluno não sabe, é
bloqueado, cancela e reclama. É o item com melhor custo/benefício de toda a
lista — poucas linhas de código, impacto direto em receita.

**Prioridade: alta. Esforço: baixo.**

---

## 2. A ferramenta central — CONFIRMADO, é o buraco maior

Verificado: o site tem `aulas.html` (lista de módulos/aulas) e
`progress.routes.js` com **apenas** `aula_id`, `modulo_id`, `concluida`,
`segundos_assistidos`.

Ou seja: o único "progresso" hoje é **marcar aula como vista**. Não há:

- check-in emocional
- diário de conversas difíceis
- mapa de gatilhos
- plano semanal
- dashboard com sequência de dias ativos
- próxima ação recomendada

**A análise está certa.** Enquanto o produto for "lista de 40 aulas +
checkbox", o churn é estrutural. Quem assiste tudo, cancela.

### A modelagem do MVP (alinhada ao Postgres/Supabase atual)

O projeto já migrou para Postgres. As tabelas abaixo seguem o mesmo padrão
das existentes (`criado_em`, `atualizado_em`, `usuario_id`):

```sql
-- 1. Check-in emocional
CREATE TABLE check_ins (
  id BIGSERIAL PRIMARY KEY,
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  emocao TEXT NOT NULL,              -- 'ansiedade', 'raiva', 'tristeza'...
  intensidade SMALLINT CHECK (intensidade BETWEEN 1 AND 10),
  situacao TEXT,                     -- o que aconteceu
  resposta TEXT,                     -- o que eu fiz
  faria_diferente TEXT,              -- o que eu faria diferente
  criado_em TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_checkins_usuario_data ON check_ins (usuario_id, criado_em DESC);

-- 2. Diário de conversas difíceis
CREATE TABLE conversas_dificeis (
  id BIGSERIAL PRIMARY KEY,
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  pessoa TEXT,                       -- com quem (pode ser apelido)
  tema TEXT,
  frase_impulsiva TEXT,              -- o que eu quase disse
  versao_assertiva TEXT,             -- o que eu disse de fato
  resultado TEXT,                    -- como terminou
  criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Mapa de gatilhos / padrões
CREATE TABLE gatilhos (
  id BIGSERIAL PRIMARY KEY,
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  descricao TEXT NOT NULL,           -- 'quando me interrompem'
  emocao_associada TEXT,
  ocorrencias INTEGER DEFAULT 1,
  ultima_ocorrencia TIMESTAMPTZ,
  criado_em TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Plano semanal
CREATE TABLE planos_semanais (
  id BIGSERIAL PRIMARY KEY,
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  semana_inicio DATE NOT NULL,
  aula_id TEXT,                      -- módulo/aula do currículo
  exercicio TEXT,
  pratica_real TEXT,
  concluido BOOLEAN DEFAULT FALSE,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (usuario_id, semana_inicio)
);

-- 5. Sequência de dias ativos (dashboard)
CREATE TABLE atividade_diaria (
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  dia DATE NOT NULL,
  acoes INTEGER DEFAULT 1,
  PRIMARY KEY (usuario_id, dia)
);
```

**Regra de ouro:** o check-in/diário alimenta o dashboard, o dashboard gera a
"próxima ação recomendada", e o plano semanal liga a prática ao currículo.
Isso é o que transforma "biblioteca" em "ferramenta".

---

## 3. Camada de IA — a maior alavanca, mas a mais arriscada

**Está certo** o diagnóstico: reescrever mensagem impulsiva, simular conversa
difícil, nomear emoção, gerar plano de conversa.

**Mas os riscos foram subestimados.** Emoção e relação são **dados sensíveis**
pela LGPD (art. 11). Ao processar isso, você passa a ter:

- dever de consentimento **específico e destacado**
- dever de informar finalidade
- responsabilidade sobre o que a IA responde
- obrigação de ter protocolo de crise (ideação suicida, violência doméstica)

**Recomendação:** IA só depois do MVP da ferramenta estar no ar. Sem o
check-in e o diário preenchidos por alunos reais, você não tem caso de uso
para treinar prompt nem para validar utilidade.

### Regras inegociáveis (concordo com a análise, reforço)

1. Nunca diagnosticar ("você tem ansiedade")
2. Nunca prescrever conduta clínica
3. Disclaimer visível em toda resposta (não em letra miúda)
4. Encaminhamento automático em caso de crise (CVV 188)
5. Consentimento explícito separado para dados sensíveis
6. Log da resposta da IA por 90 dias para auditoria

---

## 4. Prova de valor — CONFIRMADO, e é barato resolver

Verificado: não há depoimento, não há número de alunos, não há print da área
do aluno, não há FAQ no `index.html`.

A headline atual:

> "Relações mais leves começam com uma pausa."

**A crítica está certa.** É bonita, ampla e não promete dor específica. Uma
versão mais concreta:

> "Aprenda a conduzir conversas difíceis sem explodir, sumir ou se culpar."

**Esforço: baixo.** É texto, não é código. Pode ser feito hoje.

**Cuidado:** a regra do projeto proíbe depoimentos fictícios (ver `PACKIA.md`).
Então "prova social" só entra quando existir aluno real. O que já dá para
fazer sem inventar nada:

- FAQ explicando o que é e o que não é
- prints do currículo (as 40 aulas já existem)
- o que você recebe no plano (já descrito em `plans.js`)
- posicionamento explícito: "educação socioemocional, não terapia"

---

## 5. Diferenciação — uma linha, gratuita de fazer

> "Plataforma prática para treinar conversas difíceis, registrar padrões e
> evoluir a comunicação nas relações reais."

Nem YouTube (não tem método nem acompanhamento), nem terapia (não é clínico).
**Isso vai para o topo do `index.html`.**

---

## 6. Rentabilidade — o cálculo tem um erro

A análise projeta:

| Cenário | MRR |
|---|---|
| 1.000 assinantes × R$ 39 | R$ 39.000 |
| 5.000 × R$ 39 | R$ 195.000 |
| 5.000 × R$ 77 | R$ 385.000 |

**A matemática está certa. A premissa, não.**

O mix atual (R$ 30 / R$ 40 / R$ 60) tem ARPU de ~R$ 39 apenas se a
distribuição for uniforme. Na prática:

- a maioria escolhe o plano mais barato (R$ 30)
- o plano de R$ 60 já é o mais completo
- **o plano de período** (bimestral R$ 54, trimestral R$ 81, anual R$ 300)
  traz dinheiro adiantado mas pressiona o caixa

ARPU realista hoje: **R$ 33–36**, não R$ 39.

### Sobre subir para R$ 39 / R$ 79 / R$ 149

**Só funciona depois** que existir software sustentando o preço. Cobrar R$ 79
por "40 aulas e um checkbox" é pedir que o aluno perceba o vazio. Cobrar
R$ 79 por "40 aulas + check-in diário + diário de conversas + dashboard +
IA" é justificável.

**Ordem correta:** ferramenta primeiro → preço depois. A análise acertou nisso
ao dizer "não é cobrar mais pelo mesmo curso".

### Sobre B2B e plano Casal

**Concordo, e é onde está a margem.** O plano de R$ 40 já consome margem com
encontros ao vivo (o formato híbrido atual). B2B (empresas, escolas, clínicas)
e plano Casal escalam sem custo marginal de aula.

Mas são **dois produtos diferentes**: B2B exige nota fiscal, contrato,
onboarding e suporte. Não é "o mesmo site com um plano a mais". Só depois de
haver MEI/CNPJ ativo (hoje o MEI está baixado — ver `PACKIA.md`).

---

## Ordem que EU executaria (diferente da proposta)

| # | Ação | Por quê | Esforço |
|---|---|---|---|
| 1 | **E-mails transacionais** | Churn involuntário é dinheiro saindo hoje | Baixo |
| 2 | **Resolver CNPJ/MEI** | Bloqueia B2B, nota fiscal e o próprio CDC | Depende de você |
| 3 | **MVP da ferramenta** (check-in + diário + plano semanal + dashboard) | Muda a categoria do produto | Alto |
| 4 | **Reposicionar a landing** (headline + FAQ + "não é terapia") | Barato, alto impacto | Baixo |
| 5 | **IA como Plus** | Só faz sentido com caso de uso real | Alto |
| 6 | **B2B / plano Casal** | Só com CNPJ ativo e ferramenta rodando | Alto |

**A diferença em relação à proposta original:** coloquei **e-mails** e
**CNPJ** à frente do MVP. A análise externa assumiu que o encanamento estava
aberto (não está) e não mencionou que o MEI está baixado — que bloquearia
metade do plano de escala (B2B).

---

## O que NÃO fazer

- ❌ Reescrever a história do git (ver análise anterior: risco sem ganho)
- ❌ Subir preço antes da ferramenta existir
- ❌ IA antes de ter alunos usando check-in de verdade
- ❌ Depoimentos fictícios (regra do projeto)
- ❌ B2B antes de resolver CNPJ
- ❌ Trocar MySQL por Postgres "de novo" — a migração já está feita e testada

---

## Fontes verificadas no repositório

- `src/routes/progress.routes.js` — só progresso de aula
- `src/routes/subscription.routes.js` — cancel, verify, advance, status
- `src/routes/webhook.routes.js` — IPN + webhook com HMAC
- `src/frontend/index.html` — headline atual, sem FAQ
- `package.json` — sem biblioteca de e-mail
- `src/config/plans.js` — preços atuais
