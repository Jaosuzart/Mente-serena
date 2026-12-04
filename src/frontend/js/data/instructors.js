/**
 * Fonte centralizada e tipada (via JSDoc + instructors.d.ts) dos instrutores do Mente Serena.
 *
 * COMO ADICIONAR OU EDITAR INSTRUTORES:
 * 1. Edite apenas o array `INSTRUCTORS` abaixo — nenhum componente HTML ou JS visual precisa ser alterado.
 * 2. Cada instrutor deve seguir a estrutura `@type {Instructor}`:
 *    - `id`: identificador único em kebab-case (usado como referência nos módulos de aulas.js).
 *    - `name`: nome completo exibido nos cards e nas aulas.
 *    - `role`: cargo ou função principal no curso.
 *    - `bio`: breve biografia/descrição exibida no card da página inicial.
 *    - `avatarUrl`: caminho relativo da foto (a partir de `src/frontend/`). Se a imagem falhar ou for omitida,
 *                   a interface exibirá automaticamente um fallback acessível com as iniciais do nome.
 *    - `avatarAlt`: descrição alternativa acessível da foto (WCAG AA).
 *    - `specialties`: lista de especialidades/módulos conduzidos pelo instrutor.
 *
 * EXEMPLO DE NOVO INSTRUTOR (copie, descomente e preencha dentro de `INSTRUCTORS`):
 * {
 *     id: 'maria-silva',
 *     name: 'Maria Silva',
 *     role: 'Instrutora Convidada — Práticas de Atenção Plena',
 *     bio: 'Educadora dedicada a técnicas práticas de respiração e presença no cotidiano.',
 *     avatarUrl: 'assets/images/maria-silva.webp',
 *     avatarAlt: 'Retrato de Maria Silva, instrutora convidada de atenção plena',
 *     specialties: ['Atenção Plena', 'Gestão do Tempo']
 * },
 */

/**
 * @typedef {Object} Instructor
 * @property {string} id - Identificador único do instrutor.
 * @property {string} name - Nome de exibição do instrutor.
 * @property {string} role - Função ou título de atuação no curso.
 * @property {string} bio - Biografia resumida apresentada ao público.
 * @property {string} avatarUrl - Caminho ou URL da foto do instrutor.
 * @property {string} avatarAlt - Texto alternativo descritivo da imagem para leitores de tela.
 * @property {string[]} specialties - Lista de áreas de atuação ou módulos ministrados.
 */

(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.MenteSerenaInstructors = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
    'use strict';

    /** @type {Instructor[]} */
    const INSTRUCTORS = [
        {
            id: 'joao-marcelo',
            name: 'João Marcelo',
            role: 'Coordenação e Inteligência Emocional',
            bio: 'Estudante de Desenvolvimento de Sistemas e organizador do Mente Serena. Conduz os conteúdos sobre autoconhecimento, leitura social, pausa consciente, ciências humanas e tecnologia.',
            avatarUrl: 'assets/images/foto_de_joao.webp',
            avatarAlt: 'Retrato de João Marcelo, coordenador e instrutor do Mente Serena',
            specialties: [
                'Módulo 01 — Inteligência Emocional',
                'Autoconhecimento',
                'Leitura Social'
            ]
        },
        {
            id: 'luan-castro',
            name: 'Luan Castro',
            role: 'Regulação Somática e Bem-Estar',
            bio: 'Facilitador em saúde integrativa. Conduz práticas sobre neurobiologia do estresse, protocolos respiratórios, higiene do sono e micropausas de descompressão.',
            avatarUrl: 'assets/images/luan-castro.webp',
            avatarAlt: 'Retrato de Luan Castro, instrutor de regulação somática e bem-estar',
            specialties: [
                'Módulo 02 — Fisiologia da Calma',
                'Respiração Guiada',
                'Higiene do Sono'
            ]
        },
        {
            id: 'nilton-lima-filho',
            name: 'Nilton Lima Filho',
            role: 'Autoliderança e Comunicação Assertiva',
            bio: 'Mentor comportamental. Orienta o desenvolvimento de limites saudáveis, comunicação assertiva, gestão da autoexigência e sustentabilidade emocional.',
            avatarUrl: 'assets/images/nilton-lima-filho.webp',
            avatarAlt: 'Retrato de Nilton Lima Filho, instrutor de autoliderança e comunicação assertiva',
            specialties: [
                'Módulo 03 — Relações Saudáveis',
                'Limites Saudáveis',
                'Comunicação Assertiva'
            ]
        },
        {
            id: 'eliseu',
            name: 'Eliseu',
            role: 'Instrutor Convidado — Filosofia Social e Consciência',
            bio: 'Instrutor convidado do módulo bônus. Explora propósito, pensamento crítico, autonomia interior e perspectivas sociais para o florescimento pessoal.',
            avatarUrl: 'assets/images/eliseu.webp',
            avatarAlt: 'Retrato de Eliseu, instrutor convidado de filosofia social e consciência',
            specialties: [
                'Módulo Bônus — Filosofia Social',
                'Pensamento Crítico',
                'Autonomia Interior'
            ]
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
    ];

    /**
     * Gera iniciais legíveis (até 2 caracteres) para fallback quando a foto não carrega.
     * @param {string} name
     * @returns {string}
     */
    function getInstructorInitials(name) {
        if (typeof name !== 'string' || !name.trim()) return 'MS';
        const parts = name.trim().split(/\s+/);
        if (parts.length === 1) {
            return parts[0].slice(0, 2).toUpperCase();
        }
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    /**
     * Busca um instrutor pelo ID cadastrado em `INSTRUCTORS`.
     * @param {string} id
     * @returns {Instructor | undefined}
     */
    function getInstructorById(id) {
        const normalizedId = id === 'tia-marcia' ? 'marcia-mariz' : id;
        return INSTRUCTORS.find(instructor => instructor.id === normalizedId);
    }

    return {
        INSTRUCTORS,
        getInstructorInitials,
        getInstructorById
    };
}));
