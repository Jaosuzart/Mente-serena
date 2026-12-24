/**
 * Cronograma centralizado e tipado (via JSDoc + curriculum.d.ts) do curso Presença Magnética.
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
            title: 'Módulo 1 — Fundamentos: Presença, Postura e Autoconfiança',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm1a1',
                    title: 'Presença: o que faz alguém querer ficar perto de você',
                    duration: '12 min',
                    desc: 'A base de toda sedução: ocupar o espaço com calma, olhar e voz. O que a maioria tenta compensar com frase pronta, você resolve com postura.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm1a2',
                    title: 'Postura e linguagem corporal: o que seu corpo diz antes de você falar',
                    duration: '15 min',
                    desc: 'Ombro, mãos, velocidade do passo e direção do olhar. Como o corpo sinaliza segurança ou ansiedade antes de qualquer palavra.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm1a3',
                    title: 'Autoconfiança real: construir valor em vez de fingir valor',
                    duration: '14 min',
                    desc: 'Por que técnica sem autoestima colapsa no primeiro silêncio. O caminho prático para construir um valor que não depende de aprovação.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm1a4',
                    title: 'O básico do flerte: contato visual, ritmo e o poder da pausa',
                    duration: '16 min',
                    desc: 'Ritmo da conversa, contato visual em três tempos e o poder de deixar a pausa acontecer. O flerte começa no que você não diz.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 2,
            order: '02',
            title: 'Módulo 2 — Aproximação: Como Chegar Sem Parecer Desesperado',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm2a1',
                    title: 'Leitura de ambiente: onde, quando e com quem se aproximar',
                    duration: '14 min',
                    desc: 'Sinais de abertura em qualquer contexto: grupo, mesa, fila, festa. Como perceber o momento certo antes de abrir a boca.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm2a2',
                    title: 'Os primeiros 30 segundos: abrir conversa sem clichê',
                    duration: '16 min',
                    desc: 'O modelo de abertura natural: observação, contexto e pergunta leve. Por que "de onde você é?" derruba o interesse em 5 segundos.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm2a3',
                    title: 'Contato visual e presença física: a chegada que não invade',
                    duration: '15 min',
                    desc: 'Como se aproximar sem invadir o espaço do outro. Distância, ângulo e a calma de quem não está pedindo permissão.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm2a4',
                    title: 'Como lidar com o "não": rejeição sem drama e sem insistência',
                    duration: '12 min',
                    desc: 'O "não" é informação, não sentença. Como sair bem de uma abordagem sem aceitação e por que isso preserva sua reputação.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 3,
            order: '03',
            title: 'Módulo 3 — Conversa: Tesão se Constrói no Diálogo',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm3a1',
                    title: 'Escuta ativa e reciprocidade: fazer o outro querer continuar falando',
                    duration: '15 min',
                    desc: 'A conversa que ninguém quer encerrar: perguntas que abrem, respostas que devolvem e o equilíbrio entre falar e ouvir.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm3a2',
                    title: 'Humor e provocação leve: criar tensão sem ofender',
                    duration: '18 min',
                    desc: 'O humor como ferramenta de atração: exagero leve, ironia afetuosa e o limite exato entre provocar e desrespeitar.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm3a3',
                    title: 'Assuntos que geram conexão: curiosidade, histórias e vulnerabilidade',
                    duration: '14 min',
                    desc: 'Como contar histórias curtas que prendem atenção. O que compartilhar, o que guardar e quando abrir algo pessoal.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm3a4',
                    title: 'Ritmo e antecipação: não responder demais, não responder de menos',
                    duration: '17 min',
                    desc: 'O compasso da conversa por mensagem: tempo de resposta, quem sustenta o assunto e como não virar refém do celular.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 4,
            order: '04',
            title: 'Módulo 4 — Avançado: Tensão, Desejo e o Convite',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm4a1',
                    title: 'Escalada de tensão: do papo ao toque, com consentimento',
                    duration: '18 min',
                    desc: 'Como o interesse cresce por etapas: reciprocidade, proximidade e o toque respeitoso que confirma o avanço.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm4a2',
                    title: 'Ler sinais de interesse: quando avançar e quando recuar',
                    duration: '20 min',
                    desc: 'Olhar, orientação do corpo, tempo de conversa e disposição para estar perto. Sinais que dizem sim — e os que dizem pare.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm4a3',
                    title: 'O convite: como marcar o encontro de forma direta e leve',
                    duration: '16 min',
                    desc: 'A estrutura do convite claro: lugar, horário e intenções. Por que vago é pior que recusado.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm4a4',
                    title: 'Discordar sem perder a conexão: opinião, respeito e magnetismo',
                    duration: '17 min',
                    desc: 'Ter opinião própria aumenta atração. Como discordar sem atacar, e como repensar posições em público.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 5,
            order: '05',
            title: 'Módulo 5 — Encontros: Da Primeira Saída à Conexão Real',
            instructorId: 'joao-marcelo',
            releaseStatus: 'imediato',
            releaseLabel: 'Liberação imediata',
            isBonus: false,
            planRequirement: 'Todos os planos · Mescla de instrutores',
            lessons: [
                {
                    id: 'm5a1',
                    title: 'O primeiro encontro: escolha do lugar e condução da conversa',
                    duration: '15 min',
                    desc: 'Onde ir, quanto tempo ficar e como conduzir a conversa em vez de entrevistar. Roteiro aberto, não script.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a2',
                    title: 'A arte da escuta: fazer a outra pessoa se sentir ouvida de verdade',
                    duration: '14 min',
                    desc: 'O elogio que funciona: detalhe, concreto e verdadeiro. Como elogiar presença e inteireza, não corpo e aparência.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a3',
                    title: 'Presença física no encontro: distância, toque e segurança',
                    duration: '16 min',
                    desc: 'Comandar o espaço do encontro com calma: lugares, deslocamento, proximidade e a segurança que se percebe sem falar.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a4',
                    title: 'Quando não houve química: sair com elegância e manter a porta aberta',
                    duration: '13 min',
                    desc: 'Encerrar bem: agradecer, ser direto e não alimentar expectativa. Como o desfecho decide a imagem que fica.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                },
                {
                    id: 'm5a5',
                    title: 'Do segundo encontro ao beijo: criar o momento sem forçar',
                    duration: '17 min',
                    desc: 'O beijo é consequência, não meta: proximidade, pausa e leitura. Como o clima se constrói antes de qualquer iniciativa.',
                    releaseStatus: 'imediato',
                    releaseLabel: 'Imediato'
                }
            ]
        },
        {
            id: 6,
            order: 'Bônus 01',
            title: 'Módulo Bônus 1 — Conexão Emocional: Do Interesse ao Vínculo',
            instructorId: 'joao-marcelo',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 7,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm6a1',
                    title: 'Vulnerabilidade calculada: abrir-se sem parecer frágil',
                    duration: '14 min',
                    desc: 'Falar do que importa sem virar confissão. O equilíbrio entre mostrar humanidade e manter sua força.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm6a2',
                    title: 'Memória afetiva: pequenos gestos que fazem lembrar de você',
                    duration: '16 min',
                    desc: 'Por que gesto pequeno e concreto ganha de presente caro. Como criar lembrança afetiva sem virar rotina.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm6a3',
                    title: 'Independência atraente: ter vida própria é o maior dos charmes',
                    duration: '15 min',
                    desc: 'Sua vida é sua maior credencial. Como ser presente sem abandonar projetos, amigos e propósito.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm6a4',
                    title: 'Rotina de aproximação: como manter o interesse depois do primeiro sim',
                    duration: '13 min',
                    desc: 'Depois do sim: como continuar conquistando sem virar segurança de si mesmo. Conquista não é fase, é jeito.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 7,
            order: 'Bônus 02',
            title: 'Módulo Bônus 2 — Comunicação que Seduz: Mensagem, Áudio e Presença',
            instructorId: 'joao-marcelo',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 14,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm7a1',
                    title: 'Mensagens que criam expectativa: o que enviar e quando',
                    duration: '16 min',
                    desc: 'A mensagem de continuidade da conversa: leve, curta, com gancho. Por que "oi, tudo bem?" não abre nada.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm7a2',
                    title: 'Áudios e ligações: tom de voz, pausa e intenção',
                    duration: '18 min',
                    desc: 'O que o áudio revela em dois segundos: pressa, ansiedade ou confiança. Como usar a voz para gerar tranquilidade.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm7a3',
                    title: 'Conversa picante: flertar com maturidade e sem vulgaridade',
                    duration: '15 min',
                    desc: 'Insunuação, duplo sentido e timing. Como criar tensão sexual com classe — e onde a conversa passa do ponto.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm7a4',
                    title: 'Saber recuar: o desejo cresce no espaço que você dá',
                    duration: '14 min',
                    desc: 'A não-resposta como parte da conversa. Por que diminuir o ritmo depois do interesse criado eleva o valor percebido.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 8,
            order: 'Bônus 03',
            title: 'Módulo Bônus 3 — Segurança e Caráter: o Que Separa Sedução de Manipulação',
            instructorId: 'joao-marcelo',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 21,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm8a1',
                    title: 'Consentimento e leitura de limites: o que é charme e o que é assédio',
                    duration: '17 min',
                    desc: 'Como checar sem interrogar: perguntas leves e leitura de resposta. Consentimento pode ser natural — e é regra.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm8a2',
                    title: 'Quando a pessoa recua: como agir sem pressão nem joguinhos',
                    duration: '15 min',
                    desc: 'A pausa da outra pessoa não é convite para insistir. O que fazer com o silêncio e com o recuo sem perder a compostura.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm8a3',
                    title: 'Rejeição e autoimagem: não transformar um "não" em ferida',
                    duration: '16 min',
                    desc: 'Separe recusa de desrespeito. Como receber um "não" e manter o valor próprio intacto.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm8a4',
                    title: 'Caráter acima de técnica: por que manipulador perde sempre no longo prazo',
                    duration: '16 min',
                    desc: 'Por que técnicas de manipulação funcionam uma vez e cobram caro depois. Sedução baseada em respeito é mais dura.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 9,
            order: 'Bônus 04',
            title: 'Módulo Bônus 4 — Avançado: Relação, Desejo e Longevidade',
            instructorId: 'joao-marcelo',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 28,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm9a1',
                    title: 'Manter o desejo vivo: novidade, surpresa e admiração',
                    duration: '16 min',
                    desc: 'O desejo não morre por falta de amor, morre de rotina. Como renovar novidade e admiração com intenção.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm9a2',
                    title: 'Construir atração contínua em vez de conquistar e relaxar',
                    duration: '14 min',
                    desc: 'Conquista não é ponto de chegada. Como continuar sendo alguém que a outra pessoa escolhe todos os dias.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm9a3',
                    title: 'Ciúme e confiança: conduzir a relação sem controlar',
                    duration: '15 min',
                    desc: 'Ciúme é informação sobre insegurança, não veredito. Como conversar sobre limites sem vigiar.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm9a4',
                    title: 'Conflito como ferramenta de intimidade: brigar e voltar mais perto',
                    duration: '15 min',
                    desc: 'Por que conflito bem conduzido aproxima. O modelo de reparação em três frases.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 10,
            order: 'Bônus 05',
            title: 'Módulo Bônus 5 — O Homem Magnético: Caráter, Propósito e Legado',
            instructorId: 'joao-marcelo',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Agendado (ou Adiantamento)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 35,
            advancePrice: 10,
            lessons: [
                {
                    id: 'm10a1',
                    title: 'Propósito e direção: o que faz alguém ser interessante de verdade',
                    duration: '17 min',
                    desc: 'Direção é mais atraente que beleza. Como ter clareza do que quer e deixar isso aparecer sem discurso.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm10a2',
                    title: 'Disciplina e autocuidado: corpo, mente e rotina a seu favor',
                    duration: '15 min',
                    desc: 'Sono, treino, alimentação e foco. O autocuidado como sinal de autorrespeito que o outro percebe.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm10a3',
                    title: 'Rejeitar com classe, aceitar com classe: reputação afetiva',
                    duration: '14 min',
                    desc: 'Como recusar alguém sem ferir e como ser recusado sem se ferir. Sua reputação afetiva fala antes de você.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm10a4',
                    title: 'Seu plano de 90 dias: da primeira abordagem ao vínculo real',
                    duration: '18 min',
                    desc: 'O plano prático: meta semanal de aproximação, uma saída real e um vínculo construído com intenção.',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        },
        {
            id: 11,
            order: 'Bônus 06',
            title: 'Módulo Bônus 6 — Chegar em Homens: Abordagem, Leitura e Convite',
            instructorId: 'joao-marcelo',
            releaseStatus: 'agendado',
            releaseLabel: 'Bônus · Em produção (aulas em breve)',
            isBonus: true,
            planRequirement: 'Liberado no cronograma, Plano Avançado (Pro) ou Adiantamento',
            scheduledDay: 42,
            advancePrice: 10,
            emProducao: true,
            lessons: [
                {
                    id: 'm11a1',
                    title: 'Como homens demonstram interesse: os sinais que quase ninguém lê',
                    duration: '15 min',
                    desc: 'Olhar que volta, corpo que se orienta para você, tempo de conversa e disposição para estar perto. Sinais de abertura — e os de recuo. (Aula em produção.)',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm11a2',
                    title: 'Abrir conversa por interesse real, não por aparência',
                    duration: '14 min',
                    desc: 'Perguntar sobre algo que ele faz funciona melhor do que elogiar o corpo. Curiosidade é a abertura mais difícil de recusar. (Aula em produção.)',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm11a3',
                    title: 'Elogio concreto, provocação leve e o ritmo da conversa',
                    duration: '16 min',
                    desc: 'Elogio específico vale mais que generalidade. Humor sem alvo, provocação afetuosa e o limite exato entre seduzir e constranger. (Aula em produção.)',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                },
                {
                    id: 'm11a4',
                    title: 'O convite indireto e o recuo elegante',
                    duration: '15 min',
                    desc: 'Como convidar sem pressão ("vou à feira X, você iria?") e como sair bem quando não há química. Rejeição com classe sustenta reputação. (Aula em produção.)',
                    releaseStatus: 'agendado',
                    releaseLabel: 'Bônus (Agendado / Adiantamento)'
                }
            ]
        }
    ];

    const UPCOMING_COURSES = [
        {
            id: 'clube-leitura-filosofos',
            slug: 'clube-leitura-filosofos',
            title: 'Clube da Leitura de Filósofos',
            instructorId: 'joao-marcelo',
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
            id: 'encontros-comunicacao',
            slug: 'encontros-comunicacao',
            title: 'Encontros Temáticos de Comunicação e Relacionamento',
            instructorId: 'joao-marcelo',
            status: 'em_breve',
            statusLabel: 'Será ministrado em breve',
            planRequirement: 'Incluso no Plano Avançado (Pro)',
            desc: 'Sessões práticas sobre conversas difíceis, reparação de conflitos, escuta ativa e acordos saudáveis em relações pessoais e profissionais.'
        }
    ];

    return {
        CURRICULUM_MODULES,
        UPCOMING_COURSES
    };
}));
