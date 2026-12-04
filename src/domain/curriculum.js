/**
 * Currículo consolidado: une instrutores e módulos em um único ponto.
 * Toda a API e o frontend leem daqui — nunca de src/frontend.
 */
const { INSTRUCTORS } = require('./instructors');
const { CURRICULUM_MODULES, UPCOMING_COURSES } = require('./curriculumModules');

function getInstructorById(id) {
    const normalizedId = id === 'tia-marcia' ? 'marcia-mariz' : id;
    return INSTRUCTORS.find(instructor => instructor.id === normalizedId) || null;
}

function getInstructorInitials(name) {
    if (typeof name !== 'string' || !name.trim()) return 'MS';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Contagens calculadas — nunca escreva esses números à mão no HTML. */
function getCatalogStats() {
    const modules = CURRICULUM_MODULES.length;
    const bonusModules = CURRICULUM_MODULES.filter(m => m.isBonus).length;
    const lessons = CURRICULUM_MODULES.reduce((total, m) => total + m.lessons.length, 0);
    const initialLessons = CURRICULUM_MODULES
        .filter(m => !m.isBonus)
        .reduce((total, m) => total + m.lessons.length, 0);
    const bonusLessons = lessons - initialLessons;
    const totalMinutes = CURRICULUM_MODULES.reduce((total, m) => {
        return total + m.lessons.reduce((sum, lesson) => {
            const parsed = Number.parseInt(String(lesson.duration), 10);
            return sum + (Number.isFinite(parsed) ? parsed : 0);
        }, 0);
    }, 0);

    return {
        modules,
        initialModules: modules - bonusModules,
        bonusModules,
        lessons,
        initialLessons,
        bonusLessons,
        totalMinutes,
        instructors: INSTRUCTORS.length
    };
}

/** Lista achatada de aulas com o módulo ao qual pertencem. */
function getFlatLessons() {
    return CURRICULUM_MODULES.flatMap(module => module.lessons.map(lesson => ({
        ...lesson,
        moduleId: module.id,
        moduleTitle: module.title,
        moduleOrder: module.order,
        moduleIsBonus: Boolean(module.isBonus),
        moduleReleaseLabel: module.releaseLabel,
        planRequirement: module.planRequirement,
        instructorId: module.instructorId
    })));
}

/** Módulos bônus (os que dependem de plano/adiantamento). */
function getBonusModuleIds() {
    return CURRICULUM_MODULES.filter(m => m.isBonus).map(m => m.id);
}

function getModuleById(moduloId) {
    const id = Number(moduloId);
    return CURRICULUM_MODULES.find(module => module.id === id) || null;
}

module.exports = {
    INSTRUCTORS,
    CURRICULUM_MODULES,
    UPCOMING_COURSES,
    getInstructorById,
    getInstructorInitials,
    getCatalogStats,
    getFlatLessons,
    getBonusModuleIds,
    getModuleById
};
