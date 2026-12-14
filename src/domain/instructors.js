/**
 * Instrutores do Mente Serena — fonte única de verdade do BACKEND.
 * O frontend recebe estes dados por GET /api/v1/courses/instructors.
 *
 * REGRA DO PROJETO (definida pelo usuário em 2026):
 *   A equipe tem APENAS 2 instrutores: João Marcelo e Victor.
 *   Luan Castro, Nilton Lima Filho, Eliseu e Márcia Mariz foram removidos.
 *   Qualquer novo nome só entra aqui depois de decisão explícita.
 */

const INSTRUCTORS = Object.freeze([
    {
        id: 'joao-marcelo',
        name: 'João Marcelo',
        role: 'Coordenação e Inteligência Emocional',
        bio: 'Estudante de Desenvolvimento de Sistemas e organizador do Mente Serena. Conduz os conteúdos sobre autoconhecimento, leitura social, pausa consciente, ciências humanas e tecnologia.',
        avatarUrl: 'assets/images/foto_de_joao.webp',
        avatarAlt: 'Retrato de João Marcelo, coordenador e instrutor do Mente Serena',
        specialties: ['Módulo 01 — Inteligência Emocional', 'Autoconhecimento', 'Leitura Social']
    },
    {
        id: 'victor',
        name: 'Victor',
        role: 'Programação e Relacionamentos',
        bio: 'Técnico em Desenvolvimento de Sistemas e programador back-end, com foco em C#, MySQL e SQL Server. No Mente Serena conduz também os módulos de relacionamentos e vínculos saudáveis.',
        avatarUrl: 'assets/images/victor.webp',
        avatarAlt: 'Retrato de Victor, instrutor de programação e relacionamentos do Mente Serena',
        specialties: [
            'Programação — C#, MySQL e SQL Server',
            'Módulos Bônus — Relacionamentos',
            'Back-end e Banco de Dados'
        ]
    }
]);

module.exports = { INSTRUCTORS };
