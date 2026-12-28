'use strict';

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const seed = require('./seed');

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value, field, maxLength) {
  const clean = typeof value === 'string' ? value.normalize().trim().replace(/\s+/gu, ' ') : '';
  if (!clean || clean.length > maxLength || clean.includes('\0')) {
    throw new ApiError(400, `Поле «${field}» должно содержать от 1 до ${maxLength} символов.`);
  }
  return clean;
}

function openLibrary(filename) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);

  function transaction(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000');
    transaction(() => {
      if (db.prepare('PRAGMA user_version').get().user_version === 0) {
        db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
        seed(db);
        db.exec('PRAGMA user_version = 1');
      }
    });
    // Встроенное сравнение NOCASE в SQLite не учитывает регистр кириллицы.
    db.function('fold', value => value.toLowerCase());
  } catch (error) {
    db.close();
    throw error;
  }

  const limit = db.prepare('SELECT max_books FROM policy').get().max_books;

  function state() {
    return {
      limit,
      readers: db.prepare('SELECT id, name FROM readers ORDER BY seq').all(),
      books: db.prepare('SELECT * FROM inventory ORDER BY length(id), id').all(),
      loans: db.prepare(`
        SELECT reader_id AS readerId, book_id AS bookId, issued_at AS issuedAt
        FROM loans ORDER BY issued_at DESC, rowid DESC
      `).all(),
    };
  }

  function requireReader(id) {
    if (text(id, 'ID читателя', 32) !== id) throw new ApiError(400, 'Некорректный ID читателя.');
    if (!db.prepare('SELECT 1 FROM readers WHERE id = ?').get(id)) {
      throw new ApiError(404, 'Читатель не найден.');
    }
  }

  function requireBook(id) {
    if (text(id, 'ID книги', 32) !== id) throw new ApiError(400, 'Некорректный ID книги.');
    const book = db.prepare('SELECT * FROM inventory WHERE id = ?').get(id);
    if (!book) throw new ApiError(404, 'Книга не найдена.');
    return book;
  }

  function saveReader(data, id) {
    if ('id' in data) throw new ApiError(400, 'ID читателя задаётся автоматически и неизменяем.');
    const name = text(data.name, 'ФИО', 120);
    if (id) {
      requireReader(id);
      db.prepare('UPDATE readers SET name = ? WHERE id = ?').run(name, id);
    } else {
      db.prepare('INSERT INTO readers (name) VALUES (?)').run(name);
    }
  }

  function deleteReader(id) {
    requireReader(id);
    // ON DELETE CASCADE снимает все выдачи этого читателя.
    db.prepare('DELETE FROM readers WHERE id = ?').run(id);
  }

  function saveBook(data, id) {
    if ('id' in data) throw new ApiError(400, 'ID книги задаётся автоматически и неизменяем.');
    const title = text(data.title, 'Название', 200);
    const author = text(data.author, 'Автор', 120);
    const { total } = data;
    if (!Number.isInteger(total) || total < 0 || total > 9999) {
      throw new ApiError(400, 'Количество экземпляров должно быть целым числом от 0 до 9999.');
    }
    if (id) requireBook(id);
    const duplicate = db.prepare(`
      SELECT 1 FROM books WHERE fold(title) = fold(?) AND fold(author) = fold(?) AND id <> ?
    `).get(title, author, id ?? '');
    if (duplicate) throw new ApiError(409, 'Книга с таким названием и автором уже есть в фонде.');
    if (id) {
      db.prepare('UPDATE books SET title = ?, author = ?, total = ? WHERE id = ?')
        .run(title, author, total, id);
    } else {
      db.prepare('INSERT INTO books (title, author, total) VALUES (?, ?, ?)')
        .run(title, author, total);
    }
  }

  function deleteBook(id) {
    const book = requireBook(id);
    if (book.available < book.total) {
      throw new ApiError(409, 'Нельзя удалить книгу, пока есть выданные экземпляры.');
    }
    db.prepare('DELETE FROM books WHERE id = ?').run(id);
  }

  function issue({ readerId, bookId }) {
    requireReader(readerId);
    requireBook(bookId);
    db.prepare('INSERT INTO loans (reader_id, book_id) VALUES (?, ?)').run(readerId, bookId);
  }

  function returnBook(readerId, bookId) {
    const result = db.prepare('DELETE FROM loans WHERE reader_id = ? AND book_id = ?')
      .run(readerId, bookId);
    if (!result.changes) throw new ApiError(404, 'У читателя нет этой книги.');
  }

  function transfer({ fromReaderId, toReaderId, bookId }) {
    requireReader(fromReaderId);
    requireReader(toReaderId);
    requireBook(bookId);
    if (fromReaderId === toReaderId) throw new ApiError(400, 'Выберите другого читателя.');
    // Меняется только читатель. Дата выдачи и доступный остаток сохраняются.
    const result = db.prepare(`
      UPDATE loans SET reader_id = ? WHERE reader_id = ? AND book_id = ?
    `).run(toReaderId, fromReaderId, bookId);
    if (!result.changes) throw new ApiError(404, 'У исходного читателя нет этой книги.');
  }

  // Любая неудачная операция оставляет базу в исходном состоянии.
  function write(operation, ...args) {
    try {
      return transaction(() => {
        operation(...args);
        return state();
      });
    } catch (error) {
      // SQLITE_CONSTRAINT_PRIMARYKEY при повторе пары (reader_id, book_id).
      if (error.errcode === 1555) throw new ApiError(409, 'У читателя уже есть эта книга.');
      if (error.message === 'loan_limit') {
        throw new ApiError(409, `Достигнут лимит в ${limit} книг на читателя.`);
      }
      if (error.message === 'out_of_stock') {
        throw new ApiError(409, 'Нет свободных экземпляров этой книги.');
      }
      if (error.message === 'below_issued') {
        throw new ApiError(409, 'Количество экземпляров не может быть меньше числа выданных книг.');
      }
      throw error;
    }
  }

  return {
    state, write, saveReader, deleteReader, saveBook, deleteBook,
    issue, returnBook, transfer, close: () => db.close(),
  };
}

module.exports = { openLibrary, ApiError };
