const db = require('../config/db');
const { hashPassword, verifyPassword } = require('../utils/password');
const { createHash, timingSafeEqual } = require('crypto');

const generateSessionCode = () => Math.floor(100000 + Math.random() * 900000).toString();
const semesterNames = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const studyYears = ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Final Year'];

exports.signup = async (req, res) => {
  const { email, activation_code: activationCode, password } = req.body || {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normalizedActivationCode = typeof activationCode === 'string'
    ? activationCode.trim().toLowerCase()
    : '';

  if (!normalizedEmail || !normalizedActivationCode || typeof password !== 'string' || !password) {
    return res.status(400).json({
      success: false,
      message: 'Email, activation code, and password are required.'
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
  }
  if (!/^[a-f0-9]{32}$/.test(normalizedActivationCode)) {
    return res.status(400).json({
      success: false,
      message: 'Teacher details or activation code are invalid or expired. Ask your admin for a new code.'
    });
  }

  const activationHash = createHash('sha256').update(normalizedActivationCode).digest();
  let connection;
  try {
    const hashedPassword = await hashPassword(password);
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT teacher_id, name, username, email, activation_code_hash
       FROM Teachers
       WHERE email = ? AND password IS NULL AND activation_expires_at > NOW()
       FOR UPDATE`,
      [normalizedEmail]
    );
    const teacher = rows[0];
    if (!teacher || !teacher.activation_code_hash) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Teacher details or activation code are invalid or expired. Ask your admin for a new code.'
      });
    }

    const storedHash = Buffer.from(teacher.activation_code_hash, 'hex');
    if (storedHash.length !== activationHash.length || !timingSafeEqual(storedHash, activationHash)) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Teacher details or activation code are invalid or expired. Ask your admin for a new code.'
      });
    }

    await connection.query(
      `UPDATE Teachers
       SET password = ?, activated_at = NOW(),
           activation_code_hash = NULL, activation_expires_at = NULL
       WHERE teacher_id = ? AND password IS NULL`,
      [hashedPassword, teacher.teacher_id]
    );
    await connection.commit();
    res.status(201).json({
      success: true,
      message: 'Account activated. Sign in with your email and password.',
      teacher: {
        teacher_id: teacher.teacher_id,
        name: teacher.name,
        username: teacher.username,
        email: teacher.email
      }
    });
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Teacher account activation failed:', err);
    res.status(500).json({ success: false, message: 'Unable to activate the account right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.login = async (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required.' });
  }
  try {
    const [rows] = await db.query(
      'SELECT teacher_id, name, username, email, password FROM Teachers WHERE email = ?',
      [normalizedEmail]
    );
    if (rows.length === 0 || !(await verifyPassword(password, rows[0].password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    const teacher = {
      teacher_id: rows[0].teacher_id,
      name: rows[0].name,
      username: rows[0].username,
      email: rows[0].email
    };
    if (!rows[0].password.startsWith('scrypt:')) {
      await db.query('UPDATE Teachers SET password = ? WHERE teacher_id = ?', [await hashPassword(password), teacher.teacher_id]);
    }
    res.json({ success: true, teacher });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Fetch lecturer classes
exports.getClasses = async (req, res) => {
  const { teacher_id } = req.query;
  if (!teacher_id) return res.status(400).json({ error: 'Teacher identity is required.' });
  try {
    const sql = `
      SELECT cl.class_id, co.course_code, co.course_name, t.name AS teacher_name,
             cl.academic_year, cl.semester
      FROM Classes cl
      JOIN Courses co ON cl.course_id = co.course_id
      JOIN Teachers t ON cl.teacher_id = t.teacher_id
      WHERE cl.teacher_id = ?
      ORDER BY co.course_code ASC;
    `;
    const [rows] = await db.query(sql, [teacher_id]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createCourse = async (req, res) => {
  const { teacher_id, course_code, course_name, is_elective = false, academic_year = 'First Year', semester = 'Semester I' } = req.body;
  if (!teacher_id || !course_code?.trim() || !course_name?.trim()) {
    return res.status(400).json({ error: 'Teacher, course code, and course name are required.' });
  }
  const yearIndex = typeof academic_year === 'string' ? studyYears.indexOf(academic_year) : -1;
  const semesterIndex = typeof semester === 'string'
    ? semesterNames.findIndex((roman) => semester === `Semester ${roman}`) + 1
    : 0;
  const validSemesters = yearIndex === 4
    ? [9]
    : [yearIndex * 2 + 1, yearIndex * 2 + 2];
  if (yearIndex === -1 || !validSemesters.includes(semesterIndex)) {
    return res.status(400).json({ error: 'Choose a valid study year and semester.' });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [courseResult] = await connection.query(
      'INSERT INTO Courses (course_code, course_name, is_elective) VALUES (?, ?, ?)',
      [course_code.trim().toUpperCase(), course_name.trim(), Boolean(is_elective)]
    );
    const [classResult] = await connection.query(
      `INSERT INTO Classes (course_id, teacher_id, academic_year, semester)
       SELECT ?, teacher_id, ?, ? FROM Teachers WHERE teacher_id = ?`,
      [courseResult.insertId, academic_year, semester, teacher_id]
    );
    if (classResult.affectedRows === 0) throw new Error('Teacher account not found.');
    await connection.commit();
    res.status(201).json({ success: true, class_id: classResult.insertId, course_id: courseResult.insertId });
  } catch (err) {
    await connection.rollback();
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

exports.deleteCourse = async (req, res) => {
  const { class_id } = req.params;
  const { teacher_id } = req.query;
  if (!teacher_id) return res.status(400).json({ error: 'Teacher identity is required.' });

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [classes] = await connection.query(
      'SELECT course_id FROM Classes WHERE class_id = ? AND teacher_id = ?',
      [class_id, teacher_id]
    );
    if (classes.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Course not found or it does not belong to you.' });
    }

    await connection.query('DELETE FROM Classes WHERE class_id = ?', [class_id]);
    await connection.query('DELETE FROM Courses WHERE course_id = ?', [classes[0].course_id]);
    await connection.commit();
    res.json({ success: true, message: 'Course deleted successfully.' });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// Start live attendance session
exports.startSession = async (req, res) => {
  const { class_id, teacher_id, duration_minutes = 10 } = req.body;
  if (!teacher_id) return res.status(400).json({ error: 'Teacher identity is required.' });

  try {
    const [ownedClasses] = await db.query('SELECT class_id FROM Classes WHERE class_id = ? AND teacher_id = ?', [class_id, teacher_id]);
    if (ownedClasses.length === 0) return res.status(403).json({ error: 'You can only open sessions for your own classes.' });
    await db.query('UPDATE AttendanceSessions SET is_active = FALSE WHERE class_id = ?', [class_id]);

    const sessionCode = generateSessionCode();
    const expiresAt = new Date(Date.now() + duration_minutes * 60 * 1000);

    const [result] = await db.query(
      'INSERT INTO AttendanceSessions (class_id, session_code, expires_at, is_active) VALUES (?, ?, ?, TRUE)',
      [class_id, sessionCode, expiresAt]
    );

    res.json({
      success: true,
      session_id: result.insertId,
      session_code: sessionCode,
      expires_at: expiresAt,
      message: `Session open. Code: ${sessionCode}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Close live session
exports.closeSession = async (req, res) => {
  const { session_id, teacher_id } = req.body;
  if (!teacher_id) return res.status(400).json({ error: 'Teacher identity is required.' });
  try {
    const [result] = await db.query(
      `UPDATE AttendanceSessions sessions
       JOIN Classes classes ON sessions.class_id = classes.class_id
       SET sessions.is_active = FALSE
       WHERE sessions.session_id = ? AND classes.teacher_id = ?`,
      [session_id, teacher_id]
    );
    if (result.affectedRows === 0) return res.status(403).json({ error: 'You can only close your own sessions.' });
    res.json({ success: true, message: 'Session closed.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT teacher_id, name, username, email, created_at FROM Teachers WHERE teacher_id = ?',
      [req.params.teacherId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Teacher profile not found.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateProfile = async (req, res) => {
  const { name } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Name is required.' });
  try {
    await db.query('UPDATE Teachers SET name = ? WHERE teacher_id = ?', [name.trim(), req.params.teacherId]);
    const [rows] = await db.query(
      'SELECT teacher_id, name, username, email, created_at FROM Teachers WHERE teacher_id = ?',
      [req.params.teacherId]
    );
    res.json({ success: true, teacher: rows[0] });
  } catch (err) {
    res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500).json({ error: err.code === 'ER_DUP_ENTRY' ? 'That email is already in use.' : err.message });
  }
};

exports.getClassStudents = async (req, res) => {
  const { teacher_id } = req.query;
  try {
    const [ownedClasses] = await db.query('SELECT class_id FROM Classes WHERE class_id = ? AND teacher_id = ?', [req.params.classId, teacher_id]);
    if (ownedClasses.length === 0) return res.status(403).json({ error: 'You can only manage students in your own classes.' });
    const [rows] = await db.query(
      `SELECT s.student_id, s.student_code, s.name_myanmar, s.email, s.username
       FROM Enrollments e JOIN Students s ON e.student_id = s.student_id
       WHERE e.class_id = ? ORDER BY s.student_code`,
      [req.params.classId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.addStudentToClass = async (req, res) => {
  const { teacher_id: teacherId, student_code: studentCode } = req.body || {};
  const normalizedStudentCode = typeof studentCode === 'string'
    ? studentCode.replace(/\s+/g, '').toUpperCase()
    : '';
  if (!teacherId || !normalizedStudentCode) {
    return res.status(400).json({ error: 'Teacher and student code are required.' });
  }

  try {
    const [ownedClasses] = await db.query(
      'SELECT class_id, academic_year, semester FROM Classes WHERE class_id = ? AND teacher_id = ?',
      [req.params.classId, teacherId]
    );
    if (ownedClasses.length === 0) return res.status(403).json({ error: 'You can only manage students in your own classes.' });
    const [students] = await db.query(
      `SELECT student_id, student_code, name_myanmar, email, username, academic_year, semester
       FROM Students
       WHERE student_code = ?`,
      [normalizedStudentCode]
    );
    if (students.length === 0) return res.status(404).json({ error: 'Student code not found.' });
    const student = students[0];
    const course = ownedClasses[0];
    if (student.academic_year !== course.academic_year || student.semester !== course.semester) {
      return res.status(409).json({
        error: `Student is assigned to ${student.academic_year || 'an unassigned year'}, ${student.semester || 'an unassigned semester'} and cannot be added to this course.`
      });
    }
    await db.query(
      'INSERT INTO Enrollments (student_id, class_id) VALUES (?, ?)',
      [student.student_id, req.params.classId]
    );
    res.status(201).json({
      success: true,
      student: {
        student_id: student.student_id,
        student_code: student.student_code,
        name_myanmar: student.name_myanmar,
        email: student.email,
        username: student.username
      }
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Student is already enrolled in this course.' });
    res.status(500).json({ error: err.message });
  }
};

exports.addCohortToClass = async (req, res) => {
  const { teacher_id: teacherId } = req.body || {};
  if (!teacherId) return res.status(400).json({ error: 'Teacher identity is required.' });

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [ownedClasses] = await connection.query(
      `SELECT class_id, academic_year, semester
       FROM Classes
       WHERE class_id = ? AND teacher_id = ?
       FOR UPDATE`,
      [req.params.classId, teacherId]
    );
    if (ownedClasses.length === 0) {
      await connection.rollback();
      return res.status(403).json({ error: 'You can only manage students in your own classes.' });
    }

    const course = ownedClasses[0];
    const [cohortStudents] = await connection.query(
      `SELECT students.student_id, students.student_code, students.name_myanmar,
              students.email, students.username
       FROM Students students
       WHERE students.academic_year = ? AND students.semester = ?
       ORDER BY students.student_code
       FOR UPDATE`,
      [course.academic_year, course.semester]
    );
    let alreadyEnrolledIds = new Set();
    if (cohortStudents.length > 0) {
      const studentPlaceholders = cohortStudents.map(() => '?').join(', ');
      const [enrollments] = await connection.query(
        `SELECT student_id
         FROM Enrollments
         WHERE class_id = ? AND student_id IN (${studentPlaceholders})`,
        [course.class_id, ...cohortStudents.map((student) => student.student_id)]
      );
      alreadyEnrolledIds = new Set(enrollments.map((enrollment) => enrollment.student_id));
    }
    const studentsToAdd = cohortStudents.filter((student) => !alreadyEnrolledIds.has(student.student_id));

    if (studentsToAdd.length > 0) {
      const placeholders = studentsToAdd.map(() => '(?, ?)').join(', ');
      const values = studentsToAdd.flatMap((student) => [student.student_id, course.class_id]);
      await connection.query(
        `INSERT INTO Enrollments (student_id, class_id) VALUES ${placeholders}`,
        values
      );
    }

    await connection.commit();
    const alreadyEnrolled = cohortStudents.length - studentsToAdd.length;
    res.json({
      success: true,
      message: cohortStudents.length === 0
        ? `No students are assigned to ${course.academic_year}, ${course.semester}.`
        : studentsToAdd.length === 0
          ? 'All matching students are already enrolled in this course.'
          : `${studentsToAdd.length} student${studentsToAdd.length === 1 ? '' : 's'} added; ${alreadyEnrolled} already enrolled.`,
      matched_count: cohortStudents.length,
      added_count: studentsToAdd.length,
      already_enrolled_count: alreadyEnrolled,
      students: studentsToAdd.map(({ student_id, student_code, name_myanmar, email, username }) => ({
        student_id,
        student_code,
        name_myanmar,
        email,
        username
      }))
    });
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Unable to add student cohort to class:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Some matching students were enrolled at the same time. Refresh the roster and try again.' });
    }
    res.status(500).json({ error: 'Unable to add matching students to this course right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.removeStudentFromClass = async (req, res) => {
  const { teacher_id } = req.query;
  try {
    const [ownedClasses] = await db.query('SELECT class_id FROM Classes WHERE class_id = ? AND teacher_id = ?', [req.params.classId, teacher_id]);
    if (ownedClasses.length === 0) return res.status(403).json({ error: 'You can only manage students in your own classes.' });
    await db.query('DELETE FROM Enrollments WHERE class_id = ? AND student_id = ?', [req.params.classId, req.params.studentId]);
    res.json({ success: true, message: 'Student removed from course.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getMonthlyAttendance = async (req, res) => {
  const { teacher_id, month } = req.query;
  const monthStart = month ? `${month}-01` : `${new Date().toISOString().slice(0, 7)}-01`;
  if (!/^\d{4}-\d{2}-01$/.test(monthStart)) return res.status(400).json({ error: 'Month must use YYYY-MM format.' });

  try {
    const [ownedClasses] = await db.query(
      'SELECT class_id FROM Classes WHERE class_id = ? AND teacher_id = ?',
      [req.params.classId, teacher_id]
    );
    if (ownedClasses.length === 0) return res.status(403).json({ error: 'You can only view attendance for your own classes.' });

    const [termStartRows] = await db.query(
      `SELECT DATE_FORMAT(MIN(created_at), '%Y-%m-01') AS term_start
       FROM AttendanceSessions
       WHERE class_id = ?`,
      [req.params.classId]
    );

    const termStart = termStartRows[0]?.term_start || monthStart;
    const selectedYear = Number(monthStart.slice(0, 4));
    const selectedMonth = Number(monthStart.slice(5, 7));
    const termStartYear = Number(String(termStart).slice(0, 4));
    const termStartMonth = Number(String(termStart).slice(5, 7));
    const elapsedMonthCount = (selectedYear - termStartYear) * 12 + selectedMonth - termStartMonth + 1;
    const cumulativeMonthCount = elapsedMonthCount > 0
      ? Math.min(Math.max(elapsedMonthCount, 1), 4)
      : 1;

    const cumulativeStartDate = new Date(
      selectedYear,
      selectedMonth - 1 - (cumulativeMonthCount - 1),
      1
    );
    const cumulativeStart = `${cumulativeStartDate.getFullYear()}-${String(cumulativeStartDate.getMonth() + 1).padStart(2, '0')}-01`;

    const [rows] = await db.query(
      `SELECT
         s.student_id,
         s.student_code,
         s.name_myanmar,
         sessions.session_id,
         DATE_FORMAT(sessions.created_at, '%Y-%m-%d') AS session_date_key,
         DATE_FORMAT(sessions.created_at, '%e/%c') AS session_date_label,
         DATE_FORMAT(sessions.created_at, '%l:%i %p') AS session_time_label,
         a.status
       FROM Enrollments e
       JOIN Students s ON s.student_id = e.student_id
       LEFT JOIN AttendanceSessions sessions
         ON sessions.class_id = e.class_id
        AND sessions.created_at >= ?
        AND sessions.created_at < DATE_ADD(?, INTERVAL 1 MONTH)
       LEFT JOIN Attendance a
         ON a.enrollment_id = e.enrollment_id
        AND a.session_id = sessions.session_id
       WHERE e.class_id = ?
       ORDER BY s.student_code, sessions.created_at, sessions.session_id`,
      [monthStart, monthStart, req.params.classId]
    );

    const sessions = [];
    const sessionSlots = new Map();
    const students = new Map();
    rows.forEach((row) => {
      if (!students.has(row.student_id)) {
        students.set(row.student_id, {
          student_id: row.student_id,
          student_code: row.student_code,
          name_myanmar: row.name_myanmar,
          present_days: 0,
          absent_days: 0,
          days: {},
          attendance_dates: {}
        });
      }

      if (row.session_id !== null) {
        let slot = sessionSlots.get(row.session_id);
        if (!slot) {
          slot = sessions.length + 1;
          sessionSlots.set(row.session_id, slot);
          sessions.push({
            session_id: row.session_id,
            date_label: row.session_date_label,
            time_label: row.session_time_label
          });
        }

        const student = students.get(row.student_id);
        const status = row.status || 'ABSENT';
        student.days[slot] = status;
        student.attendance_dates[slot] = row.session_date_label;
      }
    });

    students.forEach((student) => {
      Object.values(student.days).forEach((status) => {
        if (status === 'PRESENT') student.present_days += 1;
        else student.absent_days += 1;
      });
    });

    const [cumulativeRows] = await db.query(
      `SELECT
         s.student_id,
         DATE_FORMAT(sessions.created_at, '%Y-%m') AS session_month,
         a.status
       FROM Enrollments e
       JOIN Students s ON s.student_id = e.student_id
       LEFT JOIN AttendanceSessions sessions
         ON sessions.class_id = e.class_id
        AND sessions.created_at >= ?
        AND sessions.created_at < DATE_ADD(?, INTERVAL 1 MONTH)
       LEFT JOIN Attendance a
         ON a.enrollment_id = e.enrollment_id
        AND a.session_id = sessions.session_id
       WHERE e.class_id = ?
       ORDER BY s.student_id, sessions.created_at, sessions.session_id`,
      [cumulativeStart, monthStart, req.params.classId]
    );

    const monthlyPresentCounts = new Map();
    cumulativeRows.forEach((row) => {
      if (!row.session_month || row.status !== 'PRESENT') return;
      const key = `${row.student_id}|${row.session_month}`;
      monthlyPresentCounts.set(key, Math.min((monthlyPresentCounts.get(key) || 0) + 1, 16));
    });

    const cumulativeStudyTimes = cumulativeMonthCount * 16;
    [...students.values()].forEach((student) => {
      const cumulativePresentCount = Array.from(monthlyPresentCounts.entries())
        .filter(([key]) => key.startsWith(`${student.student_id}|`))
        .reduce((total, [, presentCount]) => total + presentCount, 0);

      student.monthly_present_count = Math.min(student.present_days, 16);
      student.monthly_study_times = 16;
      student.monthly_attendance_percentage = Number(
        ((student.monthly_present_count / 16) * 100).toFixed(1)
      );
      student.cumulative_present_count = cumulativePresentCount;
      student.cumulative_study_times = cumulativeStudyTimes;
      student.cumulative_attendance_percentage = Number(
        ((cumulativePresentCount / cumulativeStudyTimes) * 100).toFixed(1)
      );
    });

    res.json({
      month: monthStart.slice(0, 7),
      study_times_per_month: 16,
      cumulative_month_count: cumulativeMonthCount,
      cumulative_study_times: cumulativeStudyTimes,
      sessions,
      students: [...students.values()]
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
