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
    <div className="mt-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="mb-4 text-2xl font-bold text-slate-800">Submit Class Attendance</h3>
        <form onSubmit={handleSubmitAttendance} className="flex flex-col gap-3">
          <input
            type="text"
            aria-label="Signed-in student code"
            value={student.student_code}
            readOnly
            className="cursor-not-allowed rounded-xl border border-slate-300 bg-slate-100 px-3 py-2.5 text-sm text-slate-700"
          />
          <input
            type="text"
            placeholder="Course code (e.g., CST-4301)"
            value={inputCourseCode}
            onChange={(e) => setInputCourseCode(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            required
          />
          <input
            type="text"
            placeholder="6-Digit Session Code"
            value={inputSessionCode}
            onChange={(e) => setInputSessionCode(e.target.value)}
            inputMode="numeric"
            maxLength="6"
            pattern="[0-9]{6}"
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            required
          />
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-xl bg-blue-700 px-4 py-3 text-base font-bold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:bg-blue-500"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Attendance'}
          </button>
        </form>

        {submitFeedback && (
          <p className={`mt-4 text-sm font-bold ${submitFeedback.success ? 'text-emerald-600' : 'text-red-600'}`}>
            {submitFeedback.message}
          </p>
        )}
      </div>
    </div>
  );
}