const nodemailer = require('nodemailer');

exports.sendActivationEmail = async ({
  email,
  name,
  role,
  activationCode,
  studentCode,
  username
}) => {
  const sender = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  if (!sender || !appPassword) {
    throw new Error('GMAIL_USER and GMAIL_APP_PASSWORD must be configured in server/.env.');
  }

  const accountDetails = role === 'student'
    ? `Student code: ${studentCode}\n`
    : `Username: ${username}\n`;
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: sender, pass: appPassword }
  });

  await transporter.sendMail({
    from: process.env.GMAIL_FROM?.trim() || sender,
    to: email,
    subject: `Activate your ${role} account`,
    text: `Hello ${name},\n\nYour ${role} account has been created. Use the details below to activate it and choose a password:\n\nEmail: ${email}\n${accountDetails}Activation code: ${activationCode}\n\nThis code can be used once and expires in 7 days. In the attendance app, choose ${role} and select "Have an activation code? Activate your account".\n\nIf you were not expecting this email, please contact your school administrator.`
  });
};
