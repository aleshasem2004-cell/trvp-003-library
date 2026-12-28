-- Внутренний номер не используется повторно после удаления записи.
CREATE TABLE readers (
    id   TEXT GENERATED ALWAYS AS (printf('R-%03d', seq)) STORED UNIQUE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    seq  INTEGER PRIMARY KEY AUTOINCREMENT
) STRICT;

CREATE TABLE books (
    id     TEXT GENERATED ALWAYS AS (printf('B-%03d', seq)) STORED UNIQUE,
    title  TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    author TEXT NOT NULL CHECK (length(trim(author)) BETWEEN 1 AND 120),
    total  INTEGER NOT NULL CHECK (total BETWEEN 0 AND 9999),
    seq    INTEGER PRIMARY KEY AUTOINCREMENT,
    UNIQUE (title, author)
) STRICT;

CREATE TABLE loans (
    reader_id TEXT NOT NULL REFERENCES readers(id) ON DELETE CASCADE,
    book_id   TEXT NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
    issued_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (reader_id, book_id)
) STRICT;

CREATE INDEX loans_by_book ON loans(book_id);

-- Выданные экземпляры учитываются только в loans, отдельного счётчика нет.
CREATE VIEW inventory AS
SELECT b.id, b.title, b.author, b.total, b.total - count(l.book_id) AS available
FROM books AS b
LEFT JOIN loans AS l ON l.book_id = b.id
GROUP BY b.id;

CREATE VIEW policy AS SELECT 5 AS max_books;

-- AFTER проверяет итог операции. При нарушении SQLite отменяет запись.
CREATE TRIGGER check_issue AFTER INSERT ON loans
BEGIN
    SELECT RAISE(ABORT, 'loan_limit')
    WHERE (SELECT count(*) FROM loans WHERE reader_id = NEW.reader_id)
        > (SELECT max_books FROM policy);
    SELECT RAISE(ABORT, 'out_of_stock')
    WHERE (SELECT available FROM inventory WHERE id = NEW.book_id) < 0;
END;

CREATE TRIGGER check_transfer AFTER UPDATE OF reader_id, book_id ON loans
BEGIN
    SELECT RAISE(ABORT, 'loan_limit')
    WHERE (SELECT count(*) FROM loans WHERE reader_id = NEW.reader_id)
        > (SELECT max_books FROM policy);
    SELECT RAISE(ABORT, 'out_of_stock')
    WHERE (SELECT available FROM inventory WHERE id = NEW.book_id) < 0;
END;

CREATE TRIGGER check_total BEFORE UPDATE OF total ON books
WHEN NEW.total < (SELECT count(*) FROM loans WHERE book_id = OLD.id)
BEGIN
    SELECT RAISE(ABORT, 'below_issued');
END;
