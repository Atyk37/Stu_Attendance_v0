const db = require('../config/db');
const { hashPassword, verifyPassword } = require('../utils/password');
const { createAdminSession } = require('../utils/adminSession');
const { createHash, randomBytes } = require('crypto');
const { sendActivationEmail } = require('../utils/activationEmail');
const {
  isValidAcademicPlacement,
  getNextAcademicPlacement
} = require('../utils/academicProgression');

const createActivationCode = () => {
  const code = randomBytes(16).toString('hex');
  return {
    code,
    hash: createHash('sha256').update(code).digest('hex')
  };
};

exports.login = async (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || typeof password !== 'string' || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required.' });
  }

  try {
    const [rows] = await db.query(
      'SELECT admin_id, name, email, password FROM Admins WHERE email = ?',
      [normalizedEmail]
    );
    if (rows.length === 0 || !(await verifyPassword(password, rows[0].password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    const admin = { ...rows[0] };
    delete admin.password;
    res.json({ success: true, admin, token: createAdminSession(admin.admin_id) });
  } catch (error) {
    console.error('Admin login failed:', error);
    res.status(500).json({ success: false, message: 'Unable to sign in right now.' });
  }
};

exports.getStudents = async (_req, res) => {
  try {
    const [students] = await db.query(
      `SELECT students.student_id, students.student_code, students.name_myanmar,
              students.email, students.username, students.academic_year, students.semester,
              accounts.name,
              accounts.student_id AS account_student_id,
              CASE WHEN accounts.password IS NOT NULL
                   THEN COALESCE(accounts.activated_at, accounts.created_at)
                   ELSE NULL
              END AS account_created_at
       FROM Students students
       LEFT JOIN StudentAccounts accounts ON accounts.student_id = students.student_id
       ORDER BY students.student_code`
    );
    res.json({ success: true, students });
  } catch (error) {
    console.error('Unable to load student roster:', error);
    res.status(500).json({ success: false, message: 'Unable to load students right now.' });
  }
};

exports.getTeachers = async (_req, res) => {
  try {
    const [teachers] = await db.query(
      `SELECT teacher_id, name, username, email, created_at,
              CASE WHEN password IS NOT NULL
                   THEN COALESCE(activated_at, created_at)
                   ELSE NULL
              END AS account_created_at
       FROM Teachers
       ORDER BY name, email`
    );
    res.json({ success: true, teachers });
  } catch (error) {
    console.error('Unable to load teacher roster:', error);
    res.status(500).json({ success: false, message: 'Unable to load teachers right now.' });
  }
};

exports.updateTeacher = async (req, res) => {
  const teacherId = Number(req.params.teacherId);
  if (!Number.isSafeInteger(teacherId) || teacherId < 1) {
    return res.status(400).json({ success: false, message: 'A valid teacher ID is required.' });
  }

  const { name, username, email, password } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const updatePassword = typeof password === 'string' && password.length > 0;
  if (!cleanName || !cleanUsername || !cleanEmail) {
    return res.status(400).json({
      success: false,
      message: 'Name, username, and email are required.'
    });
  }
  if (cleanName.length > 100 || cleanUsername.length > 50 || cleanEmail.length > 100) {
    return res.status(400).json({
      success: false,
      message: 'Name and email must be at most 100 characters, and username at most 50 characters.'
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }
  if (password !== undefined && typeof password !== 'string') {
    return res.status(400).json({ success: false, message: 'Password must be text.' });
  }
  if (updatePassword && password.length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
  }

  let connection;
  try {
    const hashedPassword = updatePassword ? await hashPassword(password) : null;
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [existingTeachers] = await connection.query(
      `SELECT teacher_id,
              CASE WHEN password IS NOT NULL
                   THEN COALESCE(activated_at, created_at)
                   ELSE NULL
              END AS account_created_at
       FROM Teachers
       WHERE teacher_id = ?
       FOR UPDATE`,
      [teacherId]
    );
    if (existingTeachers.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Teacher not found.' });
    }

    if (updatePassword) {
      await connection.query(
        `UPDATE Teachers
         SET name = ?, username = ?, email = ?, password = ?, activated_at = COALESCE(activated_at, NOW()),
             activation_code_hash = NULL, activation_expires_at = NULL
         WHERE teacher_id = ?`,
        [cleanName, cleanUsername, cleanEmail, hashedPassword, teacherId]
      );
    } else {
      await connection.query(
        'UPDATE Teachers SET name = ?, username = ?, email = ? WHERE teacher_id = ?',
        [cleanName, cleanUsername, cleanEmail, teacherId]
      );
    }

    await connection.commit();
    res.json({
      success: true,
      message: 'Teacher details updated.',
      teacher: {
        teacher_id: teacherId,
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        account_created_at: updatePassword
          ? new Date()
          : existingTeachers[0].account_created_at
      }
    });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'That teacher email or username is already in use.'
      });
    }
    console.error('Unable to update teacher:', error);
    res.status(500).json({ success: false, message: 'Unable to update teacher right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.deleteTeacher = async (req, res) => {
  const teacherId = Number(req.params.teacherId);
  if (!Number.isSafeInteger(teacherId) || teacherId < 1) {
    return res.status(400).json({ success: false, message: 'A valid teacher ID is required.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [teachers] = await connection.query(
      'SELECT teacher_id FROM Teachers WHERE teacher_id = ? FOR UPDATE',
      [teacherId]
    );
    if (teachers.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Teacher not found.' });
    }

    const [classes] = await connection.query(
      'SELECT class_id, course_id FROM Classes WHERE teacher_id = ? FOR UPDATE',
      [teacherId]
    );
    const courseIds = [...new Set(classes.map((classItem) => classItem.course_id))];
    if (courseIds.length > 0) {
      const placeholders = courseIds.map(() => '?').join(', ');
      await connection.query(
        `SELECT course_id FROM Courses WHERE course_id IN (${placeholders}) FOR UPDATE`,
        courseIds
      );
    }
    await connection.query('DELETE FROM Classes WHERE teacher_id = ?', [teacherId]);

    if (courseIds.length > 0) {
      const placeholders = courseIds.map(() => '?').join(', ');
      const [remainingClasses] = await connection.query(
        `SELECT DISTINCT course_id
         FROM Classes
         WHERE course_id IN (${placeholders})`,
        courseIds
      );
      const coursesStillInUse = new Set(remainingClasses.map((classItem) => classItem.course_id));
      const unusedCourseIds = courseIds.filter((courseId) => !coursesStillInUse.has(courseId));
      if (unusedCourseIds.length > 0) {
        const unusedPlaceholders = unusedCourseIds.map(() => '?').join(', ');
        await connection.query(
          `DELETE FROM Courses WHERE course_id IN (${unusedPlaceholders})`,
          unusedCourseIds
        );
      }
    }
    await connection.query('DELETE FROM Teachers WHERE teacher_id = ?', [teacherId]);
    await connection.commit();

    res.json({
      success: true,
      message: `Teacher deleted with ${classes.length} class${classes.length === 1 ? '' : 'es'} and related attendance data.`,
      deleted_class_count: classes.length
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Unable to delete teacher:', error);
    res.status(500).json({ success: false, message: 'Unable to delete teacher right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.createTeacher = async (req, res) => {
  const { name, username, email } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!cleanName || !cleanUsername || !cleanEmail) {
    return res.status(400).json({ success: false, message: 'Name, username, and email are required.' });
  }
  if (cleanName.length > 100 || cleanUsername.length > 50 || cleanEmail.length > 100) {
    return res.status(400).json({
      success: false,
      message: 'Name and email must be at most 100 characters, and username at most 50 characters.'
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }

  const activation = createActivationCode();
  try {
    const [result] = await db.query(
      `INSERT INTO Teachers
         (name, username, email, password, activation_code_hash, activation_expires_at)
       VALUES (?, ?, ?, NULL, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [cleanName, cleanUsername, cleanEmail, activation.hash]
    );
    try {
      await sendActivationEmail({
        email: cleanEmail,
        name: cleanName,
        username: cleanUsername,
        role: 'teacher',
        activationCode: activation.code
      });
    } catch (emailError) {
      console.error('Unable to email teacher activation code:', emailError.message);
      return res.status(502).json({
        success: false,
        accountCreated: true,
        message: 'Teacher was added, but the activation email could not be sent. Check Gmail settings; the code is shown so you can share it manually.',
        teacher: {
          teacher_id: result.insertId,
          name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
          account_created_at: null,
          activation_code: activation.code
        }
      });
    }
    res.status(201).json({
      success: true,
      message: 'Teacher added. The activation code was emailed; it expires in 7 days.',
      teacher: {
        teacher_id: result.insertId,
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        account_created_at: null,
        activation_code: activation.code
      }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'A teacher with this email or username already exists.' });
    }
    console.error('Unable to register teacher:', error);
    res.status(500).json({ success: false, message: 'Unable to register teacher right now.' });
  }
};

exports.regenerateTeacherActivationCode = async (req, res) => {
  const teacherId = Number(req.params.teacherId);
  if (!Number.isSafeInteger(teacherId) || teacherId < 1) {
    return res.status(400).json({ success: false, message: 'A valid teacher ID is required.' });
  }

  const activation = createActivationCode();
  try {
    const [teachers] = await db.query(
      'SELECT teacher_id, name, username, email FROM Teachers WHERE teacher_id = ? AND password IS NULL',
      [teacherId]
    );
    if (teachers.length === 0) {
      const [existingTeachers] = await db.query('SELECT teacher_id FROM Teachers WHERE teacher_id = ?', [teacherId]);
      if (existingTeachers.length === 0) {
        return res.status(404).json({ success: false, message: 'Teacher not found.' });
      }
      return res.status(409).json({
        success: false,
        message: 'This teacher does not have a pending account to activate.'
      });
    }

    const teacher = teachers[0];
    const [result] = await db.query(
      `UPDATE Teachers
       SET activation_code_hash = ?, activation_expires_at = DATE_ADD(NOW(), INTERVAL 7 DAY)
       WHERE teacher_id = ? AND password IS NULL`,
      [activation.hash, teacherId]
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({
        success: false,
        message: 'This teacher does not have a pending account to activate.'
      });
    }
    try {
      await sendActivationEmail({
        email: teacher.email,
        name: teacher.name,
        username: teacher.username,
        role: 'teacher',
        activationCode: activation.code
      });
    } catch (emailError) {
      console.error('Unable to email teacher activation code:', emailError.message);
      return res.status(502).json({
        success: false,
        activationCodeUpdated: true,
        message: 'The new code was created, but its email could not be sent. Check Gmail settings; the code is shown so you can share it manually.',
        activation_code: activation.code
      });
    }

    res.json({
      success: true,
      message: 'New activation code created and emailed. It expires in 7 days.',
      activation_code: activation.code
    });
  } catch (error) {
    console.error('Unable to create teacher activation code:', error);
    res.status(500).json({ success: false, message: 'Unable to create an activation code right now.' });
  }
};

exports.createStudent = async (req, res) => {
  const {
    name,
    name_myanmar: nameMyanmar,
    student_code: studentCode,
    email,
    username,
    academic_year: academicYear,
    semester
  } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanMyanmarName = typeof nameMyanmar === 'string' ? nameMyanmar.trim() : '';
  const cleanStudentCode = typeof studentCode === 'string'
    ? studentCode.replace(/\s+/g, '').toUpperCase()
    : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const cleanAcademicYear = typeof academicYear === 'string' ? academicYear.trim() : '';
  const cleanSemester = typeof semester === 'string' ? semester.trim() : '';

  if (!cleanName || !cleanMyanmarName || !cleanStudentCode || !cleanEmail || !cleanUsername
      || !cleanAcademicYear || !cleanSemester) {
    return res.status(400).json({
      success: false,
      message: 'Name, Myanmar name, student code, email, username, study year, and semester are required.'
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }
  if (!isValidAcademicPlacement(cleanAcademicYear, cleanSemester)) {
    return res.status(400).json({ success: false, message: 'Choose a valid study year and semester.' });
  }
  let connection;
  try {
    const activation = createActivationCode();
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [studentResult] = await connection.query(
      `INSERT INTO Students
         (student_code, name_myanmar, email, username, academic_year, semester)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [cleanStudentCode, cleanMyanmarName, cleanEmail, cleanUsername, cleanAcademicYear, cleanSemester]
    );
    await connection.query(
      `INSERT INTO StudentAccounts
         (student_id, name, email, password, activation_code_hash, activation_expires_at)
       VALUES (?, ?, ?, NULL, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [studentResult.insertId, cleanName, cleanEmail, activation.hash]
    );
    await connection.commit();
    const student = {
      student_id: studentResult.insertId,
      student_code: cleanStudentCode,
      name: cleanName,
      name_myanmar: cleanMyanmarName,
      email: cleanEmail,
      username: cleanUsername,
      academic_year: cleanAcademicYear,
      semester: cleanSemester,
      account_created_at: null,
      account_student_id: studentResult.insertId,
      activation_code: activation.code
    };
    try {
      await sendActivationEmail({
        email: cleanEmail,
        name: cleanName,
        studentCode: cleanStudentCode,
        role: 'student',
        activationCode: activation.code
      });
    } catch (emailError) {
      console.error('Unable to email student activation code:', emailError.message);
      return res.status(502).json({
        success: false,
        accountCreated: true,
        message: 'Student was added, but the activation email could not be sent. Check Gmail settings; the code is shown so you can share it manually.',
        student
      });
    }

    res.status(201).json({
      success: true,
      message: 'Student added. The activation code was emailed; it expires in 7 days.',
      student
    });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'That student code or email is already registered.'
      });
    }
    console.error('Unable to register student:', error);
    res.status(500).json({ success: false, message: 'Unable to register student right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.regenerateStudentActivationCode = async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    return res.status(400).json({ success: false, message: 'A valid student ID is required.' });
  }

  const activation = createActivationCode();
  try {
    const [students] = await db.query(
      `SELECT accounts.student_id, accounts.name, accounts.email, students.student_code
       FROM StudentAccounts accounts
       JOIN Students students ON students.student_id = accounts.student_id
       WHERE accounts.student_id = ? AND accounts.password IS NULL`,
      [studentId]
    );
    if (students.length === 0) {
      const [existingStudents] = await db.query(
        'SELECT student_id FROM Students WHERE student_id = ?',
        [studentId]
      );
      if (existingStudents.length === 0) {
        return res.status(404).json({ success: false, message: 'Student not found.' });
      }
      return res.status(409).json({
        success: false,
        message: 'This student does not have a pending account to activate.'
      });
    }

    const student = students[0];
    const [result] = await db.query(
      `UPDATE StudentAccounts
       SET activation_code_hash = ?, activation_expires_at = DATE_ADD(NOW(), INTERVAL 7 DAY)
       WHERE student_id = ? AND password IS NULL`,
      [activation.hash, studentId]
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({
        success: false,
        message: 'This student does not have a pending account to activate.'
      });
    }
    try {
      await sendActivationEmail({
        email: student.email,
        name: student.name,
        studentCode: student.student_code,
        role: 'student',
        activationCode: activation.code
      });
    } catch (emailError) {
      console.error('Unable to email student activation code:', emailError.message);
      return res.status(502).json({
        success: false,
        activationCodeUpdated: true,
        message: 'The new code was created, but its email could not be sent. Check Gmail settings; the code is shown so you can share it manually.',
        activation_code: activation.code
      });
    }

    res.json({
      success: true,
      message: 'New activation code created and emailed. It expires in 7 days.',
      activation_code: activation.code
    });
  } catch (error) {
    console.error('Unable to create student activation code:', error);
    res.status(500).json({ success: false, message: 'Unable to create an activation code right now.' });
  }
};

exports.updateStudent = async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    return res.status(400).json({ success: false, message: 'A valid student ID is required.' });
  }

  const {
    name,
    name_myanmar: nameMyanmar,
    student_code: studentCode,
    email,
    username,
    academic_year: academicYear,
    semester,
    password
  } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanMyanmarName = typeof nameMyanmar === 'string' ? nameMyanmar.trim() : '';
  const cleanStudentCode = typeof studentCode === 'string'
    ? studentCode.replace(/\s+/g, '').toUpperCase()
    : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const placementProvided = academicYear !== undefined || semester !== undefined;
  const cleanAcademicYear = typeof academicYear === 'string' ? academicYear.trim() : '';
  const cleanSemester = typeof semester === 'string' ? semester.trim() : '';
  const updatePassword = typeof password === 'string' && password.length > 0;

  if (!cleanName || !cleanMyanmarName || !cleanStudentCode || !cleanEmail || !cleanUsername) {
    return res.status(400).json({
      success: false,
      message: 'Name, Myanmar name, student code, email, and username are required.'
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }
  if (password !== undefined && typeof password !== 'string') {
    return res.status(400).json({ success: false, message: 'Password must be text.' });
  }
  if ((academicYear !== undefined && typeof academicYear !== 'string')
      || (semester !== undefined && typeof semester !== 'string')) {
    return res.status(400).json({ success: false, message: 'Study year and semester must be text.' });
  }
  if (placementProvided && (cleanAcademicYear || cleanSemester)
      && !isValidAcademicPlacement(cleanAcademicYear, cleanSemester)) {
    return res.status(400).json({ success: false, message: 'Choose a valid study year and semester, or leave both unassigned.' });
  }
  if (updatePassword && password.length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [existingStudents] = await connection.query(
      `SELECT students.student_id, students.academic_year, students.semester,
              accounts.student_id AS account_student_id,
              CASE WHEN accounts.password IS NOT NULL
                   THEN COALESCE(accounts.activated_at, accounts.created_at)
                   ELSE NULL
              END AS account_created_at
       FROM Students students
       LEFT JOIN StudentAccounts accounts ON accounts.student_id = students.student_id
       WHERE students.student_id = ?
       FOR UPDATE`,
      [studentId]
    );
    if (existingStudents.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    await connection.query(
      `UPDATE Students
       SET student_code = ?, name_myanmar = ?, email = ?, username = ?,
           academic_year = ?, semester = ?
       WHERE student_id = ?`,
      [
        cleanStudentCode,
        cleanMyanmarName,
        cleanEmail,
        cleanUsername,
        placementProvided
          ? cleanAcademicYear || null
          : existingStudents[0].academic_year,
        placementProvided
          ? cleanSemester || null
          : existingStudents[0].semester,
        studentId
      ]
    );
    const existingAccount = existingStudents[0].account_student_id !== null;
    if (existingAccount) {
      if (updatePassword) {
        await connection.query(
          `UPDATE StudentAccounts
           SET name = ?, email = ?, password = ?, activated_at = COALESCE(activated_at, NOW()),
               activation_code_hash = NULL, activation_expires_at = NULL
           WHERE student_id = ?`,
          [cleanName, cleanEmail, await hashPassword(password), studentId]
        );
      } else {
        await connection.query(
          'UPDATE StudentAccounts SET name = ?, email = ? WHERE student_id = ?',
          [cleanName, cleanEmail, studentId]
        );
      }
    } else if (updatePassword) {
      await connection.query(
        'INSERT INTO StudentAccounts (student_id, name, email, password, activated_at) VALUES (?, ?, ?, ?, NOW())',
        [studentId, cleanName, cleanEmail, await hashPassword(password)]
      );
    }

    await connection.commit();
    res.json({
      success: true,
      message: 'Student details updated.',
      student: {
        student_id: studentId,
        student_code: cleanStudentCode,
        name: cleanName,
        name_myanmar: cleanMyanmarName,
        email: cleanEmail,
        username: cleanUsername,
        academic_year: placementProvided
          ? cleanAcademicYear || null
          : existingStudents[0].academic_year,
        semester: placementProvided
          ? cleanSemester || null
          : existingStudents[0].semester,
        account_created_at: updatePassword
          ? new Date()
          : existingStudents[0].account_created_at
      }
    });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'That student code or email is already in use.'
      });
    }
    console.error('Unable to update student:', error);
    res.status(500).json({ success: false, message: 'Unable to update student right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.promoteStudentCohort = async (req, res) => {
  const { academic_year: academicYear, semester } = req.body || {};
  const next = getNextAcademicPlacement(academicYear, semester);
  if (!next) {
    return res.status(400).json({
      success: false,
      message: 'Choose a valid cohort that has a following semester.'
    });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [students] = await connection.query(
      `SELECT student_id
       FROM Students
       WHERE academic_year = ? AND semester = ?
       FOR UPDATE`,
      [academicYear, semester]
    );
    if (students.length === 0) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: 'No students were found in that year and semester.'
      });
    }

    await connection.query(
      `UPDATE Students
       SET academic_year = ?, semester = ?
       WHERE academic_year = ? AND semester = ?`,
      [next.academic_year, next.semester, academicYear, semester]
    );
    await connection.commit();
    res.json({
      success: true,
      message: `${students.length} student${students.length === 1 ? '' : 's'} moved to ${next.academic_year}, ${next.semester}.`,
      count: students.length,
      student_ids: students.map((student) => student.student_id),
      from: { academic_year: academicYear, semester },
      to: next
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Unable to advance student cohort:', error);
    res.status(500).json({ success: false, message: 'Unable to advance this student cohort right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.setStudentPlacement = async (req, res) => {
  const studentId = Number(req.params.studentId);
  const { academic_year: academicYear, semester } = req.body || {};
  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    return res.status(400).json({ success: false, message: 'A valid student ID is required.' });
  }
  if (!isValidAcademicPlacement(academicYear, semester)) {
    return res.status(400).json({ success: false, message: 'Choose a valid study year and semester.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [students] = await connection.query(
      'SELECT student_id FROM Students WHERE student_id = ? FOR UPDATE',
      [studentId]
    );
    if (students.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    await connection.query(
      'UPDATE Students SET academic_year = ?, semester = ? WHERE student_id = ?',
      [academicYear, semester, studentId]
    );
    await connection.commit();
    res.json({
      success: true,
      message: `Student assigned to ${academicYear}, ${semester}.`,
      student: { student_id: studentId, academic_year: academicYear, semester }
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Unable to set student study placement:', error);
    res.status(500).json({ success: false, message: 'Unable to update the student placement right now.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.deleteStudent = async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    return res.status(400).json({ success: false, message: 'A valid student ID is required.' });
  }

  try {
    const [result] = await db.query('DELETE FROM Students WHERE student_id = ?', [studentId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }
    res.json({ success: true, message: 'Student and related attendance records deleted.' });
  } catch (error) {
    console.error('Unable to delete student:', error);
    res.status(500).json({ success: false, message: 'Unable to delete student right now.' });
  }
};
