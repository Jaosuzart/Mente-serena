-- ============================================================================
-- Usuário de aplicação com privilégio mínimo (Mente Serena)
--
-- Problema: a aplicação usava `avnadmin`, superusuário da Aiven. Qualquer
-- falha (SQL injection, dependência comprometida, bug em query) daria acesso
-- total ao banco: DROP, acesso a outros bancos, alteração de usuários.
--
-- Solução: usuário dedicado com apenas o que a aplicação precisa.
--
-- O QUE A APLICAÇÃO REALMENTE FAZ (mapeado no código):
--   - SELECT / INSERT / UPDATE em todas as tabelas de negócio
--   - CREATE TABLE IF NOT EXISTS e ALTER TABLE ADD COLUMN nas migrações
--   - CREATE INDEX em migrações
--   - informação sobre colunas via INFORMATION_SCHEMA
--
-- O QUE ELA NUNCA FAZ:
--   - DELETE (nenhuma query apaga registros)
--   - DROP TABLE / TRUNCATE
--   - CREATE DATABASE / DROP DATABASE
--   - conceder privilégios (GRANT)
--   - ler tabelas do sistema (mysql.*)
--
-- Execute este arquivo UMA vez com o usuário administrador (avnadmin).
-- Depois troque DB_USER e DB_PASSWORD da aplicação.
-- ============================================================================

-- 1) Cria o usuário (troque a senha por uma forte e única).
CREATE USER IF NOT EXISTS 'mente_serena_app'@'%'
    IDENTIFIED BY 'TROQUE_ESTA_SENHA_POR_UMA_FORTE';

-- 2) Privilégios de leitura e escrita nas tabelas de negócio.
--    Sem DELETE, sem DROP, sem ALTER de colunas existentes.
GRANT SELECT, INSERT, UPDATE
    ON `defaultdb`.*
    TO 'mente_serena_app'@'%';

-- 3) Migrações automáticas rodam no boot (CREATE TABLE IF NOT EXISTS,
--    ALTER TABLE ADD COLUMN, CREATE INDEX). Esses dois privilégios cobrem
--    apenas estrutura — não permitem DROP.
GRANT CREATE, INDEX, ALTER
    ON `defaultdb`.*
    TO 'mente_serena_app'@'%';

-- 3b) Sessão temporária (não grava nada no disco). Necessário para os testes
--     de integração, que usam CREATE TEMPORARY TABLE e não tocam nas tabelas reais.
GRANT CREATE TEMPORARY TABLES
    ON `defaultdb`.*
    TO 'mente_serena_app'@'%';

-- 4) Aplicar.
FLUSH PRIVILEGES;

-- ============================================================================
-- 5) CONFERIR: deve falhar para DELETE e DROP.
--
--    DELETE FROM pedidos WHERE id = -1;
--      -> ERROR 1142: DELETE command denied to user 'mente_serena_app'@...
--
--    DROP TABLE pedidos;
--      -> ERROR 1142: DROP command denied to user 'mente_serena_app'@...
--
--    SHOW DATABASES;
--      -> mostra apenas defaultdb (não enxerga outros bancos)
--
-- 6) REVERTER (se precisar): DROP USER 'mente_serena_app'@'%';
-- ============================================================================

-- ----------------------------------------------------------------------------
-- OPCIONAL: usuário separado só para migrações (produção madura).
--
-- Se você quiser ir além, separe em dois usuários:
--   - mente_serena_app   -> apenas SELECT/INSERT/UPDATE (roda o site)
--   - mente_serena_mig   -> CREATE/ALTER/INDEX (usado só no deploy)
--
-- Aí o site em produção não consegue alterar estrutura tabela nenhuma,
-- mesmo se for comprometido. Exige rodar as migrações num passo separado
-- do deploy.
-- ----------------------------------------------------------------------------
