import React, { useEffect, useState } from 'react';
import LecturerPanel from './components/LecturerPanel';
import StudentPanel from './components/StudentPanel';
import TeacherProfile from './components/TeacherProfile';
import AdminPanel from './components/AdminPanel';
import { API_BASE_URL } from './api';

const homePathByRole = {
  student: '/student',
  teacher: '/teacher',
  admin: '/admin'
};

function readStoredUser() {
  try {
    const savedUser = JSON.parse(localStorage.getItem('attendance_user'));
    if (savedUser && homePathByRole[savedUser.role]
        && (savedUser.role !== 'student' || typeof savedUser.token === 'string')) {
      return savedUser;
    }

    const savedTeacher = JSON.parse(localStorage.getItem('attendance_teacher'));
    return savedTeacher ? { ...savedTeacher, role: 'teacher' } : null;
  } catch {
    return null;
  }
}

function LoginPage({ onAuthenticated, adminLogin }) {
  const [role, setRole] = useState(adminLogin ? 'admin' : 'student');
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({
    email: '',
    student_code: '',
    activation_code: '',
    password: '',
    confirmPassword: ''
  });
  const [feedback, setFeedback] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const isSignup = mode === 'signup' && (role === 'teacher' || role === 'student');

  useEffect(() => {
    setRole(adminLogin ? 'admin' : 'student');
    setMode('login');
    setFeedback(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [adminLogin]);

  const handleRoleChange = (event) => {
    const nextRole = event.target.value;
    setRole(nextRole);
    setMode('login');
    setFeedback(null);
    setForm((current) => ({ ...current, confirmPassword: '' }));
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFeedback(null);
    if (isSignup && form.password !== form.confirmPassword) {
      setFeedback({ success: false, message: 'Passwords do not match.' });
      return;
    }

    const endpoint = role === 'teacher'
      ? 'lecturer'
      : role === 'student'
        ? 'student'
        : 'admin';
    const action = isSignup ? 'signup' : 'login';
    const requestBody = isSignup && role === 'teacher'
      ? {
        email: form.email,
        activation_code: form.activation_code,
        password: form.password
      }
      : isSignup
        ? {
          email: form.email,
          student_code: form.student_code,
          activation_code: form.activation_code,
          password: form.password
        }
        : {
          email: form.email,
          ...(role === 'student' ? { student_code: form.student_code } : {}),
          password: form.password
        };

    try {
      const response = await fetch(`${API_BASE_URL}/api/${endpoint}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || data.error || 'Unable to sign in.');

      if (isSignup) {
        setMode('login');
        setForm((current) => ({
          ...current,
          activation_code: '',
          password: '',
          confirmPassword: ''
        }));
        setFeedback({
          success: true,
          message: role === 'student'
            ? 'Student account activated. Sign in to continue.'
            : 'Teacher account activated. Sign in to continue.'
        });
        return;
      }

      const account = data[role];
      if (!account) throw new Error('The server returned an invalid account.');
      if ((role === 'admin' || role === 'student') && !data.token) {
        throw new Error(`The server did not return a ${role} session.`);
      }
      onAuthenticated({
        ...account,
        role,
        ...(['admin', 'student'].includes(role) ? { token: data.token } : {})
      });
    } catch (error) {
      setFeedback({ success: false, message: error.message });
    }
  };

  return (
    <section className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h3 className="text-2xl font-bold text-slate-800">
        {isSignup && role === 'student'
          ? 'Activate your account'
          : isSignup ? 'Activate your teacher account' : 'Sign in'}
      </h3>
      <p className="mt-2 text-sm text-slate-600">
        {isSignup && role === 'student'
          ? 'Enter the email and one-time code provided by your school admin, then choose a password.'
          : isSignup
            ? 'Enter your email and the one-time activation code provided by your admin, then choose a password.'
            : 'Use your account details to open your attendance portal.'}
      </p>
      <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3">
        {adminLogin ? (
          <p className="rounded-xl bg-blue-50 px-3 py-2.5 text-sm font-medium text-blue-800">
            Administrator sign in
          </p>
        ) : (
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Role
            <select
              value={role}
              onChange={handleRoleChange}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
            </select>
          </label>
        )}

        <input
          type="email"
          placeholder="Email"
          aria-label="Email"
          autoComplete="email"
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
          required
          className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />

        {role === 'student' && (
          <input
            type="text"
            placeholder="Student Code ( eg. KPTMYK-001253 )"
            aria-label="KPTMYK student code"
            autoComplete="username"
            value={form.student_code}
            onChange={(event) => setForm({ ...form, student_code: event.target.value })}
            required
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        )}

        {isSignup && (
          <input
            type="text"
            placeholder="One-time activation code"
            aria-label={`${role === 'teacher' ? 'Teacher' : 'Student'} one-time activation code`}
            autoComplete="off"
            value={form.activation_code}
            onChange={(event) => setForm({ ...form, activation_code: event.target.value })}
            required
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        )}

        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            placeholder="Password (at least 6 characters)"
            aria-label="Password"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            minLength={isSignup ? 6 : undefined}
            required
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 pr-12 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
              {showPassword
                ? <><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 002.8 2.8" /><path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.1-2.3 3.2" /><path d="M6.2 6.2C3.9 7.7 2.7 10 2.5 12c.5 1.3 2 3.5 4.4 4.9A10.6 10.6 0 0012 19c1.2 0 2.3-.2 3.3-.6" /></>
                : <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></>}
            </svg>
          </button>
        </div>

        {isSignup && (
          <div className="relative">
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="Confirm password"
              aria-label="Confirm password"
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
              minLength={6}
              required
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 pr-12 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((visible) => !visible)}
              aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
              aria-pressed={showConfirmPassword}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
                {showConfirmPassword
                  ? <><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 002.8 2.8" /><path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.1-2.3 3.2" /><path d="M6.2 6.2C3.9 7.7 2.7 10 2.5 12c.5 1.3 2 3.5 4.4 4.9A10.6 10.6 0 0012 19c1.2 0 2.3-.2 3.3-.6" /></>
                  : <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></>}
              </svg>
            </button>
          </div>
        )}

        <button
          type="submit"
          className="mt-1 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
        >
          {isSignup ? 'Activate Account' : 'Log In'}
        </button>
      </form>

      {feedback && (
        <p className={`mt-4 text-sm font-semibold ${feedback.success ? 'text-emerald-700' : 'text-red-600'}`} role="status">
          {feedback.message}
        </p>
      )}

      {(role === 'teacher' || role === 'student') && (
        <button
          type="button"
          onClick={() => {
            setMode(isSignup ? 'login' : 'signup');
            setForm((current) => ({ ...current, confirmPassword: '' }));
            setFeedback(null);
            setShowPassword(false);
            setShowConfirmPassword(false);
          }}
          className="mt-4 text-sm font-medium text-blue-700 underline-offset-2 hover:underline"
        >
          {isSignup
            ? 'Already have an account? Sign in'
            : role === 'student'
              ? 'Have an activation code? Activate your account'
              : 'Have an activation code? Activate your teacher account'}
        </button>
      )}
      {(role === 'student' || role === 'teacher') && (
        <p className="mt-4 text-sm text-slate-500">
          {isSignup
            ? 'No activation code? Contact your school admin.'
            : 'Your school admin must add you and give you an activation code before you can sign in.'}
        </p>
      )}
    </section>
  );
}

export default function App() {
  const [user, setUser] = useState(readStoredUser);
  const [viewRole, setViewRole] = useState(() => readStoredUser()?.role || 'login');
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const expectedView = user?.role || 'login';
    const isAdminLoginPath = !user && currentPath === '/login/admin';
    const expectedPath = user
      ? homePathByRole[expectedView] || '/login'
      : isAdminLoginPath ? '/login/admin' : '/login';
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState(null, '', expectedPath);
      setCurrentPath(expectedPath);
    }

    const handlePopState = () => {
      setViewRole(user?.role || 'login');
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentPath, user]);

  const changeView = (nextView) => {
    setViewRole(nextView);
    const nextPath = homePathByRole[nextView] || '/login';
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setCurrentPath(nextPath);
  };

  const handleAuthenticated = (authenticatedUser) => {
    setUser(authenticatedUser);
    localStorage.setItem('attendance_user', JSON.stringify(authenticatedUser));
    localStorage.removeItem('attendance_teacher');
    changeView(authenticatedUser.role);
  };

  const handleLogout = () => {
    localStorage.removeItem('attendance_user');
    localStorage.removeItem('attendance_teacher');
    setUser(null);
    changeView('login');
  };

  const isStudent = user?.role === 'student';

  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <header className={`rounded-2xl border border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm ${
        isStudent
          ? 'flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5'
          : 'flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between'
      }`}>
        <div className={isStudent ? 'flex min-w-0 items-center gap-3' : ''}>
          {isStudent && (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-700 to-indigo-800 text-white shadow-sm" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-6 w-6">
                <path d="M3 9.5 12 5l9 4.5-9 4.5-9-4.5Z" />
                <path d="M6.5 11.5v4.2c3.4 2.7 7.6 2.7 11 0v-4.2M21 10v5" />
              </svg>
            </div>
          )}
          <div className="min-w-0">
            {isStudent && (
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.12em] text-blue-700">
                Polytechnic University (Myeik)
              </p>
            )}
            <h2 className={`font-bold tracking-tight text-slate-800 ${
              isStudent ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
            }`}>
              {isStudent ? 'Student attendance' : 'Polytechnic University (Myeik) — Attendance Portal'}
            </h2>
            {!isStudent && (
              <p className="mt-1 text-sm text-slate-600">Simple, reliable attendance management for classes.</p>
            )}
          </div>
        </div>
        {user && (
          <div className={`flex items-center gap-3 ${
            isStudent
              ? 'justify-between border-t border-slate-100 pt-3 sm:justify-end sm:border-0 sm:pt-0'
              : 'flex-wrap md:justify-end'
          }`}>
            <span className={`min-w-0 truncate text-sm font-medium ${
              isStudent ? 'text-slate-800' : 'text-slate-700'
            }`}>
              {isStudent ? (
                <>
                  <span className="block truncate font-semibold">{user.name}</span>
                  <span className="block text-xs font-normal text-slate-500">Student account</span>
                </>
              ) : `${user.name} · ${user.role}`}
            </span>
            {user.role === 'teacher'
              ? <TeacherProfile teacher={user} onLogout={handleLogout} />
              : (
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 ${
                    isStudent
                      ? 'bg-slate-100 text-slate-700 hover:bg-red-50 hover:text-red-700 focus-visible:ring-slate-200'
                      : 'bg-slate-700 text-white hover:bg-slate-800 focus-visible:ring-slate-200'
                  }`}
                >
                  {isStudent && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
                      <path d="M10 17l5-5-5-5M15 12H3" />
                      <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
                    </svg>
                  )}
                  {isStudent ? 'Log out' : 'Log Out'}
                </button>
              )}
          </div>
        )}
      </header>

      <main className={isStudent ? 'mt-3 grid gap-6 sm:mt-5' : 'mt-7 grid gap-6'}>
        {viewRole === 'teacher' && user?.role === 'teacher' ? (
          <LecturerPanel teacher={user} />
        ) : viewRole === 'student' && user?.role === 'student' ? (
          <StudentPanel student={user} />
        ) : viewRole === 'admin' && user?.role === 'admin' ? (
          <AdminPanel admin={user} />
        ) : (
          <LoginPage
            onAuthenticated={handleAuthenticated}
            adminLogin={!user && currentPath === '/login/admin'}
          />
        )}
      </main>
    </div>
  );
}
