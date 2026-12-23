const domain = require('../../domain/curriculum');

/**
 * Catálogo público do curso, derivado do domínio do backend.
 * Não depende de banco: o currículo é o mesmo para todos e pode ser cacheado.
 */
class CatalogService {
    static getInstructors() {
        return domain.INSTRUCTORS;
    }

    static getStats() {
        return domain.getCatalogStats();
    }

    static getModules() {
        return domain.CURRICULUM_MODULES.map(module => ({
            id: module.id,
            order: module.order,
            title: module.title,
            releaseStatus: module.releaseStatus,
            releaseLabel: module.releaseLabel,
            isBonus: Boolean(module.isBonus),
            planRequirement: module.planRequirement,
            scheduledDay: module.scheduledDay ?? null,
            advancePrice: module.advancePrice ?? null,
            instructor: domain.getInstructorById(module.instructorId),
            lessonsCount: module.lessons.length,
            lessons: module.lessons
        }));
    }

    static getUpcomingCourses() {
        return domain.UPCOMING_COURSES.map(course => ({
            ...course,
            instructorName: domain.getInstructorById(course.instructorId)?.name || 'Equipe Presença Magnética'
        }));
    }

    /**
     * Catálogo público completo (sem dados de aluno).
     */
    static getPublicCatalog() {
        return {
            slug: 'mente-serena',
            titulo: 'Presença Magnética',
            descricao: 'Curso de presença, atração e relações: comunicação, leitura social e conversas difíceis.',
            stats: this.getStats(),
            instructors: this.getInstructors(),
            modules: this.getModules(),
            upcomingCourses: this.getUpcomingCourses()
        };
    }

    static getModuleById(moduloId) {
        return domain.getModuleById(moduloId);
    }

    static getBonusModuleIds() {
        return domain.getBonusModuleIds();
    }
}

module.exports = { CatalogService };
