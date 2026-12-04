const StudentCourseService = require('../services/course/studentCourseService');
const { CatalogService } = require('../services/course/catalogService');
const ResponseHelper = require('../helpers/response.helper');
const { AppError } = require('../errors/AppError');

class CoursePublicController {
    static async listCourses(req, res, next) {
        try {
            const courses = await StudentCourseService.listPublishedCourses();
            return ResponseHelper.success(res, courses);
        } catch (error) {
            return next(error);
        }
    }

    static async listUpcomingCourses(req, res, next) {
        try {
            const courses = await StudentCourseService.listUpcomingCourses();
            return ResponseHelper.success(res, courses);
        } catch (error) {
            return next(error);
        }
    }

    /**
     * Catálogo completo: estatísticas, instrutores, módulos, aulas e números calculados.
     * É a fonte que o frontend usa para renderizar a home e a área do aluno.
     */
    static async getCatalog(req, res, next) {
        try {
            const catalog = CatalogService.getPublicCatalog();
            res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
            return ResponseHelper.success(res, catalog);
        } catch (error) {
            return next(error);
        }
    }

    static async listInstructors(req, res, next) {
        try {
            res.set('Cache-Control', 'public, max-age=300');
            return ResponseHelper.success(res, CatalogService.getInstructors());
        } catch (error) {
            return next(error);
        }
    }

    static async getStats(req, res, next) {
        try {
            res.set('Cache-Control', 'public, max-age=300');
            return ResponseHelper.success(res, CatalogService.getStats());
        } catch (error) {
            return next(error);
        }
    }

    static async getCourseDetails(req, res, next) {
        try {
            const { slug } = req.params;
            const course = await StudentCourseService.getCourseDetails(slug, req.user || null);
            return ResponseHelper.success(res, course);
        } catch (error) {
            return next(new AppError(error.message, 404, { code: 'COURSE_NOT_FOUND' }));
        }
    }
}

module.exports = CoursePublicController;
