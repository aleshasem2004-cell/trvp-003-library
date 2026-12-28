-- Открыть data/library.sqlite и повторить запрос после каждой операции.
-- Книги идут от последних добавленных к первым, по одной строке на название.
WITH issued AS (
    SELECT l.book_id,
           group_concat(r.id || ' · ' || r.name, ' / ') AS holders
    FROM loans l
    JOIN readers r ON r.id = l.reader_id
    GROUP BY l.book_id
)
SELECT b.id AS "Код",
       b.title AS "Книга",
       b.total AS "Всего",
       b.total - b.available AS "Выдано",
       b.available AS "В наличии",
       coalesce(i.holders, '—') AS "Билет и ФИО читателя"
FROM inventory b
LEFT JOIN issued i ON i.book_id = b.id
ORDER BY length(b.id) DESC, b.id DESC;
