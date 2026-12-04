/**
 * Cronograma centralizado e tipado (via JSDoc + curriculum.d.ts) do curso Mente Serena.
 *
 * COMO EDITAR OU ADICIONAR MÓDULOS E AULAS:
 * 1. Edite apenas o array `CURRICULUM_MODULES` abaixo — tanto a página inicial (`index.html`)
 *    quanto a área do aluno (`aulas.html`) são atualizadas automaticamente a partir deste arquivo.
 * 2. Campos de cada módulo (`@type {CurriculumModule}`):
 *    - `id`: identificador único do módulo.
 *    - `order`: ordem numérica exibida (ex: "01", "02", "Bônus").
 *    - `title`: título completo do módulo.
 *    - `instructorId`: deve corresponder a um `id` válido em `instructors.js`.
 *    - `releaseStatus`: `'imediato'` ou `'agendado'`.
 *    - `releaseLabel`: rótulo amigável exibido nos badges (ex: "Liberação imediata", "Agendado — Brinde Plano Pro").
 *    - `isBonus`: `true` para módulos extras/brinde (ex: Plano Avançado/Pro).
 *    - `planRequirement`: plano mínimo ou destaque (ex: "Todos os planos" ou "Brinde Plano Avançado (Pro)").
 *    - `lessons`: lista de aulas (`id`, `title`, `duration`, `desc`, `releaseStatus`, `releaseLabel`).
 */

/**
 * @typedef {'imediato' | 'agendado'} ReleaseStatus
 */

/**
 * @typedef {Object} CurriculumLesson
 * @property {string} id - Identificador único da aula (ex: 'm1a1').
 * @property {string} title - Título da aula.
 * @property {string} duration - Duração estimada (ex: '15 min').
 * @property {string} desc - Resumo do conteúdo da aula.
 * @property {ReleaseStatus} releaseStatus - Status de liberação da aula.
 * @property {string} releaseLabel - Texto exibido no badge de liberação.
 */

/**
 * @typedef {Object} CurriculumModule
 * @property {number} id - ID numérico do módulo.
 * @property {string} order - Código de exibição do módulo ('01', '02', ..., 'Bônus').
 * @property {string} title - Título do módulo.
 * @property {string} instructorId - ID do instrutor responsável (em `instructors.js`).
 * @property {ReleaseStatus} releaseStatus - Status padrão de liberação do módulo.
 * @property {string} releaseLabel - Rótulo legível do status de liberação.
 * @property {boolean} isBonus - Indica se o módulo é um bônus especial.
 * @property {string} planRequirement - Indicação de disponibilidade nos planos.
 * @property {CurriculumLesson[]} lessons - Lista de aulas do módulo.
 */

