-- Migração incremental do modelo de pedidos / order_id (MySQL 8+)
-- Execute após backup prévio do banco na Aiven.

-- 1. Enriquecer tabela pedidos com metadados imutáveis da intenção de compra
ALTER TABLE pedidos
    ADD COLUMN IF NOT EXISTS tipo ENUM('assinatura', 'avulso', 'adiantamento') NOT NULL DEFAULT 'assinatura' AFTER order_id,
    ADD COLUMN IF NOT EXISTS parent_order_id VARCHAR(100) NULL AFTER tipo,
    ADD COLUMN IF NOT EXISTS mp_preapproval_id VARCHAR(100) NULL AFTER preference_id,
    ADD COLUMN IF NOT EXISTS metodo_pagamento VARCHAR(30) NULL AFTER plano,
    ADD COLUMN IF NOT EXISTS valor_esperado DECIMAL(10, 2) NULL AFTER metodo_pagamento,
    ADD COLUMN IF NOT EXISTS moeda CHAR(3) NOT NULL DEFAULT 'BRL' AFTER valor_esperado,
    ADD COLUMN IF NOT EXISTS cupom_codigo VARCHAR(50) NULL AFTER moeda,
    ADD COLUMN IF NOT EXISTS desconto_percentual INT NOT NULL DEFAULT 0 AFTER cupom_codigo,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

-- 2. Remover índice duplicado em pedidos.order_id (uk_pedidos_order_id já indexa a coluna)
ALTER TABLE pedidos
    DROP INDEX idx_order_id;

-- 3. Índices operacionais úteis
ALTER TABLE pedidos
    ADD INDEX idx_pedidos_email_plano_status (email, plano, status, created_at),
    ADD INDEX idx_pedidos_parent_order (parent_order_id),
    ADD INDEX idx_pedidos_preapproval (mp_preapproval_id);

-- 4. Backfill de registros históricos
UPDATE pedidos
SET tipo = 'adiantamento'
WHERE order_id LIKE 'adv-%';

UPDATE pedidos p
LEFT JOIN assinaturas a ON a.order_id = p.order_id
SET
    p.mp_preapproval_id = COALESCE(p.mp_preapproval_id, a.mp_preapproval_id),
    p.valor_esperado = COALESCE(p.valor_esperado, a.valor_mensal),
    p.cupom_codigo = COALESCE(p.cupom_codigo, a.cupom_aplicado),
    p.desconto_percentual = COALESCE(NULLIF(p.desconto_percentual, 0), a.desconto_percentual, 0)
WHERE p.order_id NOT LIKE 'adv-%';

-- 5. Precisão de milissegundos em assinado_em para tornar o selo digital auditável
ALTER TABLE assinaturas
    MODIFY COLUMN assinado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- 6. Chaves estrangeiras (execute apenas após validar que não existem registros órfãos)
-- Diagnóstico prévio recomendado:
--   SELECT a.order_id FROM assinaturas a LEFT JOIN pedidos p ON p.order_id = a.order_id WHERE p.order_id IS NULL;
--   SELECT u.order_id FROM uso_cupons u LEFT JOIN pedidos p ON p.order_id = u.order_id WHERE p.order_id IS NULL;

ALTER TABLE assinaturas
    ADD CONSTRAINT fk_assinaturas_pedido
        FOREIGN KEY (order_id) REFERENCES pedidos(order_id)
        ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE uso_cupons
    ADD CONSTRAINT fk_uso_cupons_pedido
        FOREIGN KEY (order_id) REFERENCES pedidos(order_id)
        ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE assinatura_cobrancas
    ADD CONSTRAINT fk_cobrancas_assinatura
        FOREIGN KEY (subscription_id) REFERENCES assinaturas(id)
        ON UPDATE CASCADE ON DELETE RESTRICT;
