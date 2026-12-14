/**
 * Compatibilidade de SQL entre os dois drivers suportados (MySQL e Postgres).
 *
 * O projeto nasceu em MySQL e foi migrado para Postgres (Supabase). Vários
 * models ainda escrevem SQL no dialeto MySQL: `UTC_TIMESTAMP()`, `CURDATE()`,
 * `?` como marcador de parâmetro, `INSERT IGNORE`, `ON DUPLICATE KEY`, etc.
 *
 * `adaptarSql` traduz essas construções para o Postgres na hora da consulta,
 * em um único lugar. Assim os models continuam legíveis no dialeto original
 * e o boot para de quebrar com `42601 syntax error` / `42703 column does not exist`.
 */

/** Converte `?` posicionais em `$1, $2, ...` (ignora `?` dentro de strings). */
function marcadoresPosicionais(sql) {
    let indice = 0;
    let dentroDeString = false;
    let aspas = '';
    let saida = '';

    for (let i = 0; i < sql.length; i += 1) {
        const c = sql[i];

        if (dentroDeString) {
            saida += c;
            if (c === aspas) {
                // '' (aspa dobrada) continua dentro da string
                if (sql[i + 1] === aspas) { saida += sql[i + 1]; i += 1; } else { dentroDeString = false; }
            }
            continue;
        }

        if (c === "'" || c === '"') { dentroDeString = true; aspas = c; saida += c; continue; }

        if (c === '?') { indice += 1; saida += '$' + indice; continue; }
        saida += c;
    }

    return saida;
}

/**
 * Traduz o SQL do dialeto MySQL para o Postgres.
 * @param {string} sql
 * @returns {string}
 */
