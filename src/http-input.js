import { EXTENSION_LANGUAGE, SUPPORTED_LANGUAGES } from './source-lines.js';

const languages = new Set(['auto', ...SUPPORTED_LANGUAGES]);
const extensions = new Set(['txt', ...Object.keys(EXTENSION_LANGUAGE)]);
const sourceControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;
const decoder = new TextDecoder('utf-8', { fatal: true });

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function readAnalysis(req, config) {
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(req.headers['content-type'] || '')) {
    throw httpError(415, 'Use Content-Type application/json em UTF-8.');
  }
  if (req.headers['content-encoding']) throw httpError(415, 'Corpo compactado não é aceito.');
  const tooLarge = () => httpError(413, 'O corpo excede o limite permitido.');
  if (Number(req.headers['content-length'] || 0) > config.maxBodyBytes) throw tooLarge();

  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > config.maxBodyBytes) throw tooLarge();
    chunks.push(chunk);
  }

  let body;
  try {
    body = JSON.parse(decoder.decode(Buffer.concat(chunks, size)));
  } catch {
    throw httpError(400, 'JSON inválido ou fora do padrão UTF-8.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Envie um objeto JSON.');
  }
  const { code, filename = 'trecho.txt', language = 'auto' } = body;
  if (typeof code !== 'string' || !code.trim()) throw httpError(400, 'Informe um trecho de código não vazio.');
  if (code.length > config.maxCodeCharacters) throw tooLarge();
  if (sourceControls.test(code)) throw httpError(400, 'O código precisa ser um texto sem caracteres binários.');
  if (typeof filename !== 'string' || !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,119}$/u.test(filename)) {
    throw httpError(400, 'Nome de arquivo inválido.');
  }
  if (filename.includes('.') && !extensions.has(filename.toLowerCase().split('.').at(-1))) {
    throw httpError(400, 'Extensão de arquivo não suportada.');
  }
  if (!languages.has(language)) throw httpError(400, 'Linguagem inválida.');
  return { code, filename, language };
}

export function isLocalRequest(req) {
  const port = req.socket.localPort;
  const host = req.headers.host?.toLowerCase();
  return ['127.0.0.1', 'localhost', '[::1]'].some(name =>
    host === `${name}:${port}` || (port === 80 && host === name)
  );
}

export function isSameOrigin(req) {
  return req.headers['sec-fetch-site'] !== 'cross-site'
    && (!req.headers.origin || req.headers.origin === `http://${req.headers.host.toLowerCase()}`);
}
