/**
 * Instrutores do Presença Magnética — fonte única de verdade do BACKEND.
 * O frontend recebe estes dados por GET /api/v1/courses/instructors.
 *
 * REGRA DO PROJETO (definida pelo usuário em 2026):
 *   A equipe tem APENAS 1 instrutor: João Marcelo.
 *   Victor, Luan Castro, Nilton Lima Filho, Eliseu e Márcia Mariz foram removidos.
 *   Qualquer novo nome só entra aqui depois de decisão explícita.
 */

const INSTRUCTORS = Object.freeze([
    {
        id: 'joao-marcelo',
        name: 'João Marcelo',
        role: 'Coordenação e Inteligência Emocional',
        bio: 'Organizador e curador do Presença Magnética. Conduz os conteúdos sobre autoconhecimento, leitura social, pausa consciente, comunicação não-violenta e relações interpessoais.',
        avatarUrl: 'assets/images/foto_de_joao.webp',
        avatarAlt: 'Retrato de João Marcelo, coordenador e instrutor do Presença Magnética',
        specialties: ['Módulo 01 — Inteligência Emocional', 'Autoconhecimento', 'Leitura Social']
    }
]);

module.exports = { INSTRUCTORS };
