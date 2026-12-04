require('dotenv').config();
const pool = require('../src/config/database');
const { initializeCoursesDatabase } = require('../src/config/initialize-courses-database');
const { CURRICULUM_MODULES, UPCOMING_COURSES = [] } = require('../src/frontend/js/data/curriculum');
const PasswordHelper = require('../src/helpers/password.helper');
const CourseModel = require('../src/models/CourseModel');
const ModuleModel = require('../src/models/ModuleModel');
const LessonModel = require('../src/models/LessonModel');
const UserModel = require('../src/models/UserModel');
const AuditLogModel = require('../src/models/AuditLogModel');

async function seed() {
    console.log('🌱 [Seed] Inicializando tabelas do sistema de cursos...');
    await initializeCoursesDatabase(pool);
    console.log('✅ [Seed] Tabelas verificadas/criadas com sucesso.');

    let joao = await UserModel.findByEmail('joao.marcelo@menteserena.life', pool);
    if (!joao) {
        const hash = PasswordHelper.hashPassword('Admin@MenteSerena2026!');
        const joaoId = await UserModel.create({
            nome: 'João Marcelo',
            email: 'joao.marcelo@menteserena.life',
            senha_hash: hash,
            role: 'admin'
        }, pool);
        joao = await UserModel.findById(joaoId, pool);
        console.log(`✅ [Seed] Administrador João Marcelo cadastrado com ID: ${joaoId}`);
    }

    let luan = await UserModel.findByEmail('luan.castro@menteserena.life', pool);
    if (!luan) {
        const hash = PasswordHelper.hashPassword('Luan@Instrutor2026!');
        const luanId = await UserModel.create({
            nome: 'Luan Castro',
            email: 'luan.castro@menteserena.life',
            senha_hash: hash,
            role: 'instrutor'
        }, pool);
        luan = await UserModel.findById(luanId, pool);
        console.log(`✅ [Seed] Instrutor Luan Castro cadastrado com ID: ${luanId}`);
    }

    let nilton = await UserModel.findByEmail('nilton.lima@menteserena.life', pool);
    if (!nilton) {
        const hash = PasswordHelper.hashPassword('Nilton@Instrutor2026!');
        const niltonId = await UserModel.create({
            nome: 'Nilton Lima Filho',
            email: 'nilton.lima@menteserena.life',
            senha_hash: hash,
            role: 'instrutor'
        }, pool);
        nilton = await UserModel.findById(niltonId, pool);
        console.log(`✅ [Seed] Instrutor Nilton Lima Filho cadastrado com ID: ${niltonId}`);
    }

    let eliseu = await UserModel.findByEmail('eliseu@menteserena.life', pool);
    if (!eliseu) {
        const hash = PasswordHelper.hashPassword('Eliseu@Instrutor2026!');
        const eliseuId = await UserModel.create({
            nome: 'Eliseu',
            email: 'eliseu@menteserena.life',
            senha_hash: hash,
            role: 'instrutor'
        }, pool);
        eliseu = await UserModel.findById(eliseuId, pool);
        console.log(`✅ [Seed] Instrutor Eliseu cadastrado com ID: ${eliseuId}`);
    }

    let marcia = await UserModel.findByEmail('marcia.mariz@menteserena.life', pool);
    if (!marcia) {
        const hash = PasswordHelper.hashPassword('Marcia@Coach2026!');
        const marciaId = await UserModel.create({
            nome: 'Márcia Mariz',
            email: 'marcia.mariz@menteserena.life',
            senha_hash: hash,
            role: 'instrutor'
        }, pool);
        marcia = await UserModel.findById(marciaId, pool);
        console.log(`✅ [Seed] Instrutora Márcia Mariz cadastrada com ID: ${marciaId}`);
    }

    const courseSlug = 'mente-serena-formacao-completa';
    let curso = await CourseModel.findBySlug(courseSlug, pool);
    if (!curso) {
        const cursoId = await CourseModel.create({
            slug: courseSlug,
            titulo: 'Mente Serena: Formação Completa em Inteligência Emocional e Bem-Estar',
            descricao: 'Formação completa integrando inteligência emocional, regulação somática, comunicação assertiva e filosofia social.',
            categoria: 'Desenvolvimento Humano & Bem-Estar',
            admin_id: joao.id,
            status: 'publicado'
        }, pool);
        curso = await CourseModel.findById(cursoId, pool);
        console.log(`✅ [Seed] Curso cadastrado (ID: ${cursoId}, Administrador Geral: João Marcelo)`);
    }

    await CourseModel.assignInstructor({
        curso_id: curso.id,
        instrutor_id: joao.id,
        tipo_docente: 'titular',
        bio_especifica: 'Fundador e coordenador. Módulo 1: Inteligência Emocional, Pausa Consciente e Foco.'
    }, pool);

    await CourseModel.assignInstructor({
        curso_id: curso.id,
        instrutor_id: luan.id,
        tipo_docente: 'titular',
        bio_especifica: 'Facilitador em saúde integrativa. Módulo 2: O Corpo em Harmonia e Fisiologia da Calma.'
    }, pool);

    await CourseModel.assignInstructor({
        curso_id: curso.id,
        instrutor_id: nilton.id,
        tipo_docente: 'titular',
        bio_especifica: 'Mentor comportamental. Módulo 3: Autoliderança, Limites e Relações Saudáveis.'
    }, pool);

    await CourseModel.assignInstructor({
        curso_id: curso.id,
        instrutor_id: eliseu.id,
        tipo_docente: 'titular',
        bio_especifica: 'Módulo 4: Filosofia Social, Consciência e Sociedade.'
    }, pool);

    await CourseModel.assignInstructor({
        curso_id: curso.id,
        instrutor_id: marcia.id,
        tipo_docente: 'convidado',
        bio_especifica: 'Coach especializada em relacionamentos. Ministra os 5 últimos módulos bônus do Mente Serena.'
    }, pool);
    console.log('✅ [Seed] Todos os 5 instrutores vinculados com suas especialidades.');

    const instructorUsers = {
        'joao-marcelo': joao,
        'luan-castro': luan,
        'nilton-lima-filho': nilton,
        'eliseu': eliseu,
        'marcia-mariz': marcia
    };

    const modulosExistentes = await ModuleModel.findByCourse(curso.id, pool);
    for (let idx = 0; idx < CURRICULUM_MODULES.length; idx++) {
        const modSpec = CURRICULUM_MODULES[idx];
        const ordem = idx + 1;
        const alreadyExists = modulosExistentes.find(m => Number(m.ordem) === ordem || m.titulo === modSpec.title);
        if (alreadyExists) continue;

        const owner = instructorUsers[modSpec.instructorId] || joao;
        const modId = await ModuleModel.create({
            curso_id: curso.id,
            instrutor_responsavel_id: owner.id,
            titulo: modSpec.title,
            ordem
        }, pool);

        for (let lessonIdx = 0; lessonIdx < modSpec.lessons.length; lessonIdx++) {
            const lesson = modSpec.lessons[lessonIdx];
            const minutes = Number.parseInt(lesson.duration, 10) || 15;
            await LessonModel.create({
                modulo_id: modId,
                titulo: lesson.title,
                duracao_segundos: minutes * 60,
                status: 'publicada',
                ordem: lessonIdx + 1
            }, pool);
        }
        console.log(`✅ [Seed] ${modSpec.title} (${owner.nome}) e ${modSpec.lessons.length} aulas criadas.`);
    }

    for (const upcoming of UPCOMING_COURSES) {
        let upcomingCourse = await CourseModel.findBySlug(upcoming.slug, pool);
        if (!upcomingCourse) {
            const upcomingId = await CourseModel.create({
                slug: upcoming.slug,
                titulo: upcoming.title,
                descricao: `${upcoming.desc} (${upcoming.statusLabel})`,
                categoria: upcoming.planRequirement,
                admin_id: joao.id,
                status: 'rascunho'
            }, pool);
            upcomingCourse = await CourseModel.findById(upcomingId, pool);
            console.log(`✅ [Seed] Curso em breve cadastrado: ${upcoming.title} (${upcoming.statusLabel})`);
        }
        const upcomingInstructor = instructorUsers[upcoming.instructorId] || joao;
        await CourseModel.assignInstructor({
            curso_id: upcomingCourse.id,
            instrutor_id: upcomingInstructor.id,
            tipo_docente: upcomingInstructor.id === joao.id ? 'titular' : 'co_instrutor',
            bio_especifica: `${upcoming.statusLabel} — ${upcoming.planRequirement}`
        }, pool);
    }

    await AuditLogModel.log({
        usuario_id: joao.id,
        acao: 'SEED_SISTEMA_INSTRUTORES_COMPLETO',
        detalhes: {
            courseSlug,
            adminId: joao.id,
            totalInstrutores: 5,
            totalModulos: CURRICULUM_MODULES.length,
            upcomingCourses: UPCOMING_COURSES.map(c => c.slug)
        }
    }, pool);

    console.log('🎉 [Seed] Todos os 5 módulos iniciais (20 aulas) + 5 módulos bônus (Márcia Mariz) + cursos em breve (Política e Feminismo e demais) configurados com sucesso!');
}

if (require.main === module) {
    seed().then(async () => {
        await pool.end();
        process.exit(0);
    }).catch(async (err) => {
        console.error('❌ [Seed] Erro:', err);
        await pool.end();
        process.exit(1);
    });
}

module.exports = { seed };
