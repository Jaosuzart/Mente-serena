const ModuleModel = require('../../models/ModuleModel');
const LessonModel = require('../../models/LessonModel');
const AuditLogModel = require('../../models/AuditLogModel');
const CourseModel = require('../../models/CourseModel');
const { AppError } = require('../../errors/AppError');
const { sanitizeText, sanitizeMultiline } = require('../../helpers/sanitize.helper');
const { getModuleById, getInstructorById } = require('../../domain/curriculum');

const LESSON_STATUSES = ['em_revisao', 'aprovada', 'publicada'];

function isValidUrl(value) {
    if (!value) return true;
    try {
        const url = new URL(String(value));
        return ['http:', 'https:'].includes(url.protocol);
    } catch {
        return false;
    }
}

/**
 * Serviço do instrutor: gestão dos próprios módulos e aulas.
 * Regra de negócio: aulas criadas por instrutor entram SEMPRE como 'em_revisao';
 * apenas o administrador publica.
 */
class InstructorService {
    /**
     * Converte o registro de banco em um objeto de módulo usável pelo painel.
     */
    static shapeModule(row) {
        return {
            id: row.id,
            cursoId: row.curso_id,
            cursoTitulo: row.curso_titulo || null,
            cursoSlug: row.curso_slug || null,
            titulo: row.titulo,
            ordem: row.ordem,
            instrutorId: row.instrutor_responsavel_id,
            instrutorNome: row.instrutor_nome || null,
            createdAt: row.created_at
        };
    }

    static shapeLesson(row) {
        return {
            id: row.id,
            moduloId: row.modulo_id,
            titulo: row.titulo,
            videoUrl: row.video_url || '',
            duracaoSegundos: Number(row.duracao_segundos || 0),
            materialApoioUrl: row.material_apoio_url || '',
            status: row.status,
            ordem: row.ordem,
            createdAt: row.created_at
        };
    }

    static async listMyModules(instructorUser, db) {
        let modules;
        if (instructorUser.role === 'admin') {
            const [rows] = await db.query(
                `SELECT m.*, c.titulo AS curso_titulo, c.slug AS curso_slug, u.nome AS instrutor_nome
                 FROM modulos m
                 INNER JOIN cursos c ON c.id = m.curso_id
                 INNER JOIN usuarios u ON u.id = m.instrutor_responsavel_id
                 ORDER BY c.titulo ASC, m.ordem ASC`
            );
            modules = rows;
        } else {
            modules = await ModuleModel.findByInstructor(instructorUser.id, db);
        }

        // Estatísticas por módulo (aulas por status)
        const shaped = await Promise.all(modules.map(async (module) => {
            const lessons = await LessonModel.findByModule(module.id, true, db);
            return {
                ...this.shapeModule(module),
                totalAulas: lessons.length,
                aulasPublicadas: lessons.filter(l => l.status === 'publicada').length,
                aulasEmRevisao: lessons.filter(l => l.status === 'em_revisao').length,
                aulasAprovadas: lessons.filter(l => l.status === 'aprovada').length
            };
        }));

        return shaped;
    }

    /**
     * Resumo do painel: números do instrutor.
     */
    static async getDashboard(instructorUser, db) {
        const modules = await this.listMyModules(instructorUser, db);
        const totals = modules.reduce((acc, module) => ({
            modulos: acc.modulos + 1,
            aulas: acc.aulas + module.totalAulas,
            publicadas: acc.publicadas + module.aulasPublicadas,
            emRevisao: acc.emRevisao + module.aulasEmRevisao,
            aprovadas: acc.aprovadas + module.aulasAprovadas
        }), { modulos: 0, aulas: 0, publicadas: 0, emRevisao: 0, aprovadas: 0 });

        return {
            ...totals,
            instrutor: {
                id: instructorUser.id,
                nome: instructorUser.nome,
                email: instructorUser.email,
                role: instructorUser.role
            },
            modulos: modules
        };
    }

