/**
 * Instrutores do Mente Serena — fonte única de verdade do BACKEND.
 * O frontend recebe estes dados por GET /api/v1/courses/instructors.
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
        id: 'luan-castro',
        name: 'Luan Castro',
        role: 'Regulação Somática e Bem-Estar',
        bio: 'Facilitador em saúde integrativa. Conduz práticas sobre neurobiologia do estresse, protocolos respiratórios, higiene do sono e micropausas de descompressão.',
        avatarUrl: 'assets/images/luan-castro.webp',
        avatarAlt: 'Retrato de Luan Castro, instrutor de regulação somática e bem-estar',
        specialties: ['Módulo 02 — Fisiologia da Calma', 'Respiração Guiada', 'Higiene do Sono']
    },
    {
        id: 'nilton-lima-filho',
        name: 'Nilton Lima Filho',
        role: 'Autoliderança e Comunicação Assertiva',
        bio: 'Mentor comportamental. Orienta o desenvolvimento de limites saudáveis, comunicação assertiva, gestão da autoexigência e sustentabilidade emocional.',
        avatarUrl: 'assets/images/nilton-lima-filho.webp',
        avatarAlt: 'Retrato de Nilton Lima Filho, instrutor de autoliderança e comunicação assertiva',
        specialties: ['Módulo 03 — Relações Saudáveis', 'Limites Saudáveis', 'Comunicação Assertiva']
    },
    {
        id: 'eliseu',
        name: 'Eliseu',
        role: 'Instrutor Convidado — Filosofia Social e Consciência',
        bio: 'Instrutor convidado do módulo bônus. Explora propósito, pensamento crítico, autonomia interior e perspectivas sociais para o florescimento pessoal.',
        avatarUrl: 'assets/images/eliseu.webp',
        avatarAlt: 'Retrato de Eliseu, instrutor convidado de filosofia social e consciência',
        specialties: ['Módulo Bônus — Filosofia Social', 'Pensamento Crítico', 'Autonomia Interior']
    },
    {
        id: 'marcia-mariz',
        name: 'Márcia Mariz',
        role: 'Coach Especializada em Relacionamentos',
        bio: 'Márcia Mariz — coach especializada em relacionamentos, acolhimento emocional e inteligência afetiva. Ministra os 5 últimos módulos bônus do Mente Serena focados em diálogo maduro, confiança e vínculos saudáveis.',
        avatarUrl: 'assets/images/Marcia-mariz.webp',
        avatarAlt: 'Foto de perfil da instrutora Márcia Mariz, coach especializada em relacionamentos',
        specialties: [
            '5 Módulos Bônus — Relacionamentos',
            'Comunicação Afetiva e Confiança',
            'Parceria Madura e Vínculos Saudáveis'
        ]
    }
]);

module.exports = { INSTRUCTORS };