function adaptarSql(sql) {
    if (typeof sql !== 'string' || sql.length === 0) return sql;

    let out = sql;

    // Funções de data/hora
    out = out.replace(/\bUTC_TIMESTAMP\s*\(\s*\)/gi, 'NOW() AT TIME ZONE \'UTC\'');
    out = out.replace(/\bCURDATE\s*\(\s*\)/gi, 'CURRENT_DATE');
    out = out.replace(/\bNOW\s*\(\s*\)/gi, 'NOW()');
    out = out.replace(/\bIFNULL\s*\(/gi, 'COALESCE(');

    // INSERT IGNORE INTO x (...) VALUES (...) -> INSERT INTO x (...) VALUES (...) ON CONFLICT DO NOTHING
    const insertIgnore = /^\s*INSERT\s+IGNORE\s+INTO/i.test(out);
    if (insertIgnore) {
        out = out.replace(/INSERT\s+IGNORE\s+INTO/i, 'INSERT INTO');
        if (!/ON\s+CONFLICT/i.test(out)) {
            out = out.trimEnd().replace(/;?\s*$/, '') + ' ON CONFLICT DO NOTHING';
        }
    }

    // ON DUPLICATE KEY UPDATE ... -> ON CONFLICT DO NOTHING (aproximação segura)
    out = out.replace(/\bON\s+DUPLICATE\s+KEY\s+UPDATE\b[\s\S]*$/i, 'ON CONFLICT DO NOTHING');

    // DATE_SUB(NOW(), INTERVAL 24 HOUR) -> NOW() - INTERVAL '24 hours'
    out = out.replace(
        /DATE_SUB\s*\(\s*NOW\s*\(\s*\)\s*,\s*INTERVAL\s+(\d+)\s+(HOUR|DAY|MINUTE|SECOND)\s*\)/gi,
        (_, n, unidade) => `NOW() - INTERVAL '${n} ${unidade.toLowerCase()}s'`
    );
    // INTERVAL 24 HOUR (forma MySQL solta) -> INTERVAL '24 hours'
    out = out.replace(
        /\bINTERVAL\s+(\d+)\s+(HOUR|DAY|MINUTE|SECOND)\b/gi,
        (_, n, unidade) => `INTERVAL '${n} ${unidade.toLowerCase()}s'`
    );
    // DATE_ADD / ADDDATE simples
    out = out.replace(
        /DATE_ADD\s*\(\s*NOW\s*\(\s*\)\s*,\s*INTERVAL\s+'?(\d+)\s+(HOUR|DAY|MINUTE|SECOND)s?'?\s*\)/gi,
        (_, n, unidade) => `NOW() + INTERVAL '${n} ${unidade.toLowerCase()}s'`
    );

    // FIELD(col, 'a', 'b', 'c') -> CASE WHEN col='a' THEN 1 ... END
    // Usado para ordenar por uma ordem específica de valores (só existe no MySQL).
    out = traduzirField(out);

    // Marcadores posicionais
    out = marcadoresPosicionais(out);

    return out;
}

/**
 * Converte `FIELD(coluna, 'a', 'b', 'c')` em um CASE/ ordenação equivalente:
 *   CASE coluna WHEN 'a' THEN 1 WHEN 'b' THEN 2 WHEN 'c' THEN 3 ELSE 4 END
 * Funciona tanto em SELECT quanto em ORDER BY (foo, coluna).
 */
function traduzirField(sql) {
    const marca = 'FIELD(';
    let resultado = sql;
    let limite = 20; // proteção contra laço infinito em SQL malformado

    while (limite-- > 0) {
        const inicio = resultado.toUpperCase().indexOf(marca);
        if (inicio === -1) break;

        // Encontra o parêntese de fechamento respeitando aspas e aninhamento.
        let i = inicio + marca.length;
        let nivel = 1;
        let dentroDeAspas = null;
        for (; i < resultado.length && nivel > 0; i++) {
            const c = resultado[i];
            if (dentroDeAspas) {
                if (c === dentroDeAspas) dentroDeAspas = null;
                continue;
            }
            if (c === "'" || c === '"') { dentroDeAspas = c; continue; }
            if (c === '(') nivel += 1;
            else if (c === ')') nivel -= 1;
        }
        if (nivel !== 0) break;

        const corpo = resultado.slice(inicio + marca.length, i - 1);
        const fim = i;

        const partes = dividirTopo(corpo, ',');
        if (partes.length < 2) break;

        const coluna = partes[0].trim();
        const valores = partes.slice(1).map(p => p.trim());

        const whens = valores
            .map((v, indice) => `WHEN ${v} THEN ${indice + 1}`)
            .join(' ');
        const caseExpr = `CASE ${coluna} ${whens} ELSE ${valores.length + 1} END`;

        resultado = resultado.slice(0, inicio) + caseExpr + resultado.slice(fim);
    }

    return resultado;
}

/** Divide uma string pelo separador apenas no nível mais alto (fora de parênteses/aspas). */
function dividirTopo(texto, separador) {
    const partes = [];
    let atual = '';
    let nivel = 0;
    let aspasSql = null;

    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (aspasSql) {
            atual += c;
            if (c === aspasSql) aspasSql = null;
            continue;
        }
        if (c === "'" || c === '"') { aspasSql = c; atual += c; continue; }
        if (c === '(') { nivel += 1; atual += c; continue; }
        if (c === ')') { nivel -= 1; atual += c; continue; }
        if (c === separador && nivel === 0) { partes.push(atual); atual = ''; continue; }
        atual += c;
    }
    partes.push(atual);
    return partes;
}

/**
 * O Postgres aceita `LIMIT $1` normalmente, então não é preciso traduzir o
 * `?` do LIMIT — só garantir que o valor seja um inteiro válido.
 * (Mantido como utilitário para quem precisar validar antes de enviar.)
 */
function limitSeguro(valor, padrao = 20) {
    const n = Number(valor);
    if (!Number.isFinite(n) || n <= 0) return padrao;
    return Math.min(Math.floor(n), 1000);
}

module.exports = { adaptarSql, marcadoresPosicionais, limitSeguro };