    static async assertModuleAccess(moduloId, instructorUser, db) {
        const modulo = await ModuleModel.findById(moduloId, db);
        if (!modulo) {
            throw AppError.notFound('Módulo não encontrado.', { code: 'MODULE_NOT_FOUND' });
        }
        if (instructorUser.role !== 'admin' && Number(modulo.instrutor_responsavel_id) !== Number(instructorUser.id)) {
            throw AppError.forbidden(
                'Você só pode gerenciar aulas dos módulos sob sua responsabilidade.',
                { code: 'MODULE_FORBIDDEN' }
            );
        }
        return modulo;
    }

    static async submitLessonDraft(payload, instructorUser, db) {
        const moduloId = Number(payload?.moduloId);
        const titulo = sanitizeText(payload?.titulo);
        const videoUrl = sanitizeText(payload?.videoUrl || '');
        const materialApoioUrl = sanitizeText(payload?.materialApoioUrl || '');
        const duracaoSegundos = Number(payload?.duracaoSegundos || 0);
        const ordem = Number(payload?.ordem || 1);

        if (!moduloId || !titulo) {
            throw AppError.unprocessable('Informe o módulo e o título da aula.', { code: 'LESSON_FIELDS_REQUIRED' });
        }
        if (titulo.length > 150) {
            throw AppError.unprocessable('O título da aula deve ter até 150 caracteres.', { code: 'LESSON_TITLE_TOO_LONG' });
        }
        if (!isValidUrl(videoUrl) || !isValidUrl(materialApoioUrl)) {
            throw AppError.unprocessable('Os links informados precisam ser URLs http(s) válidas.', { code: 'LESSON_INVALID_URL' });
        }
        if (!Number.isFinite(duracaoSegundos) || duracaoSegundos < 0) {
            throw AppError.unprocessable('Duração inválida.', { code: 'LESSON_INVALID_DURATION' });
        }

        await this.assertModuleAccess(moduloId, instructorUser, db);

        const lessonId = await LessonModel.create({
            modulo_id: moduloId,
            titulo,
            video_url: videoUrl,
            duracao_segundos: Math.round(duracaoSegundos),
            material_apoio_url: materialApoioUrl,
            status: 'em_revisao',
            ordem: Number.isFinite(ordem) && ordem > 0 ? Math.round(ordem) : 1
        }, db);

        await AuditLogModel.log({
            usuario_id: instructorUser.id,
            acao: 'SUBMETEU_RASCUNHO_AULA',
            detalhes: { lessonId, moduloId, titulo, autorId: instructorUser.id }
        }, db);

        return this.shapeLesson(await LessonModel.findById(lessonId, db));
    }

    static async getModuleLessons(moduloId, instructorUser, db) {
        const modulo = await ModuleModel.findById(moduloId, db);
        if (!modulo) {
            throw AppError.notFound('Módulo não encontrado.', { code: 'MODULE_NOT_FOUND' });
        }
        if (instructorUser.role !== 'admin' && Number(modulo.instrutor_responsavel_id) !== Number(instructorUser.id)) {
            throw AppError.forbidden('Permissão negada para visualizar este módulo.', { code: 'MODULE_FORBIDDEN' });
        }
        const lessons = await LessonModel.findByModule(moduloId, true, db);
        return lessons.map(lesson => this.shapeLesson(lesson));
    }

