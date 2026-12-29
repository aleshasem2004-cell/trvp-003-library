// Пиктограммы интерфейса. Все элементы рисуются локально.
const paths = {
  people: '<circle cx="9" cy="8" r="3.7"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 4.5a3.7 3.7 0 0 1 0 7M18 14a5 5 0 0 1 4 5v1"/>',
  library: '<path d="M3 4v16m4-16v16m4-16v16M15 5l5 15"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 10h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  edit: '<path d="M14 5.5 18.5 10M4 16l-1 5 5-1L20.5 7.5a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0Z"/>',
  delete: '<path d="M3 6h18M9 6V3h6v3m-10 0 1.2 13A2 2 0 0 0 8 21h8a2 2 0 0 0 1.8-2L19 6M10 10v7m4-7v7"/>',
  transfer: '<path d="M3 7h18l-4-4M21 17H3l4 4"/>',
  return: '<path d="M8 4 3 9l5 5M3 9h12a6 5 0 0 1 0 10h-4"/>',
  book: '<path d="M12 6C10 4 6 3.3 2 4v15c4-.7 8 0 10 2 2-2 6-2.7 10-2V4c-4-.7-8 0-10 2v15"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  warn: '<path d="M10 4a2.3 2.3 0 0 1 4 0l8 14a2 2 0 0 1-2 3H4a2 2 0 0 1-2-3ZM12 9v5m0 3v.1"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};

export function icon(name, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
    stroke-linejoin="round">${paths[name]}</svg>`;
}

// Оригинальные миниатюры обложек. Для добавленных книг — переплёт с орнаментом.
const designs = [
  ['#243230', '#ebbc76', 'МАСТЕР И', 'МАРГАРИТА',
    '<circle cx="42" cy="69" r="17"/><path fill="#111918" d="M14 106Q15 89 26 86L24 69l10 8q6-2 11 0l9-10-1 21q7 8 8 18Z"/><path d="m30 84 7 2q-4 3-7-2m19 0-7 2q4 3 7-2"/>'],
  ['#41628b', '#ffe4a3', 'МАЛЕНЬКИЙ', 'ПРИНЦ',
    '<circle cx="21" cy="61" r="4"/><path fill="#dfb278" d="M3 98q33-36 71 1v12H3Z"/><path d="m43 52 3 8 7 1-6 4 1 7-5-5-6 5 2-7-6-4 7-1ZM6 78l6-3-3 4 3 5-6-3-3 3Z"/><circle fill="#ef8868" cx="48" cy="86" r="4"/>'],
  ['#55654d', '#faf0c8', 'ОТЦЫ', 'И ДЕТИ',
    '<path d="M35 111 33 65l9 23 7-35-3 38 16-23-16 32v11Z"/><g fill="#ccac74"><circle cx="25" cy="63" r="11"/><circle cx="41" cy="59" r="12"/><circle cx="54" cy="70" r="12"/><circle cx="35" cy="75" r="13"/></g><path fill="#819274" d="M2 108q13-19 34-7 28-14 40 4v8H2Z"/>'],
];

export function cover(book) {
  const number = Number(book.id.slice(2));
  const palette = ['#71414a', '#2f5560', '#76523a', '#494969', '#775038', '#32574a'];
  const classic = designs.find(([, , a, b]) => book.title.toUpperCase() === a + ' ' + b);
  const [ink, paper] = classic || [palette[number % palette.length], '#f4d5a5'];
  const drawing = classic
    ? `<g font-family="Georgia,serif" text-anchor="middle" font-weight="bold" font-size="8.2">
        <text x="40" y="25">${classic[2]}</text><text x="40" y="36">${classic[3]}</text>
      </g>${classic[4]}`
    : `<rect x="11" y="7" width="56" height="96" fill="none" stroke="${paper}"/>
       <path d="M39 23Q40 52 62 55Q40 58 39 87Q38 58 16 55Q38 52 39 23"/>
       <circle cx="39" cy="55" r="5" fill="${ink}"/><path d="M25 14h28m-28 82h28" stroke="${paper}"/>`;
  return `<span class="cover" aria-hidden="true"><svg viewBox="0 0 74 110" fill="${paper}">
    <rect width="74" height="110" fill="${ink}"/>${drawing}
    <rect x="2" width="4" height="110" fill="#12110e" opacity=".27"/>
    <path d="M7 0v110" stroke="white" opacity=".18"/></svg></span>`;
}
