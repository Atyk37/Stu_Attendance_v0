const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { requireStudent } = require('../utils/studentSession');

router.post('/signup', studentController.signup);
router.post('/login', studentController.login);
router.post('/submit-attendance', requireStudent, studentController.submitAttendance);
router.get('/attendance/:studentCode', studentController.getAttendanceHistory);
router.get('/schedule', studentController.getSchedule);

module.exports = router;