    /**
     * Edita o conteúdo de uma aula do instrutor.
     * Aula publicada volta para 'em_revisao' ao ser editada.
     */
    static async updateLesson(lessonId, payload, instructorUser, db) {
        const lesson = await LessonModel.findById(lessonId, db);
        if (!lesson) {
            throw AppError.notFound('Aula não encontrada.', { code: 'LESSON_NOT_FOUND' });
        }
        await this.assertModuleAccess(lesson.modulo_id, instructorUser, db);

        const titulo = payload?.titulo === undefined ? null : sanitizeText(payload.titulo);
        if (titulo !== null && (titulo.length < 3 || titulo.length > 150)) {
            throw AppError.unprocessable('O título deve ter entre 3 e 150 caracteres.', { code: 'LESSON_TITLE_INVALID' });
        }

        const videoUrl = payload?.videoUrl === undefined ? null : sanitizeText(payload.videoUrl);
        const materialApoioUrl = payload?.materialApoioUrl === undefined ? null : sanitizeText(payload.materialApoioUrl);
        if ((videoUrl && !isValidUrl(videoUrl)) || (materialApoioUrl && !isValidUrl(materialApoioUrl))) {
            throw AppError.unprocessable('Links precisam ser URLs http(s) válidas.', { code: 'LESSON_INVALID_URL' });
        }

        const duracaoSegundos = payload?.duracaoSegundos === undefined
            ? null
            : Math.max(0, Math.round(Number(payload.duracaoSegundos) || 0));
        const ordem = payload?.ordem === undefined ? null : Math.max(1, Math.round(Number(payload.ordem) || 1));

        await LessonModel.updateContent(lessonId, {
            titulo,
            video_url: videoUrl,
            duracao_segundos: duracaoSegundos,
            material_apoio_url: materialApoioUrl,
            ordem
        }, db);

        // Editar uma aula publicada exige nova revisão do administrador.
        if (lesson.status === 'publicada') {
            await LessonModel.updateStatus(lessonId, 'em_revisao', db);
        }

        await AuditLogModel.log({
            usuario_id: instructorUser.id,
            acao: 'EDITOU_AULA',
            detalhes: { lessonId, moduloId: lesson.modulo_id, autorId: instructorUser.id }
        }, db);

        return this.shapeLesson(await LessonModel.findById(lessonId, db));
    }

    static async deleteLesson(lessonId, instructorUser, db) {
        const lesson = await LessonModel.findById(lessonId, db);
        if (!lesson) {
            throw AppError.notFound('Aula não encontrada.', { code: 'LESSON_NOT_FOUND' });
        }
        await this.assertModuleAccess(lesson.modulo_id, instructorUser, db);
        if (lesson.status === 'publicada' && instructorUser.role !== 'admin') {
            throw AppError.forbidden(
                'Aula publicada só pode ser removida pelo administrador.',
                { code: 'LESSON_PUBLISHED_LOCKED' }
            );
        }

        await db.query('DELETE FROM aulas WHERE id = ?', [lessonId]);
        await AuditLogModel.log({
            usuario_id: instructorUser.id,
            acao: 'REMOVEU_AULA',
            detalhes: { lessonId, titulo: lesson.titulo }
        }, db);

        return { deleted: true, lessonId };
    }

    /**
     * Detalhes do instrutor logado (para o cabeçalho do painel).
     */
    static getProfile(instructorUser) {
        const domainInstructor = getInstructorById(instructorUser.email?.split('@')[0]) || null;
        return {
            id: instructorUser.id,
            nome: instructorUser.nome,
            email: instructorUser.email,
            role: instructorUser.role,
            perfilPublico: domainInstructor
        };
    }

    /**
     * Estrutura de módulos do domínio que ainda não existem no banco.
     * Permite ao admin "importar" o currículo oficial para o banco.
     */
    static listDomainModulesNotInDb(dbRows) {
        const existing = new Set(dbRows.map(row => Number(row.id)));
        return require('../../domain/curriculum').CURRICULUM_MODULES
            .filter(module => !existing.has(Number(module.id)))
            .map(module => ({
                id: module.id,
                order: module.order,
                title: module.title,
                lessonsCount: module.lessons.length
            }));
    }

    static async listCoursesForInstructor(instructorUser, db) {
        try {
            const courses = await CourseModel.listAll({}, db);
            return courses.map(course => ({
                id: course.id,
                slug: course.slug,
                titulo: course.titulo,
                status: course.status
            }));
        } catch (error) {
            console.warn('[INSTRUTOR] Não foi possível listar cursos:', error.message);
            return [];
        }
    }

    static shapeLessonSafe(lesson) {
        return lesson;
    }

    /** Reexportado para uso nos controllers. */
    static get LESSON_STATUSES() {
        return LESSON_STATUSES;
    }
}

module.exports = InstructorService;
