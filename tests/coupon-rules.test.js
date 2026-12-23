/**
 * Regras dos cupons: validade, limite de usos e tipo.
 *
 * Testa a lógica pura de src/models/CupomModel.js (podeSerUsado e
 * normalizarCodigo) sem tocar no banco.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

const CupomModel = require('../src/models/CupomModel');
const { normalizarCodigo } = CupomModel;

// Usa data LOCAL (não toISOString, que é UTC): `podeSerUsado` monta a data em
// horário local, então à noite no Brasil (UTC-3) o ISO cairia no dia seguinte
// e o teste de "cupom vencido" passaria por engano.
function dataDaquiADias(dias) {
    const data = new Date();
    data.setDate(data.getDate() + dias);
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, '0');
    const dia = String(data.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

test('normalizarCodigo aceita variações de escrita', () => {
    assert.equal(normalizarCodigo('mente10'), 'MENTE10');
    assert.equal(normalizarCodigo('  Mente10  '), 'MENTE10');
    assert.equal(normalizarCodigo(''), '');
    assert.equal(normalizarCodigo(null), '');
    assert.equal(normalizarCodigo(undefined), '');
    assert.equal(normalizarCodigo(123), '');
});

test('cupom ativo, sem validade e sem limite é aceito', () => {
    const resultado = CupomModel.podeSerUsado({
        ativo: 1,
        validade: null,
        limite_usos: null,
        usos_realizados: 0
    });
    assert.equal(resultado.ok, true);
});

test('cupom desativado é recusado', () => {
    const resultado = CupomModel.podeSerUsado({ ativo: 0 });
    assert.equal(resultado.ok, false);
    assert.match(resultado.motivo, /inválido ou expirado/i);
});

test('cupom vencido é recusado', () => {
    const resultado = CupomModel.podeSerUsado({
        ativo: 1,
        validade: dataDaquiADias(-1)
    });
    assert.equal(resultado.ok, false);
    assert.match(resultado.motivo, /expirou/i);
});

test('cupom válido até hoje ainda é aceito', () => {
    const resultado = CupomModel.podeSerUsado({
        ativo: 1,
        validade: dataDaquiADias(0)
    });
    assert.equal(resultado.ok, true);
});

test('cupom com limite atingido é recusado', () => {
    const resultado = CupomModel.podeSerUsado({
        ativo: 1,
        limite_usos: 5,
        usos_realizados: 5
    });
    assert.equal(resultado.ok, false);
    assert.match(resultado.motivo, /limite de usos/i);
});

test('cupom com limite ainda disponível é aceito', () => {
    const resultado = CupomModel.podeSerUsado({
        ativo: 1,
        limite_usos: 5,
        usos_realizados: 4
    });
    assert.equal(resultado.ok, true);
});

test('cupom inexistente é recusado', () => {
    const resultado = CupomModel.podeSerUsado(null);
    assert.equal(resultado.ok, false);
});

test('cupom com validade em formato de Date do MySQL é entendido', () => {
    // O driver mysql2 pode devolver DATE como objeto Date.
    const resultado = CupomModel.podeSerUsado({
        ativo: 1,
        validade: new Date(Date.now() + 86400000)
    });
    assert.equal(resultado.ok, true);
});
