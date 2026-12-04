const InstructorService = require('../services/course/instructorService');
const ResponseHelper = require('../helpers/response.helper');

class InstructorController {
    static async getDashboard(req, res, next) {
        try {
            const data = await InstructorService.getDashboard(req.user);
            return ResponseHelper.success(res, data);
        } catch (error) {
            return next(error);
        }
    }

    static async listMyModules(req, res, next) {
        try {
            const modules = await InstructorService.listMyModules(req.user);
            return ResponseHelper.success(res, modules);
        } catch (error) {
            return next(error);
        }
    }

    static async listCourses(req, res, next) {
        try {
            const courses = await InstructorService.listCoursesForInstructor(req.user);
            return ResponseHelper.success(res, courses);
        } catch (error) {
            return next(error);
        }
    }

    static async getProfile(req, res, next) {
        try {
            return ResponseHelper.success(res, InstructorService.getProfile(req.user));
        } catch (error) {
            return next(error);
        }
    }

    static async submitLessonDraft(req, res, next) {
        try {
            const lesson = await InstructorService.submitLessonDraft(req.body || {}, req.user);
            return ResponseHelper.success(
                res,
                lesson,
                'Rascunho de aula enviado com sucesso para revisão do administrador.',
                201
            );
        } catch (error) {
            return next(error);
        }
    }

    static async getModuleLessons(req, res, next) {
        try {
            const lessons = await InstructorService.getModuleLessons(req.params.id, req.user);
            return ResponseHelper.success(res, lessons);
        } catch (error) {
            return next(error);
        }
    }

    static async updateLesson(req, res, next) {
        try {
            const lesson = await InstructorService.updateLesson(req.params.id, req.body || {}, req.user);
            return ResponseHelper.success(res, lesson, 'Aula atualizada com sucesso.');
        } catch (error) {
            return next(error);
        }
    }

    static async deleteLesson(req, res, next) {
        try {
            const result = await InstructorService.deleteLesson(req.params.id, req.user);
            return ResponseHelper.success(res, result, 'Aula removida.');
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = InstructorController;
