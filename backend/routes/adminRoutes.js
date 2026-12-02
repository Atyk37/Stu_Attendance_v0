const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { requireAdmin } = require('../utils/adminSession');

router.post('/login', adminController.login);
router.use(requireAdmin);
router.get('/students', adminController.getStudents);
router.post('/students', adminController.createStudent);
router.get('/teachers', adminController.getTeachers);
router.post('/teachers', adminController.createTeacher);
router.post('/teachers/:teacherId/activation-code', adminController.regenerateTeacherActivationCode);
router.patch('/teachers/:teacherId', adminController.updateTeacher);
router.delete('/teachers/:teacherId', adminController.deleteTeacher);
router.patch('/students/cohort/promotion', adminController.promoteStudentCohort);
router.patch('/students/:studentId/placement', adminController.setStudentPlacement);
router.post('/students/:studentId/activation-code', adminController.regenerateStudentActivationCode);
router.patch('/students/:studentId', adminController.updateStudent);
router.delete('/students/:studentId', adminController.deleteStudent);

module.exports = router;
