import { icon, cover } from './art.js';

const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const form = $('#form');
const ruDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });
const plural = new Intl.PluralRules('ru');
let state;
let readerId;
let submitAction;
let toastTimer;
let busy = false;

const escape = str => String(str).replace(/[&<>"']/g,
  ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const normalize = str => str.toLowerCase().replaceAll('ё', 'е').trim();
const matches = (item, query) => {
  const values = [item.id, item.name, item.title, item.author].filter(Boolean).join(' ');
  return normalize(query).split(/\s+/).every(word => normalize(values).includes(word));
};
const readerById = id => state.readers.find(reader => reader.id === id);
const bookById = id => state.books.find(book => book.id === id);
const loansOf = id => state.loans.filter(loan => loan.readerId === id);
const count = (n, one, few, many) => `<b>${n}</b> ${({ one, few, many })[plural.select(n)]}`;

async function request(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Нет связи с сервером. Проверьте подключение и повторите попытку.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function toast(message) {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.innerHTML = icon('check') + escape(message);
  el.hidden = false;
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function avatar(reader) {
  const initials = reader.name.split(' ').slice(0, 2).map(word => word[0]).join('');
  return `<span aria-hidden="true" class="avatar shade-${Number(reader.id.slice(2)) % 6}">${escape(initials)}</span>`;
}

function tool(action, label, id, type = action) {
  return `<button type="button" class="icon" data-do="${action}" data-id="${id}"
    title="${label}" aria-label="${label}">${icon(type)}</button>`;
}

function readerRow(reader) {
  const n = loansOf(reader.id).length;
  return `<button type="button" class="reader" data-do="select" data-id="${reader.id}"
      aria-pressed="${readerId === reader.id}">
    ${avatar(reader)}
    <span class="text"><strong>${escape(reader.name)}</strong><small>${reader.id}</small></span>
    <span class="badge ${n === state.limit ? 'full' : ''}">${icon('book', 15)}${n}</span>
  </button>`;
}

function showReaders() {
  const rows = state.readers.filter(r => matches(r, $('#reader-search').value));
  $('#readers').innerHTML = rows.map(readerRow).join('') ||
    `<p class="empty">${state.readers.length ? 'Читатели не найдены' : 'Добавьте первого читателя'}</p>`;
}

function bookText(book, extra = '') {
  return `${cover(book)}<div class="text"><strong>${escape(book.title)}</strong>
    <div class="byline">${escape(book.author)}</div>${extra}</div>`;
}

function loanRow(loan) {
  const book = bookById(loan.bookId);
  const issued = `<small>${icon('calendar', 14)}Выдана ${ruDate.format(new Date(loan.issuedAt))}</small>`;
  return `<div class="loan" data-book="${book.id}">
    ${bookText(book, issued)}
    <div class="loan-actions">
      <button class="outline small" data-do="transfer" data-id="${book.id}">${icon('transfer', 16)}Передать</button>
      <button class="outline small" data-do="return" data-id="${book.id}">${icon('return', 16)}Вернуть</button>
    </div>
  </div>`;
}

function showDetails() {
  const reader = readerById(readerId);
  if (!reader) {
    $('#details').innerHTML = `<div class="empty">${icon('people', 34)}<h2>Нет читателей</h2>
      <p>Добавьте читателя, чтобы выдать ему книгу.</p></div>`;
    return;
  }
  const loans = loansOf(readerId);
  const bars = Array.from({ length: state.limit }, (_, k) => k < loans.length ? '<i class="used"></i>' : '<i></i>');
  $('#details').innerHTML = `
    <div class="profile line">
      <div class="text"><h2>${escape(reader.name)}</h2><small>Читательский билет ${reader.id}</small></div>
      <div class="tools">${tool('edit-reader', 'Изменить читателя', readerId, 'edit')}
        ${tool('delete-reader', 'Удалить читателя', readerId, 'delete')}</div>
    </div>
    <div class="line circulation">
      <div class="capacity">
        <h3>Книги на руках</h3>
        <span class="meter" aria-hidden="true">${bars.join('')}</span>
        <span>${loans.length} из ${state.limit}</span>
      </div>
      <button class="primary" data-do="issue">${icon('plus', 19)}Выдать книгу</button>
    </div>
    <div class="loan-list">${loans.map(loanRow).join('') ||
      `<div class="empty">${icon('book', 36)}<p>У читателя нет книг на руках</p></div>`}</div>`;
}

function showCatalog() {
  const filtered = state.books.filter(b =>
    matches(b, $('#book-search').value) && (!$('#available').checked || b.available > 0));
  const rows = filtered.map(book => `<div class="stock-row" data-book="${book.id}">
    <div class="entry">${bookText(book, `<small>${book.id}</small>`)}</div>
    <span class="stock" data-caption="Всего">${book.total}</span>
    <span class="stock" data-caption="Выдано">${book.total - book.available}</span>
    <span class="stock" data-caption="В наличии"><b class="${book.available ? 'green' : 'orange'}">${book.available}</b></span>
    <div class="tools">${tool('edit-book', 'Изменить книгу', book.id, 'edit')}
      ${tool('delete-book', 'Удалить книгу', book.id, 'delete')}</div>
  </div>`);
  $('#books').innerHTML = rows.length ? `
    <div class="stock-row columns"><span>Книга</span><span>Всего</span><span>Выдано</span>
      <span>В наличии</span><span></span></div>${rows.join('')}` : '<p class="empty">Книги не найдены</p>';
}

function render() {
  if (!state) return;
  const catalog = location.hash === '#books';
  if (!readerById(readerId)) readerId = state.readers[0]?.id;
  $('#desk').hidden = catalog;
  $('#catalog').hidden = !catalog;
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === (catalog ? '#books' : '#readers')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  $('h1').textContent = catalog ? 'Книжный фонд' : 'Выдача книг';
  const available = state.books.reduce((n, b) => n + b.available, 0);
  const first = catalog ? count(state.books.length, 'название', 'названия', 'названий')
    : count(state.readers.length, 'читатель', 'читателя', 'читателей');
  const issued = count(state.loans.length, 'книга', 'книги', 'книг');
  $('#stats').innerHTML = `<span>${first}</span><span>${issued} на руках</span><span><b>${available}</b> в наличии</span>`;
  if (catalog) showCatalog();
  else {
    showReaders();
    showDetails();
  }
}

function modal(title, content, confirm, action, danger = false) {
  $('#modal-heading').textContent = title;
  $('#fields').innerHTML = content;
  $('#warning').hidden = true;
  const submit = $('button[type=submit]');
  submit.textContent = confirm;
  submit.classList.toggle('danger', danger);
  submit.disabled = false;
  submitAction = action;
  dialog.showModal();
  const input = $('#fields input');
  if (input) input.focus({ preventScroll: true });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const submit = $('button[type=submit]');
  busy = submit.disabled = true;
  try {
    const values = Object.fromEntries(new FormData(form));
    const message = await submitAction(values);
    dialog.close();
    render();
    toast(message);
    if (!$('#desk').hidden) {
      const row = $('.reader[aria-pressed=true]');
      if (row) $('#readers').scrollTop = row.offsetTop - Math.max(0, $('#readers').clientHeight - row.offsetHeight) / 2;
    }
  } catch (error) {
    $('#warning').hidden = false;
    $('#warning').innerHTML = icon('warn', 20) + escape(error.message);
    $('#warning').scrollIntoView({ block: 'nearest' });
  } finally {
    busy = submit.disabled = false;
  }
});
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });

function editReader(reader) {
  modal(reader ? 'Изменить читателя' : 'Новый читатель', `
    ${reader ? `<p>Читательский билет ${reader.id}</p>` : ''}
    <label>Фамилия, имя и отчество
      <input name="name" required maxlength="120" placeholder="Иванов Иван Иванович" value="${escape(reader?.name ?? '')}">
    </label>`,
    reader ? 'Сохранить' : 'Добавить', async data => {
      state = reader ? await request('/readers/' + reader.id, 'PUT', data)
        : await request('/readers', 'POST', data);
      readerId = reader?.id ?? state.readers.at(-1).id;
      $('#reader-search').value = '';
      return reader ? 'Данные читателя обновлены' : 'Читатель добавлен';
    });
}

function editBook(book) {
  modal(book ? 'Изменить книгу' : 'Новая книга', `
    <label>Название<input name="title" maxlength="200" required value="${escape(book?.title ?? '')}"></label>
    <label>ФИО автора<input name="author" maxlength="120" required value="${escape(book?.author ?? '')}"></label>
    <label>Всего экземпляров<input name="total" type="number" min="0" max="9999" step="1" required
      value="${book?.total ?? 1}"></label>
    ${book ? `<small>Сейчас на руках у читателей — ${book.total - book.available} экз.</small>` : ''}`,
    book ? 'Сохранить' : 'Добавить', async data => {
      data.total = Number(data.total);
      state = book ? await request('/books/' + book.id, 'PUT', data)
        : await request('/books', 'POST', data);
      $('#book-search').value = '';
      $('#available').checked = false;
      const id = book?.id ?? state.books.at(-1).id;
      requestAnimationFrame(() => $(`.stock-row[data-book="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
      return book ? 'Книга обновлена' : 'Книга добавлена в фонд';
    });
}

// Поиск и выбор книги при выдаче или нового получателя при передаче.
function choose(reader, book) {
  const transfer = Boolean(book);
  const choices = transfer ? state.readers.filter(r => r.id !== reader.id) : state.books;
  const action = transfer ? 'Передать' : 'Выдать';
  modal(action + ' книгу', `
    <p>${transfer ? `«${escape(book.title)}»<br>От кого — ` : ''}${escape(reader.name)} · ${reader.id}</p>
    <label class="search">${icon('search')}
      <input type="search" id="filter" placeholder="${transfer ? 'Кому передать — ФИО или ID' : 'Название, автор или ID'}">
    </label>
    <div id="options"></div>`, action, async data => {
      if (!data.choice) throw new Error(transfer ? 'Выберите читателя.' : 'Выберите книгу.');
      if (transfer) {
        state = await request('/loans/transfer', 'POST', {
          fromReaderId: reader.id, toReaderId: data.choice, bookId: book.id,
        });
        readerId = data.choice;
        $('#reader-search').value = '';
        return 'Книга передана новому читателю';
      }
      state = await request('/loans', 'POST', { readerId: reader.id, bookId: data.choice });
      return 'Книга выдана';
    });

  function filterOptions() {
    const items = choices.filter(item => matches(item, $('#filter').value));
    $('#options').innerHTML = items.map(item => {
      const content = transfer
        ? `${avatar(item)}<span class="text"><strong>${escape(item.name)}</strong><small>${item.id}</small></span>
          <span class="amount">${loansOf(item.id).length} из ${state.limit}</span>`
        : `${bookText(item)}
          <span class="amount">${item.available ? 'В наличии ' + item.available : 'Нет в наличии'}</span>`;
      return `<label class="choice"><input type="radio" name="choice" value="${item.id}">${content}</label>`;
    }).join('') || '<p class="empty">Нет подходящих записей</p>';
    $('#options').scrollTop = 0;
    $('#warning').hidden = true;
  }
  $('#filter').addEventListener('input', filterOptions);
  $('#options').addEventListener('change', () => { $('#warning').hidden = true; });
  filterOptions();
}

function remove(title, detail, path, success, confirm = 'Удалить') {
  modal(title, `<p>${detail}</p>`, confirm, async () => {
    state = await request(path, 'DELETE');
    if (path.startsWith('/readers/')) $('#reader-search').value = '';
    if (path.startsWith('/books/')) $('#book-search').value = '';
    return success;
  }, confirm === 'Удалить');
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-do]');
  if (!button || busy) return;
  const { do: action, id } = button.dataset;
  if (action === 'retry') return load();
  const reader = readerById(readerId);
  const book = bookById(id);
  switch (action) {
    case 'cancel': dialog.close(); break;
    case 'select':
      readerId = id;
      document.querySelectorAll('.reader').forEach(el => el.setAttribute('aria-pressed', el === button));
      showDetails();
      if (matchMedia('(max-width: 820px)').matches) $('#details').scrollIntoView({ block: 'start' });
      break;
    case 'new-reader': editReader(); break;
    case 'edit-reader': editReader(reader); break;
    case 'delete-reader': {
      const n = loansOf(readerId).length;
      remove('Удалить читателя?', escape(reader.name) + (n
        ? `<br>Книги на руках (${n} шт.) автоматически вернутся в фонд.` : ''),
        '/readers/' + readerId, 'Читатель удалён');
      break;
    }
    case 'new-book': editBook(); break;
    case 'edit-book': editBook(book); break;
    case 'delete-book':
      remove('Удалить книгу из фонда?', `«${escape(book.title)}» · ${book.total} экз.`,
        '/books/' + id, 'Книга удалена из фонда');
      break;
    case 'issue': choose(reader); break;
    case 'transfer': choose(reader, book); break;
    case 'return':
      remove('Вернуть книгу в фонд?', `«${escape(book.title)}»<br>${escape(reader.name)}`,
        `/loans/${readerId}/${id}`, 'Книга возвращена в фонд', 'Вернуть');
      break;
  }
});

$('#reader-search').addEventListener('input', showReaders);
$('#book-search').addEventListener('input', showCatalog);
$('#available').addEventListener('change', showCatalog);
window.addEventListener('hashchange', () => {
  if (dialog.open && !busy) dialog.close();
  render();
  window.scrollTo(0, 0);
});

async function load() {
  try {
    state = await request('/state');
    $('#connection').hidden = true;
    render();
  } catch (error) {
    $('#connection').hidden = false;
    $('#connection').innerHTML = `${escape(error.message)} <button class="outline" data-do="retry">Повторить</button>`;
  }
}

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
$('time').textContent = ruDate.format(new Date());
load();
