// backend/src/services/templates.js
// ---------------------------------------------------------------------------
// HTML email templates for the VOLTIX Internship platform.
// ---------------------------------------------------------------------------

export function acceptanceEmail({ fullName, trackName, email, temporaryPassword, platformUrl }) {
  const safeName = escapeHtml(fullName || 'Applicant');
  const safeTrack = escapeHtml(trackName || 'the selected track');
  const safeEmail = escapeHtml(email);
  const safePassword = escapeHtml(temporaryPassword);
  const safeUrl = escapeHtml(platformUrl || '#');
  const platformHref = platformUrl || '#';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Congratulations! You've Been Accepted into the VOLTIX Internship Program</title>
</head>
<body style="margin:0;padding:0;background-color:#0a0a0a;font-family:'Inter','Segoe UI',Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0a0a0a;padding:40px 0;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#141414;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">

        <!-- Header -->
        <tr>
          <td style="padding:40px 40px 32px;text-align:center;background:linear-gradient(180deg,rgba(99,102,241,0.12) 0%,rgba(20,20,20,0) 100%);">
            <img src="https://voltix-eg.vercel.app/assets/logo.png" alt="VOLTIX logo" width="48" height="48" style="display:block;margin:0 auto 16px;border-radius:12px;">
            <h1 style="margin:0;font-size:24px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">VOLTIX</h1>
            <p style="margin:4px 0 0;font-size:13px;color:#9ca3af;letter-spacing:0.05em;text-transform:uppercase;">Internship Program</p>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:0 40px 40px;">
            <p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#e5e7eb;">Hello <strong style="color:#ffffff;">${safeName}</strong>,</p>

            <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#e5e7eb;">
              Congratulations! We are pleased to inform you that you have been <strong style="color:#6366f1;">accepted into the VOLTIX Internship Program</strong>.
            </p>

            <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#e5e7eb;">
              After reviewing your application, we are excited to have you join this training round and begin your internship journey with VOLTIX.
            </p>

            <!-- Details Card -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;margin-bottom:24px;">
              <tr>
                <td style="padding:24px;">
                  <p style="margin:0 0 16px;font-size:13px;font-weight:600;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em;">Your Internship Details</p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                        <span style="font-size:13px;color:#9ca3af;">Program</span>
                        <div style="font-size:15px;font-weight:600;color:#ffffff;margin-top:2px;">VOLTIX Internship Program</div>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                        <span style="font-size:13px;color:#9ca3af;">Track</span>
                        <div style="font-size:15px;font-weight:600;color:#ffffff;margin-top:2px;">${safeTrack}</div>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:8px 0;">
                        <span style="font-size:13px;color:#9ca3af;">Duration</span>
                        <div style="font-size:15px;font-weight:600;color:#ffffff;margin-top:2px;">1 Month</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <!-- Credentials Card -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.25);border-radius:12px;margin-bottom:24px;">
              <tr>
                <td style="padding:24px;">
                  <p style="margin:0 0 16px;font-size:13px;font-weight:600;color:#818cf8;text-transform:uppercase;letter-spacing:0.05em;">Your Platform Login</p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding:6px 0;">
                        <span style="font-size:13px;color:#9ca3af;display:block;margin-bottom:2px;">Email</span>
                        <span style="font-size:15px;font-weight:600;color:#ffffff;font-family:'JetBrains Mono','Fira Code',monospace;">${safeEmail}</span>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:6px 0;">
                        <span style="font-size:13px;color:#9ca3af;display:block;margin-bottom:2px;">Temporary Password</span>
                        <span style="font-size:15px;font-weight:700;color:#6366f1;font-family:'JetBrains Mono','Fira Code',monospace;background:rgba(99,102,241,0.15);padding:4px 10px;border-radius:6px;display:inline-block;">${safePassword}</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <!-- CTA Button -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
              <tr>
                <td align="center">
                  <a href="${platformHref}" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:10px;box-shadow:0 4px 14px rgba(99,102,241,0.35);">Access Internship Platform</a>
                </td>
              </tr>
            </table>

            <!-- Important -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:10px;margin-bottom:24px;">
              <tr>
                <td style="padding:16px 20px;">
                  <p style="margin:0;font-size:14px;line-height:1.6;color:#fbbf24;">
                    <strong>Important:</strong> Please keep your login credentials private and do not share them with anyone. After logging in, you will be able to access your internship platform, training tasks, weekly assignments, and progress information.
                  </p>
                </td>
              </tr>
            </table>

            <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#e5e7eb;">
              We are excited to have you with us and wish you a successful and productive internship journey.
            </p>

            <p style="margin:0;font-size:16px;line-height:1.6;color:#e5e7eb;">
              <strong>Congratulations once again, and welcome to VOLTIX!</strong> 🚀
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:24px 40px;border-top:1px solid rgba(255,255,255,0.06);text-align:center;">
            <p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#ffffff;">VOLTIX Team</p>
            <p style="margin:0;font-size:13px;color:#6b7280;">VOLTIX — Building Digital Solutions.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>`;
}

export function otpEmail({ fullName, otp }) {
  const safeName = escapeHtml(fullName || 'User');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>VOLTIX Internship — Password Reset Verification Code</title>
</head>
<body style="margin:0;padding:0;background-color:#0a0a0a;font-family:'Inter','Segoe UI',Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0a0a0a;padding:40px 0;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#141414;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">

        <tr>
          <td style="padding:40px 40px 32px;text-align:center;background:linear-gradient(180deg,rgba(99,102,241,0.12) 0%,rgba(20,20,20,0) 100%);">
            <img src="https://voltix-eg.vercel.app/assets/logo.png" alt="VOLTIX logo" width="48" height="48" style="display:block;margin:0 auto 16px;border-radius:12px;">
            <h1 style="margin:0;font-size:24px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">VOLTIX</h1>
            <p style="margin:4px 0 0;font-size:13px;color:#9ca3af;letter-spacing:0.05em;text-transform:uppercase;">Internship Program</p>
          </td>
        </tr>

        <tr>
          <td style="padding:0 40px 40px;">
            <p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#e5e7eb;">Hello <strong style="color:#ffffff;">${safeName}</strong>,</p>

            <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#e5e7eb;">
              We received a request to reset the password for your VOLTIX Internship Platform account.
            </p>

            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.25);border-radius:12px;margin-bottom:24px;">
              <tr>
                <td style="padding:24px;text-align:center;">
                  <p style="margin:0 0 12px;font-size:13px;font-weight:600;color:#818cf8;text-transform:uppercase;letter-spacing:0.05em;">Your Verification Code</p>
                  <span style="font-size:32px;font-weight:700;color:#6366f1;font-family:'JetBrains Mono','Fira Code',monospace;background:rgba(99,102,241,0.15);padding:12px 24px;border-radius:10px;display:inline-block;letter-spacing:8px;">${escapeHtml(otp)}</span>
                  <p style="margin:16px 0 0;font-size:13px;color:#9ca3af;">This code is valid for <strong style="color:#fbbf24;">5 minutes</strong> and can only be used once.</p>
                </td>
              </tr>
            </table>

            <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#e5e7eb;">
              If you did not request a password reset, you can safely ignore this email. Your account will remain secure.
            </p>

            <p style="margin:0;font-size:16px;line-height:1.6;color:#e5e7eb;">
              For your security, never share this verification code with anyone.
            </p>
          </td>
        </tr>

        <tr>
          <td style="padding:24px 40px;border-top:1px solid rgba(255,255,255,0.06);text-align:center;">
            <p style="margin:0 0 4px;font-size:14px;font-weight:600;color:#ffffff;">VOLTIX Team</p>
            <p style="margin:0;font-size:13px;color:#6b7280;">VOLTIX — Building Digital Solutions.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>`;
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
