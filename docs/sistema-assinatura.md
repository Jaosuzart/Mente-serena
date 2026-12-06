# Sistema de assinatura digital — visão geral

Documento único para entender como o Mente Serena cobra e libera acesso.
Atualizado após os testes de sandbox do Mercado Pago.

## 1. Planos e preços

Fonte única de verdade: `src/config/plans.js`. Nenhum outro arquivo deve
repetir preços.

| Plano | ID | Preço | Trial | Bônus incluídos |
|---|---|---|---|---|
| Teste Grátis | `trial` | R$ 20/mês após 15 dias | 15 dias | nenhum |
| Básico | `mensal1` | R$ 20/mês | — | nenhum |
| Intermediário | `mensal2` | R$ 30/mês | — | módulos 6 e 7 |
| Avançado (Pro) | `mensal3` | R$ 40/mês | — | módulos 6 a 10 |

Adiantamento avulso: R$ 10 por módulo bônus (R$ 15 no Intermediário para todos).

## 2. Dois modos de pagamento

O checkout escolhe o modo automaticamente:

### Modo recorrente (assinatura)
- Requer `MP_WEBHOOK_URL` público com HTTPS
- Cria um `preApproval` no Mercado Pago: cobrança automática todo mês
- O Mercado Pago avisa o servidor a cada renovação via webhook
- **É o modo ideal para produção**

### Modo avulso (fallback)
- Usado quando não há webhook público configurado
- Cria uma preferência de pagamento simples (PIX, boleto, cartão)
- O cliente paga, o acesso é liberado, mas **não há renovação automática**
- Resposta inclui `modo_pagamento: 'avulso'` e um campo `aviso`

**Importante:** antes, a ausência de webhook gerava HTTP 500 e a venda era
perdida. Agora o checkout cai para o modo avulso e o cliente consegue pagar.

## 3. Fluxo completo

```
1. Cliente preenche nome, e-mail, plano e forma de pagamento
2. POST /create_preference
   ├─ valida entrada (nome, e-mail, plano, método)
   ├─ aplica cupom, se houver
   ├─ reserva vaga do trial, se for plano trial
   ├─ cria o pedido no banco com status "iniciando"
   ├─ tenta assinatura recorrente
   │   └─ sem webhook público? → cria checkout avulso
   ├─ registra assinatura digital (status pendente)
   ├─ garante que o aluno tenha conta
   └─ devolve init_point (link do Mercado Pago)
3. Cliente paga no Mercado Pago
4. Mercado Pago chama o webhook (POST /webhook)
   ├─ valida assinatura HMAC do MP
   ├─ confere valor pago == valor esperado
   ├─ confere moeda BRL
   ├─ impede reutilização do mesmo payment_id
   ├─ bloqueia regressão de estado terminal
   └─ atualiza o pedido para "aprovado"
5. Acesso liberado: 20 aulas iniciais + bônus conforme o plano
```

## 4. Endpoints

| Método | Rota | Autenticação | Função |
|---|---|---|---|
| POST | `/create_preference` | pública (rate limit) | cria o checkout |
| POST | `/validar_cupom` | pública | valida cupom de desconto |
| POST | `/claim_free_spot` | pública | reserva vaga gratuita |
| GET | `/api/v1/subscriptions/plans` | pública | catálogo de planos |
| GET | `/api/v1/subscriptions/status` | JWT | status da assinatura |
| POST | `/api/v1/subscriptions/verify` | limitada | reconcilia com o MP |
| POST | `/api/v1/subscriptions/access-token` | limitada | emite token de acesso |
| POST | `/api/v1/subscriptions/advance` | JWT | adianta módulo bônus |
| POST | `/api/v1/subscriptions/cancel` | JWT | cancela a assinatura |
| POST | `/webhook` | HMAC do MP | confirma pagamentos |

## 5. Estados da assinatura

| Estado | Significado | Libera aulas? |
|---|---|---|
| `pendente` | pagamento iniciado, sem confirmação | não |
| `trial` | período de teste ativo | sim |
| `ativa` | pagamento confirmado | sim |
| `pausada` | suspensa pelo cliente | não |
| `inadimplente` | pagamento recusado | não |
| `cancelada` | encerrada | não |

## 6. Direitos de acesso (entitlements)

Calculados por `computeEntitlements()` em `subscriptionService.js`:

- **Todos os planos ativos:** 20 aulas iniciais (módulos 1 a 5)
- **Avançado:** os 5 módulos bônus liberados de imediato
- **Intermediário:** módulos 6 e 7 antecipados
- **Básico/Trial:** bônus pelo cronograma (7 dias entre cada) ou comprando adiantamento
- **Adiantamento avulso:** libera o módulo na hora, com registro próprio

## 7. Segurança

