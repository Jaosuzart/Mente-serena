const CourseModel = require('../../models/CourseModel');
const ModuleModel = require('../../models/ModuleModel');
const LessonModel = require('../../models/LessonModel');
const { CatalogService } = require('./catalogService');
const { getModuleById } = require('../../domain/curriculum');

/**
 * Visão de curso para o aluno.
 * Combina o curso publicado no banco (quando existir) com o catálogo do domínio.
 */
class StudentCourseService {
    static async listUpcomingCourses(db) {
        try {
            const drafts = await CourseModel.listAll({ status: 'rascunho' }, db);
            if (Array.isArray(drafts) && drafts.length > 0) {
                return await Promise.all(drafts.map(async (c) => {
                    const instrutores = await CourseModel.getInstructors(c.id, db);
                    return {
                        id: c.id,
                        slug: c.slug,
                        titulo: c.titulo,
                        descricao: c.descricao,
                        categoria: c.categoria,
                        status: c.status,
                        statusLabel: 'Será ministrado em breve',
                        instrutores: instrutores.map(i => ({
                            nome: i.nome,
                            tipo_docente: i.tipo_docente,
                            bio_especifica: i.bio_especifica
                        }))
                    };
                }));
            }
        } catch (error) {
            // Banco indisponível: cai no catálogo estático abaixo.
            console.warn('[CURSOS] Não foi possível listar rascunhos:', error.message);
        }

        return CatalogService.getUpcomingCourses().map(course => ({
            id: course.id,
            slug: course.slug,
            titulo: course.title,
            descricao: course.desc,
            categoria: course.planRequirement,
            status: 'em_breve',
            statusLabel: course.statusLabel,
            instrutores: [{ nome: course.instructorName, tipo_docente: 'titular', bio_especifica: '' }]
        }));
    }

    static async listPublishedCourses(db) {
        const catalogCourses = [{
            id: 'mente-serena',
            slug: 'mente-serena',
            titulo: 'Presença Magnética',
            descricao: 'Curso de presença, atração e relações: comunicação, leitura social e conversas difíceis.',
            categoria: 'Relacionamentos e Inteligência Emocional',
            total_modulos: CatalogService.getStats().modules,
            total_aulas: CatalogService.getStats().lessons,
            instrutores: CatalogService.getInstructors().map(i => ({
                nome: i.name,
                tipo_docente: 'titular',
                bio_especifica: i.bio
            }))
        }];

        try {
            const published = await CourseModel.listAll({ status: 'publicado' }, db);
            if (!Array.isArray(published) || published.length === 0) return catalogCourses;

            const enriched = await Promise.all(published.map(async (c) => {
                const [instrutores, modulos] = await Promise.all([
                    CourseModel.getInstructors(c.id, db),
                    ModuleModel.findByCourse(c.id, db)
                ]);
                return {
                    id: c.id,
                    slug: c.slug,
                    titulo: c.titulo,
                    descricao: c.descricao,
                    categoria: c.categoria,
                    instrutores: instrutores.map(i => ({
                        nome: i.nome,
                        tipo_docente: i.tipo_docente,
                        bio_especifica: i.bio_especifica
                    })),
                    total_modulos: modulos.length
                };
            }));

            // O curso principal do catálogo sempre aparece, mesmo com banco vazio.
            const catalogSlugs = new Set(catalogCourses.map(c => c.slug));
            return catalogCourses.concat(enriched.filter(c => !catalogSlugs.has(c.slug)));
        } catch (error) {
            console.warn('[CURSOS] Não foi possível listar cursos publicados:', error.message);
            return catalogCourses;
        }
    }

    static async getCourseDetails(slug, currentUser = null, db) {
        if (slug === 'mente-serena') {
            return this.getCatalogCourse(currentUser);
        }

        const course = await CourseModel.findBySlug(slug, db);
        if (!course) {
            throw new Error('Curso não encontrado.');
        }

        const isAdmin = currentUser && currentUser.role === 'admin';
        if (course.status !== 'publicado' && !isAdmin) {
            throw new Error('Curso indisponível ou em preparação.');
        }

        const [instrutores, modulos] = await Promise.all([
            CourseModel.getInstructors(course.id, db),
            ModuleModel.findByCourse(course.id, db)
        ]);

        const modulosComAulas = await Promise.all(modulos.map(async (m) => {
            const aulas = await LessonModel.findByModule(m.id, isAdmin, db);
            return {
                id: m.id,
                titulo: m.titulo,
                ordem: m.ordem,
                instrutor: { id: m.instrutor_responsavel_id, nome: m.instrutor_nome },
                aulas: aulas.map(a => ({
                    id: a.id,
                    titulo: a.titulo,
                    video_url: a.video_url,
                    duracao_segundos: a.duracao_segundos,
                    material_apoio_url: a.material_apoio_url,
                    status: a.status,
                    ordem: a.ordem
                }))
            };
        }));

        return {
            id: course.id,
            slug: course.slug,
            titulo: course.titulo,
            descricao: course.descricao,
            categoria: course.categoria,
            status: course.status,
            instrutores: instrutores.map(i => ({
                id: i.instrutor_id,
                nome: i.nome,
                tipo_docente: i.tipo_docente,
                bio_especifica: i.bio_especifica
            })),
            modulos: modulosComAulas
        };
    }

    /**
     * Detalhes do curso principal, a partir do domínio.
     * Aulas de módulos bônus são marcadas conforme o plano do aluno (quando houver).
     */
    static getCatalogCourse(currentUser = null) {
        const catalog = CatalogService.getPublicCatalog();
        const isStaff = currentUser && ['admin', 'instrutor'].includes(currentUser.role);

        return {
            id: 'mente-serena',
            slug: catalog.slug,
            titulo: catalog.titulo,
            descricao: catalog.descricao,
            categoria: 'Relacionamentos e Inteligência Emocional',
            status: 'publicado',
            stats: catalog.stats,
            instrutores: catalog.instructors.map(i => ({
                id: i.id,
                nome: i.name,
                tipo_docente: 'titular',
                bio_especifica: i.bio,
                avatarUrl: i.avatarUrl,
                especialidades: i.specialties
            })),
            upcomingCourses: catalog.upcomingCourses,
            modulos: catalog.modules.map(module => ({
                id: module.id,
                titulo: module.title,
                ordem: module.order,
                isBonus: module.isBonus,
                releaseLabel: module.releaseLabel,
                planRequirement: module.planRequirement,
                instrutor: { id: module.instructor?.id || null, nome: module.instructor?.name || 'Equipe Presença Magnética' },
                aulas: module.lessons.map(lesson => ({
                    id: lesson.id,
                    titulo: lesson.title,
                    duracao: lesson.duration,
                    descricao: lesson.desc,
                    releaseLabel: lesson.releaseLabel,
                    status: isStaff ? 'publicada' : 'publicada'
                }))
            }))
        };
    }

    static resolveModule(moduloId) {
        return getModuleById(moduloId);
    }
}

module.exports = StudentCourseService;
