const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createServer } = require('../server.js');

// Каждый тест работает с отдельным файлом SQLite и свободным портом.
async function library(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pereplet-'));
  let server;
  async function start() {
    server = createServer(join(dir, 'test.sqlite'));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  const stop = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    if (server?.listening) await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  await start();

  async function request(method, path, body, expected = 200) {
    const url = `http://127.0.0.1:${server.address().port}/api${path}`;
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, expected, `${method} ${path} → ${res.status} ${data.error || ''}`);
    if (expected >= 400) assert.match(data.error, /\S/);
    return data;
  }

  return {
    request,
    state: () => request('GET', '/state'),
    restart: async () => { await stop(); await start(); },
    async reader(name) {
      const { readers } = await request('POST', '/readers', { name }, 201);
      return readers.find(r => r.name === name).id;
    },
    async book(title, total = 2) {
      const body = { title, total, author: 'Чехов Антон Павлович' };
      const { books } = await request('POST', '/books', body, 201);
      return books.find(b => b.title === title).id;
    },
    issue: (readerId, bookId, status = 201) =>
      request('POST', '/loans', { readerId, bookId }, status),
    transfer: (fromReaderId, toReaderId, bookId, status = 200) =>
      request('POST', '/loans/transfer', { fromReaderId, toReaderId, bookId }, status),
  };
}

const available = (state, id) => state.books.find(b => b.id === id).available;
const loans = (state, id) => state.loans.filter(l => l.readerId === id);

test('Читатель сохраняет ID после правки, а удаление возвращает книги в фонд', async t => {
  const api = await library(t);
  await api.request('POST', '/readers', { name: '   ' }, 400);
  const id = await api.reader('Иванова Анна Петровна');
  assert.equal(typeof id, 'string');
  const name = 'Петрова Анна Петровна';
  await api.request('PUT', `/readers/${id}`, { id: 'R-999', name }, 400);
  const updated = await api.request('PUT', `/readers/${id}`, { name });
  assert.equal(updated.readers.find(r => r.id === id).name, name);

  const first = await api.book('Каштанка');
  const second = await api.book('В овраге');
  await api.issue(id, first);
  await api.issue(id, second);
  const after = await api.request('DELETE', `/readers/${id}`);
  assert.ok(!after.readers.some(r => r.id === id));
  assert.equal(loans(after, id).length, 0);
  assert.equal(available(after, first), 2);
  assert.equal(available(after, second), 2);
});

test('Фонд проверяет количество и дубликаты, защищает выданные экземпляры', async t => {
  const api = await library(t);
  const id = await api.book('Палата № 6');
  const body = { title: 'Палата № 6', author: 'Чехов Антон Павлович', total: 3 };
  await api.request('POST', '/books', { ...body, title: '  ПАЛАТА   № 6 ' }, 409);
  const path = `/books/${id}`;
  for (const total of [-1, 1.5, 10000]) {
    await api.request('PUT', path, { ...body, total }, 400);
  }
  const reader = await api.reader('Иванов Пётр Сергеевич');
  await api.issue(reader, id);
  const updated = await api.request('PUT', path, { ...body, title: 'Каштанка' });
  assert.equal(updated.books.find(b => b.id === id).title, 'Каштанка');
  assert.equal(available(updated, id), 2);
  await api.request('PUT', path, { ...body, total: 0 }, 409);
  await api.request('DELETE', path, undefined, 409);
  assert.deepEqual(await api.state(), updated);
  await api.request('DELETE', `/loans/${reader}/${id}`);
  const after = await api.request('DELETE', path);
  assert.ok(!after.books.some(b => b.id === id));
});

test('Последний экземпляр можно передать без возврата, затем вернуть один раз', async t => {
  const api = await library(t);
  const from = await api.reader('Иванов Пётр Сергеевич');
  const to = await api.reader('Иванова Анна Петровна');
  const bookId = await api.book('Чайка', 1);
  const issued = await api.issue(from, bookId);
  assert.equal(available(issued, bookId), 0);
  const missing = await api.issue(to, bookId, 409);
  assert.match(missing.error, /экземпляр/iu);
  await api.transfer(from, from, bookId, 400);
  assert.deepEqual(await api.state(), issued);
  const transferred = await api.transfer(from, to, bookId);
  assert.equal(available(transferred, bookId), 0);
  assert.equal(loans(transferred, from).length, 0);
  assert.deepEqual(loans(transferred, to), [{ ...loans(issued, from)[0], readerId: to }]);

  const path = `/loans/${to}/${bookId}`;
  const returned = await api.request('DELETE', path);
  assert.equal(available(returned, bookId), 1);
  assert.equal(loans(returned, to).length, 0);
  await api.request('DELETE', path, undefined, 404);
  assert.deepEqual(await api.state(), returned);
});

test('Дубликаты запрещены и при выдаче, и при передаче', async t => {
  const api = await library(t);
  const from = await api.reader('Иванов Пётр Сергеевич');
  const to = await api.reader('Иванова Анна Петровна');
  const id = await api.book('Чайка', 3);
  await api.issue(from, id);
  const before = await api.issue(to, id);
  const issued = await api.issue(to, id, 409);
  const transferred = await api.transfer(from, to, id, 409);
  for (const { error } of [issued, transferred]) assert.match(error, /уже|дубликат/iu);
  assert.deepEqual(await api.state(), before);
});

test('Шестую книгу нельзя выдать или передать, предыдущие выдачи сохраняются', async t => {
  const api = await library(t);
  const from = await api.reader('Иванов Пётр Сергеевич');
  const to = await api.reader('Иванова Анна Петровна');
  const { limit } = await api.state();
  assert.equal(limit, 5);
  for (let i = 1; i <= limit; i++) {
    await api.issue(to, await api.book(`Собрание сочинений. Том ${i}`));
  }
  const id = await api.book('Чайка');
  const before = await api.issue(from, id);
  const issued = await api.issue(to, id, 409);
  const transferred = await api.transfer(from, to, id, 409);
  for (const { error } of [issued, transferred]) assert.match(error, /лимит|максимум|более 5/iu);
  assert.deepEqual(await api.state(), before);
});

test('После перезапуска сохраняются изменения и не дублируются начальные записи', async t => {
  const api = await library(t);
  const initial = await api.state();
  assert.ok(initial.books.length > 0);
  const id = await api.reader('Иванов Пётр Сергеевич');
  const before = await api.issue(id, await api.book('Чайка'));
  await api.restart();
  assert.deepEqual(await api.state(), before);
});