| Proteção | Onde está |
|---|---|
| Validação de ambiente no boot | `src/config/env.js` |
| Assinatura HMAC do webhook | `src/middlewares/verifyWebhook.js` |
| Valor pago conferido | `webhook.controller.js` |
| Idempotência por payment_id | `webhook.controller.js` |
| Resistência a regressão de estado | `webhook.controller.js` |
| Selo digital da assinatura | `generateDigitalSignatureHash()` |
| Rate limit no checkout | `src/middlewares/rateLimit.js` |
| JWT em cookie httpOnly | `auth.controller.js` |

## 8. Testar em sandbox

```bash
# Verifica um plano específico
node scripts/test-checkout-sandbox.js mensal1 credit_card
```

O script:
1. confere a credencial (aborta se a conta não tiver tag `test_user`)
2. cria a preferência no Mercado Pago
3. confere se o valor devolvido bate com o plano
4. imprime o link de pagamento

Planos válidos: `trial`, `mensal1`, `mensal2`, `mensal3`.
Métodos: `credit_card`, `pix`, `boleto`, `todos`.

Para testar assinatura recorrente, configure `MP_WEBHOOK_URL` com uma URL
pública HTTPS (ngrok, Cloudflare Tunnel ou o domínio de produção).

## 9. Variáveis de ambiente essenciais

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `JWT_SECRET` | sim | assina tokens e o selo digital |
| `MP_ACCESS_TOKEN` | sim | credencial do Mercado Pago |
| `MP_WEBHOOK_URL` | para recorrente | URL pública que o MP chama |
| `MP_WEBHOOK_SECRET` | sim | valida a origem do webhook |
| `DB_*` ou `DATABASE_URL` | sim | conexão MySQL |
| `FRONTEND_URL` | sim | origem das páginas de retorno |

## 10. Pendências antes de vender de verdade

1. **Testar o ciclo completo** pagando no link do sandbox e confirmando que o
   webhook muda o pedido para "aprovado".
2. **Envolver o checkout em transação** para evitar estado parcial se o
   Mercado Pago falhar no meio.
3. **Corrigir `src/config/test-environment.js`**: ele exige prefixo `TEST-`,
   mas contas de teste atuais usam `APP_USR-` com tag `test_user`.
4. **Trocar o túnel temporário** por um túnel nomeado ou pelo domínio de
   produção antes de divulgar o site.

## 11. Webhook e túnel HTTPS

### Chave do webhook (MP_WEBHOOK_SECRET)

Fica em `.env` (produção) e `.env.development` (desenvolvimento). São 64
caracteres hexadecimais. Para obter em caso de perda:

**Mercado Pago → Suas integrações → sua aplicação → Webhooks → Chave secreta**

Sem ela o servidor responde **503** e bloqueia toda notificação — proteção
contra pagamento forjado.

### Túnel HTTPS para desenvolvimento

A assinatura recorrente precisa de URL pública: o Mercado Pago chama o
servidor a cada renovação e não alcança `localhost`.

```powershell
# 1. Servidor local
npm run dev

# 2. Em outro terminal: abre o túnel
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --url http://localhost:3001
```

O comando imprime uma URL `https://algo-aleatorio.trycloudflare.com`.
Copie para o `.env.development`:

```
MP_WEBHOOK_URL=https://algo-aleatorio.trycloudflare.com/webhook
```

Depois reinicie o servidor. Confira com:

```
https://algo-aleatorio.trycloudflare.com/health
```

**Atenção:** a URL do túnel rápido muda a cada reinício. Para uso contínuo,
crie um túnel nomeado (gratuito, exige conta Cloudflare) e use um domínio fixo.

### Erro "User bad request" na assinatura

Sintoma: o checkout devolve 400 e o log mostra apenas `User bad request`.
Causa: o Mercado Pago recusa o `preApproval` com mensagem genérica.

Códigos reais por trás desse erro:

| Código do MP | Significado | Solução |
|---|---|---|
| `guest_site_mismatch` | comprador de outro país/site | usar e-mail `@testuser.com` do Brasil |
| `Payer and collector cannot be the same user` | comprador = vendedor | usar outro e-mail |
| `payer_email is required` | conta não aceita ausência do campo | sempre enviar o e-mail |

O sistema agora traduz esses códigos em `motivo_fallback` e **cai
automaticamente para o checkout avulso** — o cliente nunca perde a compra.

E-mails de comprador que funcionam no sandbox:

```
comprador.teste@testuser.com
```

### Como o webhook é validado

1. O Mercado Pago envia o header `x-signature` (formato `ts=...,v1=...`)
2. O servidor monta o manifesto: `id:{dataId};request-id:{id};ts:{ts};`
3. Calcula HMAC-SHA256 com `MP_WEBHOOK_SECRET`
4. Compara com tempo constante (evita ataque de temporização)
5. Recusa timestamp com mais de **5 minutos** (evita replay)
6. Depois consulta a API oficial e confere **valor** e **moeda**
7. Registra o `payment_id` para não liberar acesso duas vezes