(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.MenteSerenaCurriculum = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
    'use strict';

    /** @type {CurriculumModule[]} */
    const CURRICULUM_MODULES = [
        {
            id: 1,
            order: '01',
            title: 'Módulo 1 — Inteligência Emocional e Foco no Caos',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm1a1',
                    title: 'Mapeamento de gatilhos: o que drena sua energia',
                    duration: '12 min',
                    desc: 'Aprenda a mapear os estímulos que causam reações impulsivas e exercite o distanciamento da situação imediata.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm1a2',
                    title: 'A pausa consciente e a resposta intencional',
                    duration: '15 min',
                    desc: 'A diferença prática entre reação no piloto automático e tomada de decisão consciente sob pressão.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm1a3',
                    title: 'Foco afunilado: eliminando o excesso de ruído mental',
                    duration: '14 min',
                    desc: 'Estratégias práticas para filtrar a enxurrada de informações diárias e priorizar o essencial.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm1a4',
                    title: 'Roteiro prático de clareza mental para decisões difíceis',
                    duration: '16 min',
                    desc: 'Exercícios simples de discernimento cognitivo para momentos de dúvida e sobrecarga.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 2,
            order: '02',
            title: 'Módulo 2 — O Corpo em Harmonia e Fisiologia da Calma',
            instructorId: 'luan-castro',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm2a1',
                    title: 'A neurobiologia do estresse e da tranquilidade',
                    duration: '14 min',
                    desc: 'Compreendendo como o sistema nervoso responde aos estímulos diários e como acionar o freio biológico do estresse.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm2a2',
                    title: 'Protocolos de respiração para alívio imediato da ansiedade',
                    duration: '16 min',
                    desc: 'Técnicas de respiração guiada para baixar picos de ansiedade em qualquer lugar em menos de 3 minutos.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm2a3',
                    title: 'Higiene do sono e desconexão da mente noturna',
                    duration: '15 min',
                    desc: 'Como desarmar a hiperestimulação mental ao deitar para garantir um descanso reparador.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm2a4',
                    title: 'Micropausas de descompressão na rotina de trabalho',
                    duration: '12 min',
                    desc: 'Rituais de 3 minutos para restaurar a vitalidade e evitar o esgotamento no meio do dia.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 3,
            order: '03',
            title: 'Módulo 3 — Autoliderança, Limites e Relações Saudáveis',
            instructorId: 'nilton-lima-filho',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm3a1',
                    title: 'A arte de estabelecer limites saudáveis sem culpa',
                    duration: '15 min',
                    desc: 'Como dizer não com firmeza e elegância, mantendo o respeito a si e ao outro.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm3a2',
                    title: 'Comunicação assertiva e desarmando conflitos',
                    duration: '18 min',
                    desc: 'Como sustentar conversas difíceis sem agressividade e sem passividade paralisante.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm3a3',
                    title: 'Gestão da autoexigência e da cobrança interna',
                    duration: '14 min',
                    desc: 'Eliminando o perfeccionismo paralisante e cultivando a disciplina da consistência.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm3a4',
                    title: 'Plano individual de sustentabilidade emocional',
                    duration: '17 min',
                    desc: 'Construindo uma blindagem emocional duradoura para ambientes e relacionamentos desafiadores.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 4,
            order: '04',
            title: 'Módulo 4 — Filosofia, Consciência e Sociedade',
            instructorId: 'eliseu',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm4a1',
                    title: 'Propósito, pensamento crítico e autonomia interior',
                    duration: '18 min',
                    desc: 'Reflexões essenciais para resgatar sua autenticidade e autonomia em um mundo acelerado.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm4a2',
                    title: 'Mulheres, sociedade e a desconstrução de padrões',
                    duration: '20 min',
                    desc: 'Perspectivas históricas e práticas sobre autonomia feminina, relações conscientes e emancipação.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm4a3',
                    title: 'Sabedoria prática para o florescimento pessoal',
                    duration: '16 min',
                    desc: 'Integrando mente, corpo e propósito para uma vida serena e com significado.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 5,
            order: '05',
            title: 'Módulo 5 — Leitura Social, Aproximação Respeitosa e Conexão',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm5a1',
                    title: 'Leitura social e sinais de abertura antes de iniciar a conversa',
                    duration: '15 min',
                    desc: 'Como observar contexto, linguagem corporal e reciprocidade visual para se aproximar apenas quando há abertura real.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a2',
                    title: 'Aproximação natural e leve: o que dizer nos primeiros segundos',
                    duration: '14 min',
                    desc: 'Como iniciar um diálogo espontâneo baseado no ambiente e no respeito, sem roteiros artificiais ou pressão.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a3',
                    title: 'Escuta genuína, presença e segurança sem arrogância',
                    duration: '16 min',
                    desc: 'Construindo interesse mútuo por meio de perguntas abertas, calma emocional e atenção verdadeira.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a4',
                    title: 'Lidando com desinteresse e rejeição com maturidade emocional',
                    duration: '13 min',
                    desc: 'Como reconhecer um "não" ou falta de reciprocidade imediatamente, encerrar com elegância e preservar a própria serenidade.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a5',
                    title: 'Do primeiro contato ao convite respeitoso e transparente',
                    duration: '17 min',
                    desc: 'Como evoluir a conversa para um próximo encontro de forma clara, sem jogos emocionais e respeitando o ritmo da outra pessoa.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 6,
            order: 'Bônus 01',
            title: 'Módulo Bônus 1 — Acolhimento Emocional e Base Afetiva nos Relacionamentos',
            instructorId: 'marcia-mariz',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 7,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm6a1',
                    title: 'Acolhimento emocional: cultivando mansidão e paz interior',
                    duration: '14 min',
                    desc: 'Práticas de serenidade e cuidado afetivo para acalmar o coração antes de lidar com conversas e conflitos a dois.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm6a2',
                    title: 'Amor maduro, respeito e cuidado mútuo no cotidiano',
                    duration: '16 min',
                    desc: 'Como nutrir relações afetivas e familiares com ternura, paciência e presença genuína no dia a dia.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm6a3',
                    title: 'Autoestima relacional: o valor que você traz para o vínculo',
                    duration: '15 min',
                    desc: 'Como fortalecer o amor-próprio para se relacionar por escolha e afinidade, e não por carência emocional.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm6a4',
                    title: 'Ritual diário de gratidão e equilíbrio afetivo',
                    duration: '13 min',
                    desc: 'Hábitos práticos de acolhimento e presença para sustentar o bem-estar emocional do casal ao longo da semana.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 7,
            order: 'Bônus 02',
            title: 'Módulo Bônus 2 — Comunicação Afetiva, Diálogo Maduro e Escuta Empática',
            instructorId: 'marcia-mariz',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 14,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm7a1',
                    title: 'Linguagens do afeto: compreendendo como o outro se sente amado',
                    duration: '16 min',
                    desc: 'Identifique formas distintas de expressar carinho, atenção e reconhecimento para evitar ruídos desnecessários.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm7a2',
                    title: 'Conversas difíceis sem ataques, defensividade ou silêncios punitivos',
                    duration: '18 min',
                    desc: 'Roteiro acolhedor para expressar incômodos e necessidades afetivas com clareza e respeito mútuo.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm7a3',
                    title: 'Escuta empática ativa: ouvindo para compreender, não para vencer',
                    duration: '15 min',
                    desc: 'Técnicas de coaching relacional para validar sentimentos sem perder sua própria perspectiva.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm7a4',
                    title: 'Check-ins semanais do casal: alinhando expectativas com leveza',
                    duration: '14 min',
                    desc: 'Um guia simples de diálogo preventivo para manter transparência emocional antes que pequenos desgastes cresçam.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 8,
            order: 'Bônus 03',
            title: 'Módulo Bônus 3 — Gestão de Crises, Ciúmes e Reconstrução da Confiança',
            instructorId: 'marcia-mariz',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 21,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm8a1',
                    title: 'Compreendendo a raiz dos ciúmes e das inseguranças afetivas',
                    duration: '17 min',
                    desc: 'Como distinguir alertas reais de projeções do passado e lidar com gatilhos de insegurança com maturidade.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm8a2',
                    title: 'Desarmando escaladas emocionais no calor da discussão',
                    duration: '15 min',
                    desc: 'Protocolo prático de pausa relacional para interromper brigas repetitivas e retomar o diálogo respeitoso.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm8a3',
                    title: 'Perdão consciente e reparação de mágoas acumuladas',
                    duration: '16 min',
                    desc: 'Os passos concretos para reconhecer erros, pedir desculpas com responsabilidade e reconstruir a harmonia.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm8a4',
                    title: 'Pactos de transparência para restaurar a confiança mútua',
                    duration: '16 min',
                    desc: 'Como transformar crises em pontos de amadurecimento com coerência diária entre palavra e atitude.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 9,
            order: 'Bônus 04',
            title: 'Módulo Bônus 4 — Limites Saudáveis, Autonomia e Parceria Sem Dependência',
            instructorId: 'marcia-mariz',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 28,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm9a1',
                    title: 'Diferenciando cuidado genuíno de dependência emocional',
                    duration: '16 min',
                    desc: 'Reconheça padrões de apego ansioso ou controle disfarçado de cuidado para construir vínculos livres e seguros.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm9a2',
                    title: 'Preservando individualidade, amigos e projetos dentro da relação',
                    duration: '14 min',
                    desc: 'Por que o espaço pessoal fortalece o desejo, a admiração e o respeito dentro do relacionamento.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm9a3',
                    title: 'Limites amorosos com família extensa, rotina e redes sociais',
                    duration: '15 min',
                    desc: 'Como proteger a intimidade e os acordos do casal diante de interferências externas.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm9a4',
                    title: 'Reciprocidade prática: equilibrando entrega e recebimento',
                    duration: '15 min',
                    desc: 'Como identificar desequilíbrios silenciosos de esforço na relação e renegociar responsabilidades com carinho.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 10,
            order: 'Bônus 05',
            title: 'Módulo Bônus 5 — Propósito a Dois, Acordos Conscientes e Longevidade Afetiva',
            instructorId: 'marcia-mariz',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 35,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm10a1',
                    title: 'Alinhamento de valores, planos de vida e visão de futuro',
                    duration: '17 min',
                    desc: 'Exercícios guiados de coaching para alinhar objetivos financeiros, familiares e pessoais com transparência.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm10a2',
                    title: 'Acordos claros de convivência, respeito e parceria',
                    duration: '15 min',
                    desc: 'Como construir combinados realistas que dão segurança emocional aos dois lados da relação.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm10a3',
                    title: 'Renovando o encantamento, a admiração e a leveza na rotina',
                    duration: '14 min',
                    desc: 'Pequenos rituais intencionais para evitar o piloto automático e manter a conexão viva ao longo dos anos.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm10a4',
                    title: 'Plano pessoal de maturidade afetiva e próximos passos',
                    duration: '18 min',
                    desc: 'Síntese prática de toda a jornada com Márcia Mariz para aplicar no namoro, casamento ou novos vínculos.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        }
    ];

    const UPCOMING_COURSES = [
        {
            id: 'politica-e-feminismo',
            slug: 'politica-e-feminismo',
            title: 'Curso de Política e Feminismo',
            instructorId: 'eliseu',
            status: 'em_breve',
            statusLabel: 'Será ministrado em breve',
            planRequirement: 'Incluso no Plano Avançado (Pro)',
            desc: 'Análise histórica, filosofia social, autonomia feminina, políticas públicas e construção de diálogo crítico e respeitoso na sociedade contemporânea.'
        },
        {
            id: 'clube-leitura-filosofos',
            slug: 'clube-leitura-filosofos',
            title: 'Clube da Leitura de Filósofos',
            instructorId: 'eliseu',
            status: 'em_breve',
            statusLabel: 'Será ministrado em breve',
            planRequirement: 'Incluso no Plano Avançado (Pro)',
            desc: 'Encontros guiados para leitura comentada e debate de obras clássicas e contemporâneas sobre ética, serenidade e vida em sociedade.'
        },
        {
            id: 'manual-boas-praticas',
            slug: 'manual-boas-praticas',
            title: 'Manual de Boas Práticas',
            instructorId: 'joao-marcelo',
            status: 'em_breve',
            statusLabel: 'Será ministrado em breve',
            planRequirement: 'Incluso no Plano Avançado (Pro)',
            desc: 'Guia prático de convivência, comunicação respeitosa, etiqueta digital e sustentabilidade emocional para o cotidiano.'
        },
        {
            id: 'programacao-avancada',
            slug: 'programacao-avancada',
            title: 'Curso de Programação Avançada',
            instructorId: 'joao-marcelo',
            status: 'em_breve',
            statusLabel: 'Será ministrado em breve',
            planRequirement: 'Incluso no Plano Avançado (Pro)',
            desc: 'Arquitetura de software, APIs seguras, boas práticas de desenvolvimento e projetos práticos guiados.'
        }
    ];

    return {
        CURRICULUM_MODULES,
        UPCOMING_COURSES
    };
}));
