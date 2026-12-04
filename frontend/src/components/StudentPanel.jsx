import React, { useState } from 'react';
import { API_BASE_URL } from '../api';

const DEVICE_ID_STORAGE_PREFIX = 'attendance_device_';
const DEVICE_ID_TTL_MS = 10 * 60 * 1000;

function createSessionDeviceId() {
  if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
    throw new Error('This browser cannot create a temporary attendance ID. Try an updated browser.');
  }

  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getSessionDeviceId(sessionCode) {
  const now = Date.now();
  for (let index = localStorage.length - 1; index >= 0; index -= 1) {
    const key = localStorage.key(index);
    if (!key || !key.startsWith(DEVICE_ID_STORAGE_PREFIX)) continue;

    const storedValue = localStorage.getItem(key);
    if (!storedValue) continue;
    try {
      const record = JSON.parse(storedValue);
      if (!record.deviceId || record.expiresAt <= now) localStorage.removeItem(key);
    } catch {
      localStorage.removeItem(key);
    }
  }

  const storageKey = `${DEVICE_ID_STORAGE_PREFIX}${sessionCode}`;
  const storedValue = localStorage.getItem(storageKey);
  if (storedValue) {
    try {
      const record = JSON.parse(storedValue);
      if (typeof record.deviceId === 'string' && record.expiresAt > now) return record.deviceId;
    } catch {
      localStorage.removeItem(storageKey);
    }
  }

  const deviceId = createSessionDeviceId();
  localStorage.setItem(storageKey, JSON.stringify({
    deviceId,
    expiresAt: now + DEVICE_ID_TTL_MS
  }));
  window.setTimeout(() => {
    const currentValue = localStorage.getItem(storageKey);
    if (!currentValue) return;
    try {
      const record = JSON.parse(currentValue);
      if (record.deviceId === deviceId) localStorage.removeItem(storageKey);
    } catch {
      localStorage.removeItem(storageKey);
    }
  }, DEVICE_ID_TTL_MS);
  return deviceId;
}

export default function StudentPanel({ student }) {
  const [inputCourseCode, setInputCourseCode] = useState('');
  const [inputSessionCode, setInputSessionCode] = useState('');
  const [submitFeedback, setSubmitFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmitAttendance = async (e) => {
    e.preventDefault();
    setSubmitFeedback(null);
    setIsSubmitting(true);
    try {
      const deviceId = getSessionDeviceId(inputSessionCode.trim());
      const res = await fetch(`${API_BASE_URL}/api/student/submit-attendance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${student.token}`
        },
        body: JSON.stringify({
          course_code: inputCourseCode,
          session_code: inputSessionCode,
          device_id: deviceId
        })
      });
      const data = await res.json();
      setSubmitFeedback(data);
    } catch (err) {
      setSubmitFeedback({
        success: false,
        message: err.message || 'Server connection error.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl">
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5 lg:grid lg:grid-cols-[0.85fr_1.15fr]">
        <div className="bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-800 px-5 py-7 text-white sm:px-8 sm:py-9 lg:flex lg:flex-col lg:justify-center lg:px-9 lg:py-12">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-200">Student portal</p>
          <h3 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Hello, {student.name || 'student'}
          </h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-blue-100 sm:text-base">
            Mark your attendance by entering the course and session details shared by your lecturer.
          </p>
        </div>

        <div className="p-5 sm:p-8 lg:p-9">
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50/80 p-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-800" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
                <circle cx="12" cy="8" r="3.25" />
                <path d="M5.5 19c.6-3.1 2.8-4.8 6.5-4.8s5.9 1.7 6.5 4.8" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Signed in as</p>
              <p className="mt-0.5 truncate font-bold text-slate-900">{student.student_code}</p>
            </div>
          </div>

          <div className="mb-5">
            <h4 className="text-lg font-bold text-slate-900">Submit class attendance</h4>
            <p className="mt-1 text-sm leading-5 text-slate-600">
              Check the course code and six-digit session code with your lecturer.
            </p>
          </div>

          <form onSubmit={handleSubmitAttendance} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-slate-700">
              Course code
              <input
                type="text"
                placeholder="e.g. CST-4301"
                autoComplete="off"
                value={inputCourseCode}
                onChange={(e) => setInputCourseCode(e.target.value)}
                className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                required
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-slate-700">
              Session code
              <input
                type="text"
                placeholder="Enter 6 digits"
                autoComplete="one-time-code"
                value={inputSessionCode}
                onChange={(e) => setInputSessionCode(e.target.value)}
                inputMode="numeric"
                maxLength="6"
                pattern="[0-9]{6}"
                className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base tracking-widest text-slate-900 outline-none transition placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                required
              />
              <span className="text-xs font-normal text-slate-500">The code is provided by your lecturer during class.</span>
            </label>
            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-1 min-h-12 rounded-xl bg-blue-700 px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-wait disabled:bg-blue-500"
            >
              {isSubmitting ? 'Submitting attendance...' : 'Submit attendance'}
            </button>
          </form>

          {submitFeedback && (
            <p
              className={`mt-4 rounded-xl px-4 py-3 text-sm font-semibold ${
                submitFeedback.success
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-red-50 text-red-700'
              }`}
              role="status"
              aria-live="polite"
            >
              {submitFeedback.message}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}