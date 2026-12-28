-- Запросы для проверки из клиента SQLite. Подключение к data/library.sqlite.
-- Каждый SELECT можно выполнить отдельно, в том числе при работающем приложении.

-- 1. Читатель и неизменяемый номер билета до и после правки ФИО.
SELECT id AS "Билет", name AS "ФИО"
FROM readers WHERE id = 'R-009';

-- 2. Состояние фонда до выдачи, после выдачи, передачи и возврата.
-- Добавьте «Каштанку» в интерфейсе. Если книга на полке, поля читателя равны NULL.
SELECT b.id, b.title AS "Книга", b.total AS "Всего", b.available AS "В наличии",
       r.id AS "Билет", r.name AS "Читатель"
FROM inventory AS b
LEFT JOIN loans AS l ON b.id = l.book_id
LEFT JOIN readers AS r ON r.id = l.reader_id
WHERE b.title = 'Каштанка';

-- 3. После удаления тестовых записей из ролика должны остаться три нуля.
-- На уже заполненной базе подставьте номера из карточек вместо R-009 и B-013.
SELECT (SELECT count(*) FROM readers WHERE id = 'R-009') AS "Читатель",
       (SELECT count(*) FROM books WHERE id = 'B-013') AS "Книга",
       (SELECT count(*) FROM loans WHERE book_id = 'B-013') AS "Выдачи";

-- 4. Все активные выдачи, от самых новых к старым.
SELECT r.id, r.name, b.title, l.issued_at
FROM loans AS l
JOIN readers AS r ON r.id = l.reader_id
JOIN books AS b ON b.id = l.book_id
ORDER BY l.issued_at DESC;

-- 5. Количество книг для каждого читателя, включая читателей без выдач.
SELECT r.id, r.name, count(l.book_id) AS "На руках",
       (SELECT max_books FROM policy) AS "Лимит"
FROM readers AS r LEFT JOIN loans AS l ON r.id = l.reader_id
GROUP BY r.id ORDER BY r.seq;

-- 6. Проверка остатков во всём фонде.
SELECT id, title, total, total - available AS issued, available
FROM inventory ORDER BY id;
