const nodemailer = require('nodemailer');

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

exports.buildActivationEmail = ({
  email,
  name,
  role,
  activationCode,
  studentCode,
  username
}) => {
  const isStudent = role === 'student';
  const roleLabel = isStudent ? 'Student' : 'Teacher';
  const accountIdentifierLabel = isStudent ? 'Student code' : 'Username';
  const accountIdentifier = isStudent ? studentCode : username;
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeAccountIdentifier = escapeHtml(accountIdentifier);
  const safeActivationCode = escapeHtml(activationCode);
  const activationCodeLength = String(activationCode ?? '').length;
  const activationCodeFontSize = activationCodeLength > 24 ? 18 : activationCodeLength > 16 ? 22 : 28;
  const activationCodeLetterSpacing = activationCodeLength > 24 ? 2 : activationCodeLength > 16 ? 3 : 5;
  const activationCodeLineHeight = activationCodeFontSize + 8;
  const text = [
    `Hello ${name},`,
    '',
    `Your ${roleLabel.toLowerCase()} account for Polytechnic University (Myeik) Attendance Portal is ready to activate.`,
    'Use these details to set your password:',
    '',
    `Email: ${email}`,
    `${accountIdentifierLabel}: ${accountIdentifier}`,
    `Activation code: ${activationCode}`,
    '',
    'This code can be used once and expires in 7 days.',
    `To activate, open the attendance portal, choose ${roleLabel}, then select "Have an activation code? Activate your account".`,
    '',
    'If you were not expecting this email, please contact your school administrator.'
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>Activate your ${roleLabel.toLowerCase()} account</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#172554;">
    <div style="display:none;font-size:1px;color:#f1f5f9;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">
      Your one-time account activation code is inside. It expires in 7 days.
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;background-color:#1e3a8a;background-image:linear-gradient(135deg,#172554,#1e40af);color:#ffffff;">
                <p style="margin:0 0 8px;font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#bfdbfe;">Polytechnic University (Myeik)</p>
                <h1 style="margin:0;font-size:24px;line-height:31px;font-weight:bold;color:#ffffff;">Activate your ${roleLabel.toLowerCase()} account</h1>
                <p style="margin:10px 0 0;font-size:14px;line-height:21px;color:#dbeafe;">Attendance Portal account setup</p>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 32px 12px;">
                <p style="margin:0 0 12px;font-size:16px;line-height:24px;color:#0f172a;">Hello ${safeName},</p>
                <p style="margin:0;font-size:14px;line-height:22px;color:#475569;">Your ${roleLabel.toLowerCase()} account is ready. Use the details below to activate your account and choose a password.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                  <tr>
                    <td style="padding:16px 18px 8px;font-size:11px;line-height:16px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#64748b;">Sign-in details</td>
                  </tr>
                  <tr>
                    <td style="padding:4px 18px 14px;font-size:14px;line-height:22px;color:#0f172a;">
                      <strong>Email</strong><br>${safeEmail}<br><br>
                      <strong>${accountIdentifierLabel}</strong><br>${safeAccountIdentifier}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:4px 32px 20px;">
                <p style="margin:0 0 9px;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#475569;">Your one-time activation code</p>
                <div style="width:100%;box-sizing:border-box;padding:18px 12px;border:1px dashed #93c5fd;border-radius:12px;background-color:#eff6ff;text-align:center;overflow-wrap:anywhere;">
                  <span style="font-family:Consolas,'Courier New',monospace;font-size:${activationCodeFontSize}px;line-height:${activationCodeLineHeight}px;font-weight:bold;letter-spacing:${activationCodeLetterSpacing}px;color:#1d4ed8;word-break:break-all;">${safeActivationCode}</span>
                </div>
                <p style="margin:10px 0 0;font-size:12px;line-height:18px;color:#64748b;">This code can be used once and expires in <strong>7 days</strong>.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 28px;">
                <p style="margin:0 0 10px;font-size:14px;line-height:21px;font-weight:bold;color:#0f172a;">How to activate</p>
                <ol style="margin:0;padding:0 0 0 20px;font-size:14px;line-height:23px;color:#475569;">
                  <li>Open the attendance portal and choose ${roleLabel}.</li>
                  <li>Select <strong>Have an activation code? Activate your account</strong>.</li>
                  <li>Enter the sign-in details and code above, then create your password.</li>
                </ol>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
                <p style="margin:0;font-size:12px;line-height:19px;color:#64748b;">If you were not expecting this email, please contact your school administrator. For your security, do not share this activation code.</p>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-size:11px;line-height:17px;color:#94a3b8;">Polytechnic University (Myeik) · Attendance Portal</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject: `Activate your ${roleLabel.toLowerCase()} account`,
    text,
    html
  };
};

exports.sendActivationEmail = async (details) => {
  const sender = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  if (!sender || !appPassword) {
    throw new Error('GMAIL_USER and GMAIL_APP_PASSWORD must be configured in server/.env.');
  }

  const message = exports.buildActivationEmail(details);
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: sender, pass: appPassword }
  });

  await transporter.sendMail({
    from: process.env.GMAIL_FROM?.trim() || sender,
    to: details.email,
    ...message
  });
};
