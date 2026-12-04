const express = require('express');
const router = express.Router();
const InstructorController = require('../controllers/instructor.controller');
const { authenticateToken, requireInstructorOrAdmin } = require('../middlewares/rbac.middleware');

router.use(authenticateToken);
router.use(requireInstructorOrAdmin);

// Painel
router.get('/dashboard', InstructorController.getDashboard);
router.get('/profile', InstructorController.getProfile);
router.get('/courses', InstructorController.listCourses);

// Módulos
router.get('/modules', InstructorController.listMyModules);
router.get('/modules/:id/lessons', InstructorController.getModuleLessons);

// Aulas
router.post('/lessons', InstructorController.submitLessonDraft);
router.post('/lessons/draft', InstructorController.submitLessonDraft); // compatibilidade
router.patch('/lessons/:id', InstructorController.updateLesson);
router.delete('/lessons/:id', InstructorController.deleteLesson);

module.exports = router;
