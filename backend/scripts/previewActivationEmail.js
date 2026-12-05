const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildActivationEmail } = require('../utils/activationEmail');

const previewDirectory = path.join(os.tmpdir(), 'attendance-activation-email-preview');
fs.mkdirSync(previewDirectory, { recursive: true });

const previews = [
  {
    fileName: 'student-activation-preview.html',
    details: {
      email: 'student@example.com',
      name: 'Aung Thura Kyaw',
      role: 'student',
      activationCode: '482731',
      studentCode: 'KPTMYK-001253'
    }
  },
  {
    fileName: 'teacher-activation-preview.html',
    details: {
      email: 'teacher@example.com',
      name: 'Teacher Example',
      role: 'teacher',
      activationCode: '739164',
      username: 'teacher.example'
    }
  }
];

previews.forEach(({ fileName, details }) => {
  const { html } = buildActivationEmail(details);
  const filePath = path.join(previewDirectory, fileName);
  fs.writeFileSync(filePath, html, 'utf8');
  console.log(filePath);
});

console.log('Open either HTML file in a browser to preview. No email was sent.');
