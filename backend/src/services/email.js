// backend/src/services/email.js
// ---------------------------------------------------------------------------
// Minimal dependency-free SMTP client built on Node's built-in net/tls.
// Supports STARTTLS (port 587) and implicit TLS (port 465).
// ---------------------------------------------------------------------------

import { Socket } from 'node:net';
import { connect } from 'node:tls';

const CRLF = '\r\n';

function smtpResolve(host, port) {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const onConnect = () => {
      socket.removeListener('error', onError);
      resolve(socket);
    };
    const onError = (err) => {
      socket.removeListener('connect', onConnect);
      socket.destroy();
      reject(err);
    };
    socket.connect(port, host, onConnect);
    socket.once('error', onError);
  });
}

function smtpTls(host, port) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port, rejectUnauthorized: false }, () => {
      socket.removeListener('error', onError);
      resolve(socket);
    });
    socket.once('error', onError);
  });
}

function readLine(socket) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const onData = (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(CRLF);
      buf = lines.pop() || '';
      for (const line of lines) {
        socket.removeListener('data', onData);
        resolve(line);
        return;
      }
    };
    socket.on('data', onData);
    socket.once('error', reject);
  });
}

function sendCmd(socket, cmd) {
  return new Promise((resolve, reject) => {
    socket.write(cmd + CRLF, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function expectCode(socket, expectedPrefix) {
  return readLine(socket).then((line) => {
    const code = Number(line.slice(0, 3));
    if (String(code).startsWith(expectedPrefix)) return line;
    const err = new Error(`SMTP error ${code}: ${line}`);
    err.code = code;
    err.line = line;
    throw err;
  });
}

async function smtpHandshake(socket) {
  const greeting = await readLine(socket);
  if (!/^220/.test(greeting)) {
    throw new Error(`Unexpected SMTP greeting: ${greeting}`);
  }
  await sendCmd(socket, 'EHLO voltix.local');
  const ehlo = await readLine(socket);
  if (!/^250/.test(ehlo)) {
    throw new Error(`EHLO failed: ${ehlo}`);
  }
  return { socket, capabilities: ehlo };
}

async function smtpStartTLS(socket, host) {
  await sendCmd(socket, 'STARTTLS');
  const resp = await readLine(socket);
  if (!/^220/.test(resp)) throw new Error(`STARTTLS rejected: ${resp}`);
  const tlsSocket = connect({ socket, host, rejectUnauthorized: false }, () => {});
  return new Promise((resolve, reject) => {
    tlsSocket.once('secureConnect', () => resolve(tlsSocket));
    tlsSocket.once('error', reject);
  });
}

function smtpAuth(socket, username, password) {
  const encodedUser = Buffer.from(username).toString('base64');
  const encodedPass = Buffer.from(password).toString('base64');
  return sendCmd(socket, 'AUTH LOGIN')
    .then(() => expectCode(socket, '334'))
    .then(() => sendCmd(socket, encodedUser))
    .then(() => expectCode(socket, '334'))
    .then(() => sendCmd(socket, encodedPass))
    .then(() => expectCode(socket, '235'));
}

function sendData(socket, from, to, content) {
  const lines = content.split(CRLF);
  const dotStuffed = lines.map((l) => (l.startsWith('.') ? '.' + l : l)).join(CRLF);
  const data = `${dotStuffed}${CRLF}.${CRLF}`;
  return sendCmd(socket, `MAIL FROM:<${from}>`)
    .then(() => expectCode(socket, '250'))
    .then(() => sendCmd(socket, `RCPT TO:<${to}>`))
    .then(() => expectCode(socket, '250'))
    .then(() => sendCmd(socket, 'DATA'))
    .then(() => expectCode(socket, '354'))
    .then(() => sendCmd(socket, data))
    .then(() => expectCode(socket, '250'));
}

export async function sendEmail({ to, subject, html, text, from }) {
  const {
    host,
    port,
    secure,
    user,
    pass,
    from: fromEnv,
  } = {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || (process.env.SMTP_SECURE === 'true' ? '465' : '587')),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
  };

  if (!host || !user || !pass) {
    throw new Error('SMTP configuration is incomplete. Set SMTP_HOST, SMTP_USER, and SMTP_PASS environment variables.');
  }

  const envelopeFrom = from || fromEnv || user;
  let socket;
  try {
    if (secure) {
      socket = await smtpTls(host, port);
      await smtpHandshake(socket);
    } else {
      socket = await smtpResolve(host, port);
      const { capabilities } = await smtpHandshake(socket);
      if (/STARTTLS/.test(capabilities)) {
        socket = await smtpStartTLS(socket, host);
      }
    }

    await smtpAuth(socket, user, pass);

    const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@voltix.local>`;
    const date = new Date().toUTCString();
    const bodyHtml = html || '';
    const bodyText = text || '';
    const contentType = bodyHtml ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8';
    const body = bodyHtml || bodyText;

    const headers = [
      `Date: ${date}`,
      `From: ${envelopeFrom}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      `Message-ID: ${messageId}`,
      `MIME-Version: 1.0`,
      `Content-Type: ${contentType}`,
      `Content-Transfer-Encoding: 8bit`,
      '',
      body,
      '',
    ].join(CRLF);

    await sendData(socket, envelopeFrom, to, headers);
    await sendCmd(socket, 'QUIT');
    return { success: true, messageId };
  } finally {
    if (socket && !socket.destroyed) {
      try { socket.end(); } catch { /* ignore */ }
      try { socket.destroy(); } catch { /* ignore */ }
    }
  }
}
