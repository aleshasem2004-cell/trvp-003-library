'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { openLibrary, ApiError } = require('./database');

const publicDir = path.join(__dirname, 'public');
const defaultDatabase = path.join(__dirname, 'data', 'library.sqlite');
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new ApiError(400, 'Ожидаются данные в формате JSON.');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 32_768) throw new ApiError(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'Некорректный JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ApiError(400, 'В теле запроса должен быть объект JSON.');
  }
  return data;
}

async function api(req, res, pathname, library) {
  const { method } = req;
  if (method === 'GET' && pathname === '/api/state') return json(res, 200, library.state());
  const data = method === 'POST' || method === 'PUT' ? await readJson(req) : null;
  const { write } = library;

  if (method === 'POST') {
    switch (pathname) {
      case '/api/readers': return json(res, 201, write(library.saveReader, data));
      case '/api/books': return json(res, 201, write(library.saveBook, data));
      case '/api/loans': return json(res, 201, write(library.issue, data));
      case '/api/loans/transfer': return json(res, 200, write(library.transfer, data));
    }
  }
  const record = pathname.match(/^\/api\/(readers|books)\/([^/]+)$/);
  if (record) {
    const [, group, id] = record;
    const reader = group === 'readers';
    if (method === 'PUT') {
      return json(res, 200, write(reader ? library.saveReader : library.saveBook, data, id));
    }
    if (method === 'DELETE') {
      return json(res, 200, write(reader ? library.deleteReader : library.deleteBook, id));
    }
  }
  const loan = pathname.match(/^\/api\/loans\/([^/]+)\/([^/]+)$/);
  if (method === 'DELETE' && loan) {
    return json(res, 200, write(library.returnBook, loan[1], loan[2]));
  }
  throw new ApiError(404, 'Такого адреса API нет.');
}

async function serveFile(req, res, pathname) {
  const missing = new ApiError(404, 'Файл не найден.');
  if (!['GET', 'HEAD'].includes(req.method)) throw new ApiError(405, 'Метод не поддерживается.');
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (/[\\:\0]/.test(name) || name.split('/').some(part => part.startsWith('.'))) throw missing;
  try {
    const root = await fs.realpath(publicDir);
    const file = await fs.realpath(path.join(root, name));
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw missing;
    const type = mime[path.extname(file).toLowerCase()];
    if (!type || !(await fs.stat(file)).isFile()) throw missing;
    const content = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw missing;
    throw error;
  }
}

function createServer(dbPath = process.env.DB_PATH || defaultDatabase) {
  const library = openLibrary(dbPath);
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname.startsWith('/api/')) await api(req, res, pathname, library);
      else await serveFile(req, res, pathname);
    } catch (error) {
      if (error instanceof ApiError) json(res, error.status, { error: error.message });
      else if (error instanceof URIError || error.code === 'ERR_INVALID_URL') {
        json(res, 400, { error: 'Некорректный адрес.' });
      } else {
        console.error(error);
        json(res, 500, { error: 'Ошибка сервера. Повторите запрос.' });
      }
    }
  });
  server.once('close', library.close);
  return server;
}

if (require.main === module) {
  const server = createServer();
  server.listen(Number(process.env.PORT || 3000), '127.0.0.1', () => {
    console.log(`Переплёт работает по адресу http://127.0.0.1:${server.address().port}`);
  });
}

module.exports = { createServer };
