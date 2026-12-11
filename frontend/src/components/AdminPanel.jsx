import React, { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../api';

const emptyForm = {
  name: '',
  name_myanmar: '',
  student_code: '',
  email: '',
  username: '',
  academic_year: 'First Year',
  semester: 'Semester I'
};
const emptyTeacherForm = { name: '', username: '', email: '' };

const semestersByYear = {
  'First Year': ['Semester I', 'Semester II'],
  'Second Year': ['Semester III', 'Semester IV'],
  'Third Year': ['Semester V', 'Semester VI'],
  'Fourth Year': ['Semester VII', 'Semester VIII'],
  'Final Year': ['Semester IX']
};
const academicYears = Object.keys(semestersByYear);
const nextPlacementByCohort = {
  'First Year|Semester I': { academic_year: 'First Year', semester: 'Semester II' },
  'First Year|Semester II': { academic_year: 'Second Year', semester: 'Semester III' },
  'Second Year|Semester III': { academic_year: 'Second Year', semester: 'Semester IV' },
  'Second Year|Semester IV': { academic_year: 'Third Year', semester: 'Semester V' },
  'Third Year|Semester V': { academic_year: 'Third Year', semester: 'Semester VI' },
  'Third Year|Semester VI': { academic_year: 'Fourth Year', semester: 'Semester VII' },
  'Fourth Year|Semester VII': { academic_year: 'Fourth Year', semester: 'Semester VIII' },
  'Fourth Year|Semester VIII': { academic_year: 'Final Year', semester: 'Semester IX' }
};

async function fetchStudents(token) {
  const response = await fetch(`${API_BASE_URL}/api/admin/students`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to load students.');
  return data.students;
}

async function fetchTeachers(token) {
  const response = await fetch(`${API_BASE_URL}/api/admin/teachers`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to load teachers.');
  return data.teachers;
}

function AdminPanel({ admin }) {
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [teacherForm, setTeacherForm] = useState(emptyTeacherForm);
  const [editingStudent, setEditingStudent] = useState(null);
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [editForm, setEditForm] = useState(emptyForm);
  const [teacherEditForm, setTeacherEditForm] = useState({ name: '', username: '', email: '', password: '' });
  const [search, setSearch] = useState('');
  const [rosterYear, setRosterYear] = useState('all');
  const [rosterSemester, setRosterSemester] = useState('all');
  const [feedback, setFeedback] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingStudent, setSavingStudent] = useState(false);
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [studentActionId, setStudentActionId] = useState(null);
  const [teacherActionId, setTeacherActionId] = useState(null);
  const [teacherActionType, setTeacherActionType] = useState(null);
  const [promotionCohort, setPromotionCohort] = useState({
    academic_year: 'First Year',
    semester: 'Semester I'
  });
  const [promoting, setPromoting] = useState(false);
  const [repeatPlacement, setRepeatPlacement] = useState({
    student_id: '',
    academic_year: '',
    semester: ''
  });
  const [assigningPlacement, setAssigningPlacement] = useState(false);
  const [showRepeatPlacement, setShowRepeatPlacement] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchStudents(admin.token), fetchTeachers(admin.token)])
      .then(([studentList, teacherList]) => {
        if (active) {
          setStudents(studentList);
          setTeachers(teacherList);
        }
      })
      .catch((error) => {
        if (active) setFeedback({ success: false, message: error.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [admin.token]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students.filter((student) =>
      (rosterYear === 'all' || student.academic_year === rosterYear)
      && (rosterSemester === 'all' || student.semester === rosterSemester)
      && (!query || [student.name, student.name_myanmar, student.student_code, student.email, student.username]
        .some((value) => value?.toLowerCase().includes(query)))
    );
  }, [rosterSemester, rosterYear, search, students]);
  const cohortStudents = useMemo(
    () => students.filter((student) =>
      student.academic_year === promotionCohort.academic_year
      && student.semester === promotionCohort.semester
    ),
    [promotionCohort, students]
  );
  const repeatStudent = students.find(
    (student) => String(student.student_id) === repeatPlacement.student_id
  );
  const nextCohort = nextPlacementByCohort[`${promotionCohort.academic_year}|${promotionCohort.semester}`];
  const activeAccountCount = students.filter((student) => student.account_created_at).length;
  const pendingAccountCount = students.filter(
    (student) => student.account_student_id && !student.account_created_at
  ).length;
  const assignedCohortCount = new Set(
    students
      .filter((student) => student.academic_year && student.semester)
      .map((student) => `${student.academic_year}|${student.semester}`)
  ).size;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSavingStudent(true);
    setFeedback(null);
    setCredentials(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/students`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.token}`
        },
        body: JSON.stringify(form)
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.accountCreated && data.student) {
          setCredentials({ ...data.student, role: 'student' });
          setForm(emptyForm);
          setFeedback({ success: false, message: data.message });
          try {
            setStudents(await fetchStudents(admin.token));
          } catch (error) {
            setFeedback({
              success: false,
              message: `${data.message} Student list refresh failed: ${error.message}`
            });
          }
          return;
        }
        throw new Error(data.message || 'Unable to register student.');
      }

      setCredentials({ ...data.student, role: 'student' });
      setForm(emptyForm);
      setFeedback({ success: true, message: data.message });
      try {
        setStudents(await fetchStudents(admin.token));
      } catch (error) {
        setFeedback({
          success: true,
          message: `Student registered, but the roster could not be refreshed: ${error.message}`
        });
      }
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setSavingStudent(false);
    }
  };

  const handleTeacherSubmit = async (event) => {
    event.preventDefault();
    setSavingTeacher(true);
    setFeedback(null);
    setCredentials(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/teachers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.token}`
        },
        body: JSON.stringify(teacherForm)
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.accountCreated && data.teacher) {
          setCredentials({ ...data.teacher, role: 'teacher' });
          setTeacherForm(emptyTeacherForm);
          setFeedback({ success: false, message: data.message });
          try {
            setTeachers(await fetchTeachers(admin.token));
          } catch (error) {
            setFeedback({
              success: false,
              message: `${data.message} Teacher list refresh failed: ${error.message}`
            });
          }
          return;
        }
        throw new Error(data.message || 'Unable to register teacher.');
      }

      setCredentials({ ...data.teacher, role: 'teacher' });
      setTeacherForm(emptyTeacherForm);
      setFeedback({ success: true, message: data.message });
      try {
        setTeachers(await fetchTeachers(admin.token));
      } catch (error) {
        setFeedback({
          success: true,
          message: `Teacher registered, but the roster could not be refreshed: ${error.message}`
        });
      }
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setSavingTeacher(false);
    }
  };

  const startEditingTeacher = (teacher) => {
    setEditingTeacher(teacher);
    setTeacherEditForm({
      name: teacher.name || '',
      username: teacher.username || '',
      email: teacher.email || '',
      password: ''
    });
    setFeedback(null);
  };

  const handleUpdateTeacher = async (event) => {
    event.preventDefault();
    setTeacherActionId(editingTeacher.teacher_id);
    setTeacherActionType('edit');
    setFeedback(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/teachers/${editingTeacher.teacher_id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.token}`
        },
        body: JSON.stringify(teacherEditForm)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update teacher.');

      setTeachers((current) => current.map((teacher) =>
        teacher.teacher_id === data.teacher.teacher_id
          ? { ...teacher, ...data.teacher }
          : teacher
      ));
      setEditingTeacher(null);
      setTeacherEditForm({ name: '', username: '', email: '', password: '' });
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setTeacherActionId(null);
      setTeacherActionType(null);
    }
  };

  const handleDeleteTeacher = async (teacher) => {
    const confirmed = window.confirm(
      `Delete ${teacher.name} (${teacher.email})? This permanently deletes their classes, enrollments, attendance sessions, and related attendance records.`
    );
    if (!confirmed) return;

    setTeacherActionId(teacher.teacher_id);
    setTeacherActionType('delete');
    setFeedback(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/teachers/${teacher.teacher_id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${admin.token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to delete teacher.');

      setTeachers((current) => current.filter((item) => item.teacher_id !== teacher.teacher_id));
      if (editingTeacher?.teacher_id === teacher.teacher_id) setEditingTeacher(null);
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setTeacherActionId(null);
      setTeacherActionType(null);
    }
  };

  const handleRegenerateTeacherActivationCode = async (teacher) => {
    setTeacherActionId(teacher.teacher_id);
    setTeacherActionType('code');
    setFeedback(null);
    setCredentials(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/admin/teachers/${teacher.teacher_id}/activation-code`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${admin.token}` }
        }
      );
      const data = await response.json();
      if (!response.ok) {
        if (data.activationCodeUpdated && data.activation_code) {
          setCredentials({
            role: 'teacher',
            username: teacher.username,
            email: teacher.email,
            activation_code: data.activation_code
          });
          setFeedback({ success: false, message: data.message });
          return;
        }
        throw new Error(data.message || 'Unable to create an activation code.');
      }
      setCredentials({
        role: 'teacher',
        username: teacher.username,
        email: teacher.email,
        activation_code: data.activation_code
      });
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setTeacherActionId(null);
      setTeacherActionType(null);
    }
  };

  const handleRegenerateActivationCode = async (student) => {
    setStudentActionId(student.student_id);
    setFeedback(null);
    setCredentials(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/admin/students/${student.student_id}/activation-code`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${admin.token}` }
        }
      );
      const data = await response.json();
      if (!response.ok) {
        if (data.activationCodeUpdated && data.activation_code) {
          setCredentials({
            role: 'student',
            student_code: student.student_code,
            email: student.email,
            activation_code: data.activation_code
          });
          setFeedback({ success: false, message: data.message });
          return;
        }
        throw new Error(data.message || 'Unable to create an activation code.');
      }
      setCredentials({
        role: 'student',
        student_code: student.student_code,
        email: student.email,
        activation_code: data.activation_code
      });
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setStudentActionId(null);
    }
  };

  const startEditing = (student) => {
    setEditingStudent(student);
    setEditForm({
      name: student.name || '',
      name_myanmar: student.name_myanmar || '',
      student_code: student.student_code || '',
      email: student.email || '',
      username: student.username || '',
      academic_year: student.academic_year || '',
      semester: student.semester || '',
      password: ''
    });
    setFeedback(null);
  };

  const handleUpdate = async (event) => {
    event.preventDefault();
    setStudentActionId(editingStudent.student_id);
    setFeedback(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/students/${editingStudent.student_id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.token}`
        },
        body: JSON.stringify(editForm)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update student.');

      setStudents((current) => current.map((student) =>
        student.student_id === data.student.student_id
          ? { ...student, ...data.student }
          : student
      ));
      setEditingStudent(null);
      setEditForm({ ...emptyForm, password: '' });
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setStudentActionId(null);
    }
  };

  const handleDelete = async (student) => {
    const confirmed = window.confirm(
      `Delete ${student.name || student.name_myanmar} (${student.student_code})? This also permanently deletes their enrollments and attendance records.`
    );
    if (!confirmed) return;

    setStudentActionId(student.student_id);
    setFeedback(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/students/${student.student_id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${admin.token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to delete student.');

      setStudents((current) => current.filter((item) => item.student_id !== student.student_id));
      if (editingStudent?.student_id === student.student_id) setEditingStudent(null);
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setStudentActionId(null);
    }
  };

  const handlePromoteCohort = async () => {
    if (!nextCohort || cohortStudents.length === 0) return;
    const confirmed = window.confirm(
      `Move all ${cohortStudents.length} students in ${promotionCohort.academic_year}, ${promotionCohort.semester} to ${nextCohort.academic_year}, ${nextCohort.semester}?`
    );
    if (!confirmed) return;

    setPromoting(true);
    setFeedback(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/students/cohort/promotion`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${admin.token}`
        },
        body: JSON.stringify(promotionCohort)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to advance this student cohort.');

      const promotedIds = new Set(data.student_ids);
      setStudents((current) => current.map((student) =>
        promotedIds.has(student.student_id)
          ? { ...student, ...data.to }
          : student
      ));
      if (editingStudent && promotedIds.has(editingStudent.student_id)) {
        setEditingStudent((current) => ({ ...current, ...data.to }));
        setEditForm((current) => ({ ...current, ...data.to }));
      }
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setPromoting(false);
    }
  };

  const handleAssignRepeatPlacement = async (event) => {
    event.preventDefault();
    if (!repeatStudent
        || !semestersByYear[repeatPlacement.academic_year]?.includes(repeatPlacement.semester)) {
      setFeedback({ success: false, message: 'Choose a student, study year, and valid semester.' });
      return;
    }

    const target = `${repeatPlacement.academic_year}, ${repeatPlacement.semester}`;
    const current = repeatStudent.academic_year && repeatStudent.semester
      ? `${repeatStudent.academic_year}, ${repeatStudent.semester}`
      : 'unassigned';
    const confirmed = window.confirm(
      `Assign ${repeatStudent.name || repeatStudent.name_myanmar} to repeat ${target}? Their current placement is ${current}. Existing attendance records will remain unchanged.`
    );
    if (!confirmed) return;

    setAssigningPlacement(true);
    setFeedback(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/admin/students/${repeatStudent.student_id}/placement`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${admin.token}`
          },
          body: JSON.stringify({
            academic_year: repeatPlacement.academic_year,
            semester: repeatPlacement.semester
          })
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update the student placement.');

      setStudents((currentStudents) => currentStudents.map((student) =>
        student.student_id === repeatStudent.student_id
          ? { ...student, ...data.student }
          : student
      ));
      setRepeatPlacement({ student_id: '', academic_year: '', semester: '' });
      setShowRepeatPlacement(false);
      setFeedback({ success: true, message: data.message });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    } finally {
      setAssigningPlacement(false);
    }
  };

  const inputClass = 'w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

  return (
    <section className="grid w-full gap-6 lg:gap-8">
      <header className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-6 text-white shadow-xl shadow-blue-950/10 sm:p-8">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-blue-200">Administration</p>
            <h3 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Student and teacher management</h3>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">
              Welcome back, {admin.name}. Manage student records, teacher access, and academic progress from one place.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm font-bold text-blue-900">
              {(admin.name || 'A').trim().charAt(0).toUpperCase()}
            </span>
            <div>
              <p className="text-xs text-blue-200">Signed in as</p>
              <p className="text-sm font-semibold">{admin.name}</p>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/10 p-4">
            <p className="text-sm text-blue-100">Total students</p>
            <p className="mt-2 text-3xl font-bold">{students.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 p-4">
            <p className="text-sm text-blue-100">Accounts active</p>
            <p className="mt-2 text-3xl font-bold">{activeAccountCount}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 p-4">
            <p className="text-sm text-blue-100">Awaiting activation</p>
            <p className="mt-2 text-3xl font-bold">{pendingAccountCount}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 p-4">
            <p className="text-sm text-blue-100">Active cohorts</p>
            <p className="mt-2 text-3xl font-bold">{assignedCohortCount}</p>
          </div>
        </div>
      </header>

      {feedback && (
        <p className={`rounded-2xl border px-5 py-4 text-sm font-semibold shadow-sm ${feedback.success ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`} role="status">
          {feedback.message}
        </p>
      )}

      <div className="grid items-stretch gap-6 xl:grid-cols-2">
        <section className="flex h-full flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
          <div className="mb-6 flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-lg font-bold text-emerald-700">+</span>
            <div>
              <h4 className="text-xl font-bold text-slate-900">Add a teacher</h4>
              <p className="mt-1 text-sm leading-5 text-slate-500">Create a teacher account and give them a one-time activation code.</p>
            </div>
          </div>
          <form onSubmit={handleTeacherSubmit} className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Teacher name
              <input
                className={inputClass}
                value={teacherForm.name}
                onChange={(event) => setTeacherForm({ ...teacherForm, name: event.target.value })}
                required
                maxLength={100}
                autoComplete="name"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Username
              <input
                className={inputClass}
                value={teacherForm.username}
                onChange={(event) => setTeacherForm({ ...teacherForm, username: event.target.value })}
                required
                maxLength={50}
                autoComplete="username"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2">
              Email (login)
              <input
                className={inputClass}
                type="email"
                value={teacherForm.email}
                onChange={(event) => setTeacherForm({ ...teacherForm, email: event.target.value })}
                required
                autoComplete="email"
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingTeacher}
                className="w-full rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
              >
                {savingTeacher ? 'Adding…' : 'Add teacher'}
              </button>
            </div>
          </form>
        </section>

        <section className="flex h-full flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
          <div className="mb-6 flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-lg font-bold text-blue-700">+</span>
            <div>
              <h4 className="text-xl font-bold text-slate-900">Add a student</h4>
              <p className="mt-1 text-sm leading-5 text-slate-500">Create a roster entry and give the student a one-time activation code.</p>
            </div>
          </div>
        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Student name
            <input className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required autoComplete="name" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Myanmar name
            <input className={inputClass} value={form.name_myanmar} onChange={(event) => setForm({ ...form, name_myanmar: event.target.value })} required />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Student code
            <input className={inputClass} value={form.student_code} onChange={(event) => setForm({ ...form, student_code: event.target.value })} required autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Email (login)
            <input className={inputClass} type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required autoComplete="email" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Username
            <input className={inputClass} value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} required autoComplete="username" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Study year
            <select
              className={inputClass}
              value={form.academic_year}
              onChange={(event) => setForm({
                ...form,
                academic_year: event.target.value,
                semester: semestersByYear[event.target.value][0]
              })}
              required
            >
              {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Semester
            <select
              className={inputClass}
              value={form.semester}
              onChange={(event) => setForm({ ...form, semester: event.target.value })}
              required
            >
              {semestersByYear[form.academic_year].map((semester) => (
                <option key={semester} value={semester}>{semester}</option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={savingStudent || promoting} className="w-full rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
              {savingStudent ? 'Adding…' : 'Add student'}
            </button>
          </div>
        </form>

        </section>

        <section className="flex h-full flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 xl:col-span-2">
          <div className="mb-6 flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-lg font-bold text-violet-700">↗</span>
            <div>
              <h4 className="text-xl font-bold text-slate-900">Advance a cohort</h4>
              <p className="mt-1 text-sm leading-5 text-slate-500">Move everyone in a selected year and semester forward together.</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Current study year
              <select
                className={inputClass}
                value={promotionCohort.academic_year}
                onChange={(event) => {
                  const year = event.target.value;
                  setPromotionCohort({ academic_year: year, semester: semestersByYear[year][0] });
                }}
              >
                {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Current semester
              <select
                className={inputClass}
                value={promotionCohort.semester}
                onChange={(event) => setPromotionCohort({ ...promotionCohort, semester: event.target.value })}
              >
                {semestersByYear[promotionCohort.academic_year].map((semester) => (
                  <option key={semester} value={semester}>{semester}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-5 rounded-2xl bg-slate-50 p-4">
            <p className="text-sm text-slate-700">
              <strong className="text-lg text-slate-950">{cohortStudents.length}</strong> matching student{cohortStudents.length === 1 ? '' : 's'}
              {nextCohort && <> <span className="text-slate-400">→</span> Next: {nextCohort.academic_year}, {nextCohort.semester}</>}
              {!nextCohort && ' · Final semester'}
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              {cohortStudents.length
                ? `Matching codes: ${cohortStudents.slice(0, 8).map((student) => student.student_code).join(', ')}${cohortStudents.length > 8 ? `, and ${cohortStudents.length - 8} more` : ''}`
                : 'No students currently match this cohort.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handlePromoteCohort}
            disabled={promoting || savingStudent || savingTeacher || studentActionId !== null || cohortStudents.length === 0 || !nextCohort}
            className="mt-4 w-full rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {promoting ? 'Advancing cohort…' : 'Advance all matching students'}
          </button>
          <p className="mt-3 text-xs leading-5 text-slate-500">Past class and attendance records remain unchanged.</p>
          <button
            type="button"
            onClick={() => setShowRepeatPlacement(true)}
            disabled={students.length === 0 || promoting || assigningPlacement}
            className="mt-5 w-full rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Set an individual repeat semester
          </button>
        </section>
      </div>

      {showRepeatPlacement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !assigningPlacement) {
              setShowRepeatPlacement(false);
            }
          }}
        >
          <section
            className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-labelledby="repeat-placement-title"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Individual placement</p>
                <h4 id="repeat-placement-title" className="mt-2 text-2xl font-bold text-slate-900">
                  Set a repeat semester
                </h4>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  If a student needs to retake an exam, assign them to the semester they need to repeat. Other students will not move.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRepeatPlacement(false)}
                disabled={assigningPlacement}
                aria-label="Close repeat semester dialog"
                className="rounded-xl px-3 py-2 text-xl text-slate-500 transition hover:bg-slate-100 disabled:opacity-50"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleAssignRepeatPlacement} className="mt-6 grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2">
                Student
                <select
                  className={inputClass}
                  value={repeatPlacement.student_id}
                  onChange={(event) => {
                    const student = students.find(
                      (item) => String(item.student_id) === event.target.value
                    );
                    setRepeatPlacement({
                      student_id: event.target.value,
                      academic_year: student?.academic_year || '',
                      semester: student?.semester || ''
                    });
                  }}
                  required
                >
                  <option value="">Choose a student</option>
                  {students.map((student) => (
                    <option key={student.student_id} value={student.student_id}>
                      {student.student_code} — {student.name || student.name_myanmar}
                      {student.academic_year && student.semester
                        ? ` · ${student.academic_year}, ${student.semester}`
                        : ' · Unassigned'}
                    </option>
                  ))}
                </select>
              </label>
              {repeatStudent && (
                <p className="text-xs text-slate-500 sm:col-span-2">
                  Current placement: {repeatStudent.academic_year && repeatStudent.semester
                    ? `${repeatStudent.academic_year}, ${repeatStudent.semester}`
                    : 'Unassigned'}
                </p>
              )}
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                Study year to repeat
                <select
                  className={inputClass}
                  value={repeatPlacement.academic_year}
                  onChange={(event) => {
                    const year = event.target.value;
                    setRepeatPlacement({
                      ...repeatPlacement,
                      academic_year: year,
                      semester: semestersByYear[year]?.[0] || ''
                    });
                  }}
                  disabled={!repeatPlacement.student_id}
                  required
                >
                  <option value="">Choose a year</option>
                  {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                Semester to repeat
                <select
                  className={inputClass}
                  value={repeatPlacement.semester}
                  onChange={(event) => setRepeatPlacement({
                    ...repeatPlacement,
                    semester: event.target.value
                  })}
                  disabled={!repeatPlacement.academic_year}
                  required
                >
                  <option value="">Choose a semester</option>
                  {(semestersByYear[repeatPlacement.academic_year] || []).map((semester) => (
                    <option key={semester} value={semester}>{semester}</option>
                  ))}
                </select>
              </label>
              <div className="flex justify-end gap-3 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowRepeatPlacement(false)}
                  disabled={assigningPlacement}
                  className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    assigningPlacement || promoting || savingStudent || savingTeacher || studentActionId !== null
                    || !repeatStudent
                    || !semestersByYear[repeatPlacement.academic_year]?.includes(repeatPlacement.semester)
                  }
                  className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {assigningPlacement ? 'Saving…' : 'Assign repeat semester'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-6 py-6 sm:px-7">
          <h4 className="text-xl font-bold text-slate-900">Teacher list</h4>
          <p className="mt-1 text-sm text-slate-600">View teacher usernames and account activation status.</p>
        </div>
        {teachers.length === 0 ? (
          <p className="px-6 py-5 text-sm text-slate-500 sm:px-7">No teachers have been added yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3 sm:px-7">Teacher</th>
                  <th className="px-6 py-3">Username</th>
                  <th className="px-6 py-3">Account status</th>
                  <th className="px-6 py-3 text-right sm:px-7">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.map((teacher) => (
                  <tr key={teacher.teacher_id}>
                    <td className="px-6 py-4 sm:px-7">
                      <p className="font-semibold text-slate-900">{teacher.name}</p>
                      <p className="text-slate-500">{teacher.email}</p>
                    </td>
                    <td className="px-6 py-4 text-slate-700">{teacher.username}</td>
                    <td className="px-6 py-4">
                      <span className={teacher.account_created_at
                        ? 'rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700'
                        : 'rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700'}
                      >
                        {teacher.account_created_at ? 'Activated' : 'Awaiting activation'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right sm:px-7">
                      <div className="flex flex-wrap justify-end gap-x-3 gap-y-2">
                        {!teacher.account_created_at && (
                          <button
                            type="button"
                            onClick={() => handleRegenerateTeacherActivationCode(teacher)}
                            disabled={teacherActionId === teacher.teacher_id}
                            className="font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-50"
                          >
                            {teacherActionId === teacher.teacher_id && teacherActionType === 'code'
                              ? 'Sending…'
                              : 'New activation code'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditingTeacher(teacher)}
                          disabled={teacherActionId !== null}
                          className="font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTeacher(teacher)}
                          disabled={teacherActionId !== null}
                          className="font-semibold text-red-700 hover:text-red-900 disabled:opacity-50"
                        >
                          {teacherActionId === teacher.teacher_id && teacherActionType === 'delete'
                            ? 'Deleting…'
                            : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && teacherActionId !== editingTeacher.teacher_id) {
              setEditingTeacher(null);
            }
          }}
        >
          <section
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-teacher-title"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h4 id="edit-teacher-title" className="text-xl font-bold text-slate-900">
                  Edit {editingTeacher.name}
                </h4>
                <p className="mt-1 text-sm text-slate-600">
                  Leave the password blank to keep it unchanged.
                  {!editingTeacher.account_created_at && ' Setting a password activates this teacher account.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                disabled={teacherActionId === editingTeacher.teacher_id}
                aria-label="Close edit teacher dialog"
                className="rounded-lg px-2 py-1 text-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleUpdateTeacher} className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                Teacher name
                <input
                  className={inputClass}
                  value={teacherEditForm.name}
                  onChange={(event) => setTeacherEditForm({ ...teacherEditForm, name: event.target.value })}
                  maxLength={100}
                  required
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                Username
                <input
                  className={inputClass}
                  value={teacherEditForm.username}
                  onChange={(event) => setTeacherEditForm({ ...teacherEditForm, username: event.target.value })}
                  maxLength={50}
                  required
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2">
                Email (login)
                <input
                  className={inputClass}
                  type="email"
                  value={teacherEditForm.email}
                  onChange={(event) => setTeacherEditForm({ ...teacherEditForm, email: event.target.value })}
                  required
                  autoComplete="email"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2">
                {editingTeacher.account_created_at ? 'New password (optional)' : 'Password to activate account (optional)'}
                <input
                  className={inputClass}
                  type="password"
                  value={teacherEditForm.password}
                  onChange={(event) => setTeacherEditForm({ ...teacherEditForm, password: event.target.value })}
                  minLength={teacherEditForm.password ? 6 : undefined}
                  autoComplete="new-password"
                />
              </label>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  type="submit"
                  disabled={teacherActionId === editingTeacher.teacher_id}
                  className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
                >
                  {teacherActionId === editingTeacher.teacher_id && teacherActionType === 'edit'
                    ? 'Saving…'
                    : 'Save changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTeacher(null)}
                  disabled={teacherActionId === editingTeacher.teacher_id}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {credentials && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setCredentials(null);
          }}
        >
          <section
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-activation-title"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Account access</p>
                <h4 id="account-activation-title" className="mt-2 text-2xl font-bold text-slate-900">
                  {credentials.role === 'teacher' ? 'Teacher activation' : 'Student activation'}
                </h4>
                <p className="mt-1 text-sm text-slate-600">
                  Share these details privately with the {credentials.role === 'teacher' ? 'teacher' : 'student'}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCredentials(null)}
                aria-label="Close activation details"
                className="rounded-xl px-3 py-2 text-xl text-slate-500 transition hover:bg-slate-100"
              >
                ×
              </button>
            </div>
            <div className="mt-6 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
              <p><span className="text-emerald-800">Email:</span> <strong>{credentials.email}</strong></p>
              {credentials.username && (
                <p><span className="text-emerald-800">Username:</span> <strong>{credentials.username}</strong></p>
              )}
              {credentials.student_code && (
                <p><span className="text-emerald-800">Student code:</span> <strong>{credentials.student_code}</strong></p>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-emerald-800">One-time activation code</p>
                <p className="mt-2 w-full max-w-full overflow-hidden break-all rounded-xl bg-white px-4 py-3 text-center font-mono text-sm font-bold leading-6 tracking-wider sm:text-base">
                  {credentials.activation_code}
                </p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">
              The code can be used once and expires in 7 days. The {credentials.role === 'teacher' ? 'teacher' : 'student'} will choose their own password when activating the account.
            </p>
            <button
              type="button"
              onClick={() => setCredentials(null)}
              className="mt-6 w-full rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Done
            </button>
          </section>
        </div>
      )}

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="px-6 pt-6 sm:px-7 sm:pt-7">
            <h4 className="text-xl font-bold text-slate-900">Student roster</h4>
            <p className="mt-1 text-sm text-slate-600">
              Showing {filteredStudents.length} of {students.length} students. Search by name, code, email, or username.
            </p>
          </div>
          <div className="grid gap-3 px-6 sm:grid-cols-3 sm:px-7">
            <input
              className={inputClass}
              type="search"
              placeholder="Search students"
              aria-label="Search students"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <select
              className={inputClass}
              aria-label="Filter by study year"
              value={rosterYear}
              onChange={(event) => {
                const year = event.target.value;
                setRosterYear(year);
                if (rosterSemester !== 'all'
                    && year !== 'all'
                    && !semestersByYear[year].includes(rosterSemester)) {
                  setRosterSemester('all');
                }
              }}
            >
              <option value="all">All study years</option>
              {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
            <select
              className={inputClass}
              aria-label="Filter by semester"
              value={rosterSemester}
              onChange={(event) => setRosterSemester(event.target.value)}
            >
              <option value="all">All semesters</option>
              {(rosterYear === 'all'
                ? [...new Set(Object.values(semestersByYear).flat())]
                : semestersByYear[rosterYear]
              ).map((semester) => <option key={semester} value={semester}>{semester}</option>)}
            </select>
          </div>
        </div>
        {editingStudent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && studentActionId !== editingStudent.student_id) {
                setEditingStudent(null);
              }
            }}
          >
            <section
              className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-student-title"
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h5 id="edit-student-title" className="text-xl font-bold text-slate-800">
                    Edit {editingStudent.name || editingStudent.student_code}
                  </h5>
                  <p className="mt-1 text-sm text-slate-600">
                    Leave the password blank to keep it unchanged.
                    {!editingStudent.account_created_at && ' Set a password to create their login account.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  disabled={studentActionId === editingStudent.student_id}
                  aria-label="Close edit student dialog"
                  className="rounded-lg px-2 py-1 text-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                >
                  ×
                </button>
              </div>
              <form onSubmit={handleUpdate} className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Student name
                  <input className={inputClass} value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} required autoComplete="name" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Myanmar name
                  <input className={inputClass} value={editForm.name_myanmar} onChange={(event) => setEditForm({ ...editForm, name_myanmar: event.target.value })} required />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Student code
                  <input className={inputClass} value={editForm.student_code} onChange={(event) => setEditForm({ ...editForm, student_code: event.target.value })} required />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Email (login)
                  <input className={inputClass} type="email" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} required autoComplete="email" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Username
                  <input className={inputClass} value={editForm.username} onChange={(event) => setEditForm({ ...editForm, username: event.target.value })} required autoComplete="username" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Study year
                  <select
                    className={inputClass}
                    value={editForm.academic_year || ''}
                    onChange={(event) => {
                      const year = event.target.value;
                      setEditForm({
                        ...editForm,
                        academic_year: year,
                        semester: semestersByYear[year]?.includes(editForm.semester)
                          ? editForm.semester
                          : ''
                      });
                    }}
                  >
                    <option value="">Unassigned</option>
                    {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  Semester
                  <select
                    className={inputClass}
                    value={editForm.semester || ''}
                    onChange={(event) => setEditForm({ ...editForm, semester: event.target.value })}
                    disabled={!editForm.academic_year}
                  >
                    <option value="">Unassigned</option>
                    {(semestersByYear[editForm.academic_year] || []).map((semester) => (
                      <option key={semester} value={semester}>{semester}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                  {editingStudent.account_created_at ? 'New password (optional)' : 'Password to create login (optional)'}
                  <input className={inputClass} type="password" value={editForm.password} onChange={(event) => setEditForm({ ...editForm, password: event.target.value })} minLength={editForm.password ? 6 : undefined} autoComplete="new-password" />
                </label>
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <button type="submit" disabled={studentActionId === editingStudent.student_id} className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60">
                    {studentActionId === editingStudent.student_id ? 'Saving…' : 'Save changes'}
                  </button>
                  <button type="button" onClick={() => setEditingStudent(null)} disabled={studentActionId === editingStudent.student_id} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50">
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {loading ? (
          <p className="mt-5 text-sm text-slate-600">Loading students…</p>
        ) : students.length === 0 ? (
          <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No students registered yet.</p>
        ) : filteredStudents.length === 0 ? (
          <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No students match that search.</p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="px-3 py-3 font-semibold">Student</th>
                  <th className="px-3 py-3 font-semibold">Code</th>
                  <th className="px-3 py-3 font-semibold">Study year</th>
                  <th className="px-3 py-3 font-semibold">Semester</th>
                  <th className="px-3 py-3 font-semibold">Email</th>
                  <th className="px-3 py-3 font-semibold">Username</th>
                  <th className="px-3 py-3 font-semibold">Login access</th>
                  <th className="px-3 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => (
                  <tr key={student.student_id} className="border-b border-slate-100 text-slate-700">
                    <td className="px-3 py-3">
                      <p className="font-medium">{student.name || student.name_myanmar}</p>
                      {student.name && <p className="text-xs text-slate-500">{student.name_myanmar}</p>}
                    </td>
                    <td className="px-3 py-3">{student.student_code}</td>
                    <td className="px-3 py-3">{student.academic_year || 'Unassigned'}</td>
                    <td className="px-3 py-3">{student.semester || 'Unassigned'}</td>
                    <td className="px-3 py-3">{student.email}</td>
                    <td className="px-3 py-3">{student.username}</td>
                    <td className="px-3 py-3">
                      {student.account_created_at
                        ? <span className="font-medium text-emerald-700">Ready</span>
                        : student.account_student_id
                          ? <span className="font-medium text-amber-700">Pending activation</span>
                          : <span className="font-medium text-slate-500">No account</span>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex gap-3">
                        {!student.account_created_at && student.account_student_id && (
                          <button
                            type="button"
                            onClick={() => handleRegenerateActivationCode(student)}
                            disabled={studentActionId !== null || promoting}
                            className="font-semibold text-blue-700 underline-offset-2 hover:underline disabled:opacity-50"
                          >
                            New code
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditing(student)}
                          disabled={studentActionId !== null || promoting}
                          className="font-semibold text-blue-700 underline-offset-2 hover:underline disabled:opacity-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(student)}
                          disabled={studentActionId !== null || promoting}
                          className="font-semibold text-red-700 underline-offset-2 hover:underline disabled:opacity-50"
                        >
                          {studentActionId === student.student_id ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

export default AdminPanel;
