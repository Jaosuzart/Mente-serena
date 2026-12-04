# Plano de Migração de Banco e Refatoração — `order_id`

## 1. Objetivo
Evoluir o modelo relacional de pedidos e assinaturas sem quebrar o ambiente atual em produção, eliminando:
1. Polimorfismo implícito de `pedidos.order_id` (`UUID` vs `adv-UUID`);
2. Ausência de `valor_esperado`, `moeda`, `metodo_pagamento` e `cupom_codigo` diretamente na tabela `pedidos`;
3. Mistura de `preference_id` (Checkout Pro) e `mp_preapproval_id` (Assinaturas) na mesma coluna;
4. Índices duplicados (`idx_order_id` + `uk_pedidos_order_id`);
5. Impossibilidade de auditar `assinatura_digital_hash` por falta de precisão de milissegundos em `assinado_em`.

---

## 2. Fases de Execução (Zero Downtime)

### Fase 1 — Já aplicada no código (compatível com o schema atual)
- **`issueAccessToken` (`/api/v1/subscriptions/access-token`)**: exige `email` + (`order_id` ou `subscription_code`), bloqueando emissão de JWT apenas com e-mail ou apenas com `order_id`.
- **`reconcileWithMercadoPago` (`/api/v1/subscriptions/verify`)**: valida `mpData.external_reference === orderId`, valida moeda `BRL` e valor pago, e oculta PII (`email`, `nome`, `mpPreapprovalId`) quando a requisição não está autenticada.
- **`webhook.controller.js`**: valida moeda `BRL` e valor esperado no tópico `payment`, impede reutilização do mesmo `payment_id` entre pedidos distintos, bloqueia regressão de estado terminal, lê cupom prioritariamente de `assinaturas` (vinculado ao `order_id`) e responde `200` para `order_id` inexistente (evitando retries infinitos do Mercado Pago).
- **`OrderModel` & `SubscriptionModel`**: janela de 24h em `findPendingOrder`, guardas de transição de estado no `UPDATE pedidos`, revogação de módulos adiantados em estorno (`reembolsado`/`cancelado`) e `subscription_code` ampliado para 12 caracteres alfanuméricos.

### Fase 2 — Migração do MySQL (executar `src/scripts/migrate_order_id_v2.sql`)
1. Faça snapshot/backup no painel da Aiven antes da execução.
2. Execute `src/scripts/migrate_order_id_v2.sql` em janela de baixo tráfego (ou via script Node com `DB_*` do `.env`).
3. Confira com `SHOW CREATE TABLE pedidos;` e `SELECT tipo, COUNT(*) FROM pedidos GROUP BY tipo;`.

### Fase 3 — Próxima evolução de autenticação (recomendado para produção)
- Substituir o login por `email + order_id` em `aulas.html` por **Magic Link / OTP de 6 dígitos** enviado via Brevo SMTP (cujas variáveis `SMTP_*` já existem no projeto), preservando o `order_id` apenas como identificador interno e de suporte.
- Após rodar a Fase 2, passar a gravar `tipo`, `parent_order_id`, `metodo_pagamento`, `valor_esperado`, `cupom_codigo` e `mp_preapproval_id` diretamente em `OrderModel.createOrder`.
