/* ================= Полка — логика приложения ================= */
const STORE_KEY = 'polka_v1';
const DAY = 86400000;
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

const DEFAULT_STATE = {
  shelf: [],
  shopping: [],
  favorites: [],
  cooked: [],
  thrown: [],
  settings: { dark: false, showArchive: true, onlyReady: false },
  customLife: {},
  plan: {},
  sweets: 0,
  pet: { name: 'Ёжик', fed: 0, lastFed: '' },
  seeded: false
};

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STATE));
    const s = Object.assign(JSON.parse(JSON.stringify(DEFAULT_STATE)), JSON.parse(raw));
    s.settings = Object.assign({ dark: false, showArchive: true, onlyReady: false }, s.settings || {});
    sanitize(s);
    mergeShelfDuplicates(s);
    return s;
  } catch (e) {
    try { localStorage.setItem('polka_err', String(e && e.message) + ' :: ' + String(e && e.stack).split('\n').slice(0, 3).join(' | ')); } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

// приводит сохранённые данные к рабочему виду: без этого битая запись
// (пустая дата, отсутствующий id, старый формат) роняет весь список
function sanitize(s) {
  ['shelf', 'shopping', 'favorites', 'cooked', 'thrown'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  ['customLife', 'plan'].forEach(k => { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
  s.shelf = s.shelf.filter(i => i && (i.k || i.name)).map(i => {
    if (!i.id) i.id = uid();
    if (i.qty == null || i.qty === '') i.qty = '1';
    if (!validISO(i.expires)) {
      const p = i.k ? PRODUCT_MAP[i.k] : null;
      i.expires = addDays(todayISO(), p ? p.l : 7);
    }
    return i;
  });
  s.shopping = s.shopping.filter(i => i && (i.name || i.k)).map(i => {
    if (!i.id) i.id = uid();
    if (typeof i.done !== 'boolean') i.done = false;
    if (!i.group) i.group = 'Прочее';
    return i;
  });
  s.favorites = s.favorites.filter(k => typeof k === 'string');
  s.cooked = s.cooked.filter(c => c && c.k);
  s.thrown = s.thrown.filter(d => validISO(d));
  s.sweets = Math.max(0, Math.floor(Number(s.sweets) || 0));
  if (!s.pet || typeof s.pet !== 'object') s.pet = {};
  if (!s.pet.name || typeof s.pet.name !== 'string') s.pet.name = 'Ёжик';
  s.pet.fed = Math.max(0, Math.floor(Number(s.pet.fed) || 0));
  if (!validISO(s.pet.lastFed)) s.pet.lastFed = '';
  return s;
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('Не удалось сохранить данные'); }
}

/* ---------- даты ---------- */
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function todayISO() { return isoOf(new Date()); }
function isoOf(d) {
  const x = startOfDay(d);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return isoOf(d); }
function validISO(iso) { return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(new Date(iso + 'T00:00:00')); }
function daysLeft(iso) {
  if (!validISO(iso)) return 0;
  return Math.round((startOfDay(new Date(iso + 'T00:00:00')) - startOfDay(new Date())) / DAY);
}
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
function leftLabel(iso) {
  const d = daysLeft(iso);
  if (d < 0) return 'просрочен';
  if (d === 0) return 'сегодня последний день';
  if (d === 1) return 'остался 1 день';
  if (d < 5) return 'осталось ' + d + ' дня';
  return 'осталось ' + d + ' дней';
}
const MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const WEEKDAYS = ['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'];
function humanDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  return d.getDate() + ' ' + MONTHS[d.getMonth()];
}

/* ---------- вспомогательное ---------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

function productOf(item) { return item.k ? PRODUCT_MAP[item.k] : null; }
function emojiOf(item) { const p = productOf(item); return p ? p.e : '🍽'; }
function displayName(item) { const p = productOf(item); return p ? p.n : item.name; }
function lifeOf(k) {
  if (state.customLife[k] != null) return state.customLife[k];
  const p = PRODUCT_MAP[k];
  return p ? p.l : 7;
}

/* ---------- полка ---------- */
function shelfSorted() {
  return state.shelf.slice().sort((a, b) => (a.expires || '').localeCompare(b.expires || ''));
}
function activeShelf() { return shelfSorted().filter(i => daysLeft(i.expires) >= 0); }
function expiredShelf() { return shelfSorted().filter(i => daysLeft(i.expires) < 0); }

// «3», «1 шт», «0,5 кг» — раскладываем на число и единицу, чтобы складывать количества
function qtyParts(q) {
  const s = String(q == null ? '' : q).trim().replace(',', '.');
  const m = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*(.*)$/);
  if (!m) return null;
  return { n: parseFloat(m[1]), u: (m[2] || '').trim() };
}
// обратная сборка: 2.5 + «кг» → «2,5 кг»
function qtyText(n, unit) {
  const s = Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ',');
  return s + (unit ? ' ' + unit : '');
}
// количества можно складывать, только если это числа в одинаковых единицах:
// «1 шт» + «2 шт» — да, «1 шт» + «0,5 кг» — нет, это разные строки
function qtySameUnit(a, b) { return !!a && !!b && a.u === b.u; }

// ключ сравнения: у каталожного продукта — его ключ, у своего — название без регистра
function shelfKeyOf(item) {
  if (item.k) return item.k;
  return 'name:' + String(item.name || '').toLowerCase().trim();
}

let lastAddMerged = false;

function addToShelf(k, name, qty, expires) {
  lastAddMerged = false;
  const key = k || ('name:' + String(name || '').toLowerCase().trim());
  // такой продукт уже лежит на полке — не плодим вторую строку:
  // складываем количество и берём срок подольше
  const same = state.shelf
    .filter(i => shelfKeyOf(i) === key && daysLeft(i.expires) >= 0)
    .sort((a, b) => (a.expires || '').localeCompare(b.expires || ''))[0];
  if (same) {
    const a = qtyParts(same.qty), b = qtyParts(qty);
    if (qtySameUnit(a, b)) {
      const unit = a.u || b.u;
      same.qty = qtyText(a.n + b.n, unit);
      if (expires && (!same.expires || expires > same.expires)) same.expires = expires;
      lastAddMerged = true;
      save();
      return same;
    }
    // единицы разные («0,5 кг» и «1 шт») — складывать нельзя, кладём отдельной строкой
  }
  const item = {
    id: uid(),
    k: k || null,
    name: name || '',
    qty: qty || '1',
    added: todayISO(),
    expires: expires || addDays(todayISO(), k ? lifeOf(k) : 7)
  };
  state.shelf.push(item);
  save();
  return item;
}

// чистка старых данных: одинаковые продукты, добавленные дважды, сливаем в одну строку
function mergeShelfDuplicates(s) {
  if (!s || !Array.isArray(s.shelf)) return s;
  const out = [], byKey = {};
  s.shelf.forEach(i => {
    if (daysLeft(i.expires) < 0) { out.push(i); return; }
    const key = shelfKeyOf(i);
    const prev = byKey[key];
    if (!prev) { byKey[key] = i; out.push(i); return; }
    const a = qtyParts(prev.qty), b = qtyParts(i.qty);
    if (qtySameUnit(a, b)) {
      prev.qty = qtyText(a.n + b.n, a.u || b.u);
    } else {
      // разные единицы измерения — оставляем обе строки как есть
      out.push(i);
      return;
    }
    if (i.expires && (!prev.expires || i.expires > prev.expires)) prev.expires = i.expires;
  });
  s.shelf = out;
  return s;
}
function removeFromShelf(id) { state.shelf = state.shelf.filter(i => i.id !== id); save(); }

function hasProduct(k) {
  return state.shelf.some(i => i.k === k && daysLeft(i.expires) >= 0);
}
function shelfItemByKey(k) {
  const list = state.shelf.filter(i => i.k === k && daysLeft(i.expires) >= 0);
  return list.sort((a, b) => (a.expires || '').localeCompare(b.expires || ''))[0] || null;
}

/* ---------- отрисовка полки ---------- */
function renderShelf() {
  const active = activeShelf();
  const expired = expiredShelf();
  $('#shelfCount').textContent = active.length + ' ' + plural(active.length, 'продукт', 'продукта', 'продуктов');
  $('#shelfSub').textContent = active.length ? 'сначала то, что портится' : 'пока пусто';

  // чипсы главной карточки
  const chips = $('#chips');
  chips.innerHTML = '';
  const soonKeys = active.filter(i => daysLeft(i.expires) <= 2).map(i => i.k);
  active.slice(0, 7).forEach(i => {
    const left = daysLeft(i.expires);
    const el = document.createElement('div');
    el.className = 'chip press';
    el.innerHTML = esc(displayName(i)) + (left <= 2 ? ' <b>' + (left === 0 ? 'сегодня' : left + ' дн') + '</b>' : '');
    el.onclick = () => openEdit(i.id);
    chips.appendChild(el);
  });
  const addChip = document.createElement('div');
  addChip.className = 'chip add press';
  addChip.textContent = '+ добавить';
  addChip.onclick = () => openAddSheet();
  chips.appendChild(addChip);

  // скоро испортится
  const soon = active.filter(i => daysLeft(i.expires) <= 3).slice(0, 3);
  const row = $('#soonRow');
  row.innerHTML = '';
  $('#secSoon').hidden = soon.length === 0;
  soon.forEach(i => {
    const b = document.createElement('button');
    b.className = 'mini';
    b.style.textAlign = 'left';
    b.innerHTML = '<div class="ico">' + emojiOf(i) + '</div><b>' + esc(displayName(i)) + '</b><em>' + leftLabel(i.expires) + '</em>';
    b.onclick = () => openEdit(i.id);
    row.appendChild(b);
  });

  // основной список
  const list = $('#shelfList');
  list.innerHTML = '';
  if (!active.length) {
    list.innerHTML = '<div class="empty">Полка пустая. Добавь три продукта — уже можно собрать ужин.' +
      '<button class="btn-ghost" id="btnDemo" style="margin-top:10px">поставить пример на полку</button></div>';
    const demoBtn = $('#btnDemo');
    if (demoBtn) demoBtn.onclick = () => { seedDemo(); renderAll(); toast('Пример на полке: 8 продуктов и две покупки'); };
  }
  active.forEach(i => {
    const left = daysLeft(i.expires);
    const div = document.createElement('div');
    div.className = 'item' + (left <= 2 ? ' soon' : '');
    div.innerHTML =
      '<div class="ic">' + emojiOf(i) + '</div>' +
      '<div class="txt"><b>' + esc(displayName(i)) + '</b><em>' + leftLabel(i.expires) + ' · ' + humanDate(i.expires) + '</em></div>' +
      '<div class="right">' +
        '<button class="iconbtn" data-act="edit" title="Изменить">⋯</button>' +
        '<button class="iconbtn" data-act="done" title="Закончилось">✓</button>' +
      '</div>';
    div.querySelector('[data-act="edit"]').onclick = () => openEdit(i.id);
    div.querySelector('[data-act="done"]').onclick = () => {
      removeFromShelf(i.id);
      renderAll();
      toast(displayName(i) + ' — с полки убрано');
    };
    list.appendChild(div);
  });

  // архив
  const arch = $('#archiveList');
  arch.innerHTML = '';
  $('#secArchive').hidden = !(state.settings.showArchive && expired.length);
  expired.slice(0, 20).forEach(i => {
    const div = document.createElement('div');
    div.className = 'item';
    div.innerHTML = '<div class="ic">' + emojiOf(i) + '</div>' +
      '<div class="txt"><b>' + esc(displayName(i)) + '</b><em>просрочен ' + humanDate(i.expires) + '</em></div>' +
      '<div class="right"><button class="iconbtn" data-act="del" title="Удалить">✕</button></div>';
    div.querySelector('[data-act="del"]').onclick = () => {
      removeFromShelf(i.id); renderAll();
    };
    arch.appendChild(div);
  });
}

/* ================= ПИТОМЕЦ ================= */
// сладость капает за каждое приготовленное блюдо, сладостями кормим ёжика
const PET_STEP = 5;
const PET_RANKS = ['малыш', 'друг', 'сладкоежка', 'хранитель полки', 'мудрый ёж'];

function petLevel() {
  const fed = (state.pet && state.pet.fed) || 0;
  return Math.min(PET_RANKS.length, 1 + Math.floor(fed / PET_STEP));
}

function petSpeech() {
  const fedToday = state.pet.lastFed === todayISO();
  if (state.sweets > 0) return fedToday ? 'Спасибо! Ещё одну?' : 'У тебя есть сладость — угостишь?';
  return fedToday ? 'Спасибо! Приготовишь блюдо — будет ещё сладость.' : 'Сладость дают за каждое приготовленное блюдо.';
}

function renderPet() {
  const card = $('#petCard');
  if (!card) return;
  const fed = state.pet.fed || 0;
  $('#petName').textContent = state.pet.name;
  $('#petSweets').textContent = state.sweets;
  $('#petMeta').textContent = PET_RANKS[petLevel() - 1] + ' · накормлен ' + fed + ' ' + plural(fed, 'раз', 'раза', 'раз');
  $('#petSay').textContent = petSpeech();
  const btn = $('#btnFeed');
  btn.disabled = state.sweets <= 0;
  btn.textContent = state.sweets > 0 ? 'Покормить сладостью' : 'Нет сладостей';
}

function feedPet() {
  if (state.sweets <= 0) { toast('Сладостей нет — приготовь блюдо'); return; }
  const before = petLevel();
  state.sweets -= 1;
  state.pet.fed += 1;
  state.pet.lastFed = todayISO();
  save();
  renderPet();
  const card = $('#petCard');
  card.classList.remove('fed');
  void card.offsetWidth;
  card.classList.add('fed');
  setTimeout(() => card.classList.remove('fed'), 1000);
  const after = petLevel();
  toast(after > before ? 'Ёжик вырос — теперь он ' + PET_RANKS[after - 1] : 'Сладость съедена — спасибо!');
}

/* ================= ЛИСТ ДОБАВЛЕНИЯ / ПРАВКИ ================= */
let editingId = null;
let pendingKey = null;
let addCat = '';

function openAddSheet() {
  editingId = null; pendingKey = null; addCat = '';
  $('#addSearch').value = '';
  $('#addName').value = '';
  $('#addName').readOnly = false;
  $('#addQty').value = '1';
  $('#addDate').value = addDays(todayISO(), 7);
  $('#addForm').hidden = true;
  $('#addBrowse').hidden = false;
  $('#addSearch').hidden = false;
  $('#btnAnotherProduct').hidden = true;
  const old = $('#btnThrow');
  if (old) old.remove();
  $('#btnSaveProduct').textContent = 'Положить на полку';
  $('#sheetAdd').hidden = false;
  document.body.classList.add('sheet-open');
  renderRecent();
  renderBrowse('');
  setTimeout(() => $('#addSearch').focus(), 120);
}

function openEdit(id) {
  const item = state.shelf.find(i => i.id === id);
  if (!item) return;
  editingId = id; pendingKey = item.k;
  $('#addSearch').hidden = true;
  $('#addBrowse').hidden = true;
  $('#btnAnotherProduct').hidden = true;
  $('#addForm').hidden = false;
  $('#addName').value = displayName(item);
  $('#addName').readOnly = !!item.k;
  $('#addQty').value = item.qty;
  $('#addDate').value = item.expires;
  renderPresets();
  $('#btnSaveProduct').textContent = 'Сохранить';
  const form = $('#addForm');
  if (!form.querySelector('#btnThrow')) {
    const b = document.createElement('button');
    b.id = 'btnThrow'; b.className = 'btn-link danger'; b.textContent = 'выбросить продукт';
    b.onclick = () => {
      state.thrown.push(todayISO());
      removeFromShelf(item.id); closeSheet(); renderAll();
      toast('Учтено: ' + displayName(item) + ' выброшен');
    };
    form.appendChild(b);
  }
  $('#sheetAdd').hidden = false;
  document.body.classList.add('sheet-open');
}

function closeSheet() { $('#sheetAdd').hidden = true; document.body.classList.remove('sheet-open'); }

// листание карточек мышью: на телефоне работает обычный свайп, на компьютере — потянуть мышкой
function makeSwipeable(el) {
  if (!el || el.__swipe) return;
  el.__swipe = true;
  let down = false, moved = false, startX = 0, startLeft = 0, pid = null;
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') return;
    down = true; moved = false; startX = e.clientX; startLeft = el.scrollLeft; pid = e.pointerId;
  });
  el.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true; el.classList.add('dragging');
      try { el.setPointerCapture(pid); } catch (_) {}
    }
    if (moved) el.scrollLeft = startLeft - dx;
  });
  const up = () => {
    if (!down) return;
    down = false;
    if (moved) { el.classList.remove('dragging'); el.__blockClick = Date.now(); }
    moved = false;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  // после протяжки клик по карточке не должен открывать продукт
  el.addEventListener('click', e => {
    if (el.__blockClick && Date.now() - el.__blockClick < 350) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

// карточка продукта в скроллере
function productTile(p) {
  const onShelf = shelfItemByKey(p.k);
  const b = document.createElement('button');
  b.className = 'pcard press' + (onShelf ? ' on' : '');
  b.innerHTML = '<span class="pe">' + p.e + '</span><b>' + esc(p.n) + '</b>' +
    '<span class="pd">' + (onShelf ? 'на полке' : p.l + ' дн') + '</span>';
  b.onclick = () => chooseProduct(p);
  return b;
}

function addProductRow(box, cat, items) {
  const row = document.createElement('div');
  row.className = 'prow';
  if (cat) {
    const h = document.createElement('h4');
    h.textContent = cat;
    row.appendChild(h);
  }
  const sc = document.createElement('div');
  sc.className = 'scroller';
  items.forEach(p => sc.appendChild(productTile(p)));
  makeSwipeable(sc);
  row.appendChild(sc);
  box.appendChild(row);
}

// полка продуктов: отделы чипсами, внутри — листаемые ряды карточек
function renderBrowse(q) {
  const rows = $('#addRows'), cats = $('#addCats');
  const query = String(q || '').trim().toLowerCase();
  rows.innerHTML = '';
  cats.innerHTML = '';
  cats.hidden = !!query;

  if (!query) {
    CATEGORIES.filter(c => PRODUCTS.some(p => p.c === c)).forEach(c => {
      const chip = document.createElement('div');
      chip.className = 'chip press' + (addCat === c ? ' on' : '');
      chip.textContent = c;
      chip.onclick = () => { addCat = addCat === c ? '' : c; renderBrowse(''); };
      cats.appendChild(chip);
    });
    const list = addCat ? PRODUCTS.filter(p => p.c === addCat) : PRODUCTS;
    if (addCat) {
      addProductRow(rows, addCat, list);
    } else {
      CATEGORIES.forEach(c => {
        const items = list.filter(p => p.c === c);
        if (items.length) addProductRow(rows, c, items);
      });
    }
    return;
  }

  const found = PRODUCTS.filter(p => p.n.toLowerCase().includes(query));
  if (found.length) addProductRow(rows, 'Нашлось', found);
  const exact = PRODUCTS.some(p => p.n.toLowerCase() === query);
  if (!exact) {
    const row = document.createElement('div');
    row.className = 'prow';
    const sc = document.createElement('div');
    sc.className = 'scroller';
    const b = document.createElement('button');
    b.className = 'pcard add press';
    b.innerHTML = '<span class="pe">✏️</span><b>Добавить «' + esc(q.trim()) + '»</b><span class="pd">как есть</span>';
    b.onclick = () => chooseProduct({ k: null, n: q.trim(), e: '🍽', l: 7 });
    sc.appendChild(b);
    makeSwipeable(sc);
    row.appendChild(sc);
    rows.appendChild(row);
  }
}

// назад от формы к листанию продуктов
function backToBrowse() {
  pendingKey = null;
  $('#addForm').hidden = true;
  $('#addName').value = '';
  $('#addName').readOnly = false;
  $('#addSearch').hidden = false;
  $('#addSearch').value = '';
  $('#addBrowse').hidden = false;
  $('#btnAnotherProduct').hidden = true;
  renderBrowse('');
  setTimeout(() => $('#addSearch').focus(), 80);
}

function chooseProduct(p) {
  pendingKey = p.k;
  $('#addName').value = p.n;
  $('#addName').readOnly = !!p.k;
  $('#addQty').value = '1';
  $('#addSearch').hidden = true;
  $('#addBrowse').hidden = true;
  $('#btnAnotherProduct').hidden = !!editingId;
  $('#addForm').hidden = false;
  if (p.k) {
    $('#addDate').value = addDays(todayISO(), lifeOf(p.k));
    renderPresets();
  } else {
    $('#addDate').value = addDays(todayISO(), 7);
    renderPresets();
  }
}

function renderPresets() {
  const box = $('#shelfPresets');
  box.innerHTML = '';
  const life = pendingKey ? lifeOf(pendingKey) : 7;
  [3, 7, 14, 30].forEach(n => {
    const c = document.createElement('div');
    c.className = 'chip press' + (n === life ? ' on' : '');
    c.textContent = n + ' дн';
    c.onclick = () => { $('#addDate').value = addDays(todayISO(), n); renderPresets(); };
    box.appendChild(c);
  });
}

function renderRecent() {
  const box = $('#addRecent');
  const recent = {};
  state.shelf.slice(-8).reverse().forEach(i => { if (i.k) recent[i.k] = PRODUCT_MAP[i.k]; });
  const items = Object.values(recent).slice(0, 5);
  if (!items.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h3>Недавно добавлял</h3>';
  const wrap = document.createElement('div');
  wrap.className = 'chips';
  items.forEach(p => {
    const c = document.createElement('div');
    c.className = 'chip press';
    c.textContent = p.e + ' ' + p.n;
    c.onclick = () => chooseProduct(p);
    wrap.appendChild(c);
  });
  box.appendChild(wrap);
}

function saveProduct() {
  const name = $('#addName').value.trim();
  const qty = $('#addQty').value.trim() || '1';
  const date = $('#addDate').value || addDays(todayISO(), 7);
  if (!name) { toast('Название пустое'); return; }
  if (editingId) {
    const item = state.shelf.find(i => i.id === editingId);
    if (item) { item.qty = qty; item.expires = date; item.name = item.k ? item.name : name; }
  } else {
    addToShelf(pendingKey, name, qty, date);
  }
  const merged = !editingId && lastAddMerged;
  closeSheet(); renderAll();
  if (editingId) toast('Сохранено');
  else toast(merged ? name + ' — теперь больше на полке' : name + ' на полке');
}

/* ================= РЕЦЕПТЫ ================= */
const FILTERS = [['ready', 'только готовые'], ['fast', 'быстро'], ['nofire', 'без духовки'], ['one', 'на одного'], ['sweet', 'сладкое'], ['veg', 'постное']];
let recipeFilter = '';
let recipeQuery = '';
let pickFilter = '';
let currentRecipe = null;
let favOnly = false;

// то, что есть на любой кухне: не считаем «нехваткой», иначе ни одно блюдо не «готово»
const PANTRY = { salt: 1, oil: 1, water: 1, spice: 1, sugar: 1, vinegar: 1, baking: 1 };

function recipeMatch(r) {
  const have = [], missing = [];
  r.ing.forEach(ing => {
    const k = ing[0], optional = !!ing[2] || !!PANTRY[k];
    const item = shelfItemByKey(k);
    if (item) have.push({ ing: ing, item: item });
    else missing.push({ ing: ing, optional: optional });
  });
  const need = missing.filter(m => !m.optional).length;
  const urgent = have.filter(h => daysLeft(h.item.expires) <= 2).length;
  return { have: have, missing: missing, need: need, urgent: urgent };
}

function recipeScore(r) {
  const m = recipeMatch(r);
  return m.need * 100 - m.urgent * 20 - m.have.length;
}

function passFilter(r, f) {
  if (!f) return true;
  const m = recipeMatch(r);
  switch (f) {
    case 'ready': return m.need === 0;
    case 'fast': return r.min <= 25;
    case 'nofire': return r.tags.includes('без духовки');
    case 'one': return r.s >= 1 && r.s <= 2;
    case 'sweet': return r.tags.includes('сладкое');
    case 'veg': return r.tags.includes('постное');
    default: return true;
  }
}

function productName(k) { const p = PRODUCT_MAP[k]; return p ? p.n : k; }

function recipeCard(r, compact) {
  const m = recipeMatch(r);
  const firstMissing = m.missing.filter(x => !x.optional)[0];
  const status = m.need === 0
    ? '<span class="ok">всё есть</span>'
    : (m.need === 1 && firstMissing ? 'не хватает одного: ' + esc(productName(firstMissing.ing[0])) : 'не хватает ' + m.need + ' ' + plural(m.need, 'продукта', 'продуктов', 'продуктов'));
  const el = document.createElement('button');
  el.className = 'recipe';
  el.style.textAlign = 'left';
  el.innerHTML =
    '<div class="pic">' + r.e + '</div>' +
    '<div class="info">' +
      '<em>' + esc(r.tags[0] || 'рецепт') + '</em>' +
      '<b>' + esc(r.t) + '</b>' +
      '<div class="meta"><span>⏱ ' + r.min + ' мин</span><span>🍽 ' + r.s + ' порц.</span><span>' + m.have.length + ' из ' + r.ing.length + '</span></div>' +
      '<div class="tagline">' + status + '</div>' +
    '</div>' +
    '<div class="play">▶</div>';
  el.onclick = () => openRecipe(r.k);
  return el;
}

function renderRecipes() {
  const list = $('#recipeList');
  list.innerHTML = '';
  let rs = RECIPES.filter(r => passFilter(r, recipeFilter));
  if (state.settings.onlyReady) rs = rs.filter(r => recipeMatch(r).need === 0);
  if (favOnly) rs = rs.filter(r => state.favorites.includes(r.k));
  if (recipeQuery) {
    const q = recipeQuery.toLowerCase();
    rs = rs.filter(r => r.t.toLowerCase().includes(q) || r.ing.some(i => (PRODUCT_MAP[i[0]] ? PRODUCT_MAP[i[0]].n : '').toLowerCase().includes(q)));
  }
  rs = rs.slice().sort((a, b) => recipeScore(a) - recipeScore(b));
  renderDishScroller(rs);
  $('#recipeHead').textContent = favOnly ? 'Избранное' : 'Что можно приготовить';
  $('#recipeSub').textContent = rs.length + ' ' + plural(rs.length, 'блюдо', 'блюда', 'блюд');
  if (!rs.length) { list.innerHTML = '<div class="empty">Ничего не нашлось. Сбрось фильтры или добавь продуктов на полку.</div>'; return; }
  rs.forEach(r => list.appendChild(recipeCard(r)));
}

// горизонтальная лента блюд: листать карточки свайпом или мышью
function renderDishScroller(rs) {
  const box = $('#dishScroller');
  if (!box) return;
  box.innerHTML = '';
  $('#dishScrollSec').hidden = !rs.length;
  rs.forEach(r => {
    const m = recipeMatch(r);
    const el = document.createElement('button');
    el.className = 'dcard';
    el.innerHTML = '<span class="de">' + r.e + '</span>' +
      '<b>' + esc(r.t) + '</b>' +
      '<span class="dmeta">⏱ ' + r.min + ' мин · ' + r.s + ' ' + plural(r.s, 'порция', 'порции', 'порций') + '</span>' +
      (m.need === 0
        ? '<span class="dstat ok">всё есть</span>'
        : '<span class="dstat">' + (m.need === 1 ? 'нужен 1 продукт' : 'нужно ' + m.need + ' ' + plural(m.need, 'продукт', 'продукта', 'продуктов')) + '</span>');
    el.onclick = () => openRecipe(r.k);
    box.appendChild(el);
  });
  makeSwipeable(box);
}

function renderRecipeChips() {
  const box = $('#recipeFilters');
  box.innerHTML = '';
  FILTERS.forEach(f => {
    const c = document.createElement('div');
    c.className = 'chip press' + (recipeFilter === f[0] ? ' on' : '');
    c.textContent = f[1];
    c.onclick = () => { recipeFilter = recipeFilter === f[0] ? '' : f[0]; renderRecipeChips(); renderRecipes(); };
    box.appendChild(c);
  });
}

function renderPick() {
  const list = $('#pickList');
  list.innerHTML = '';
  let rs = RECIPES.slice().sort((a, b) => recipeScore(a) - recipeScore(b));
  if (pickFilter) rs = rs.filter(r => passFilter(r, pickFilter));
  rs = rs.slice(0, 5);
  const ready = rs.filter(r => recipeMatch(r).need === 0).length;
  $('#pickSub').textContent = ready ? ready + ' готовы прямо сейчас' : 'кое-чего не хватает';
  if (!rs.length) { list.innerHTML = '<div class="empty">На полке пока слишком мало продуктов.</div>'; return; }
  rs.forEach(r => list.appendChild(recipeCard(r)));
}

function renderPickChips() {
  const box = $('#pickFilters');
  box.innerHTML = '';
  FILTERS.forEach(f => {
    const c = document.createElement('div');
    c.className = 'chip press' + (pickFilter === f[0] ? ' on' : '');
    c.textContent = f[1];
    c.onclick = () => { pickFilter = pickFilter === f[0] ? '' : f[0]; renderPickChips(); renderPick(); };
    box.appendChild(c);
  });
}

/* ================= ЭКРАН РЕЦЕПТА ================= */
function openRecipe(k, opts) {
  const r = RECIPES.find(x => x.k === k);
  if (!r) return;
  currentRecipe = r;
  const m = recipeMatch(r);
  $('#rEmoji').textContent = r.e;
  $('#rTitle').textContent = r.t;
  $('#rMeta').innerHTML = '<span>⏱ ' + r.min + ' мин</span><span>🍽 ' + r.s + ' ' + plural(r.s, 'порция', 'порции', 'порций') + '</span>' + r.tags.map(t => '<span>· ' + esc(t) + '</span>').join('');
  $('#rHave').textContent = m.need === 0 ? 'всё есть' : 'не хватает ' + m.need;
  const fav = state.favorites.includes(r.k);
  $('#btnFav').textContent = fav ? '♥' : '♡';
  $('#btnFav').style.color = fav ? '#C08054' : '';

  const ing = $('#rIngredients');
  ing.innerHTML = '';
  r.ing.forEach(i => {
    const item = shelfItemByKey(i[0]);
    const p = PRODUCT_MAP[i[0]];
    const pantry = !item && !!PANTRY[i[0]];
    const div = document.createElement('div');
    div.className = 'ing' + (item ? ' have' : '') + (pantry ? ' pantry' : '');
    div.innerHTML = '<div class="dot">' + (item ? '✓' : (pantry ? '·' : '')) + '</div>' +
      '<span>' + esc(p ? p.n : i[0]) + (i[2] ? ' <span style="color:var(--ink2)">(по желанию)</span>' : '') + '</span>' +
      '<span class="qty">' + esc(i[1]) + '</span>';
    ing.appendChild(div);
  });

  const steps = $('#rSteps');
  steps.innerHTML = '';
  r.steps.forEach(s => { const li = document.createElement('li'); li.textContent = s; steps.appendChild(li); });
  $('#btnBuyMissing').hidden = m.need === 0;
  showScreen('recipe', { push: !(opts && opts.replace) });
}

/* ================= ГОТОВКА ================= */
let cookIndex = 0;
let timerInt = null;
let timerLeft = 0;
let timerRunning = false;

function startCooking() {
  if (!currentRecipe) return;
  cookIndex = 0;
  showScreen('cook', { push: true });
  renderCook();
}

function renderCook() {
  const r = currentRecipe;
  const step = r.steps[cookIndex];
  $('#cookNum').textContent = cookIndex + 1;
  $('#cookText').textContent = step;
  $('#cookBar').style.width = Math.round(((cookIndex + 1) / r.steps.length) * 100) + '%';
  $('#btnCookNext').textContent = cookIndex === r.steps.length - 1 ? 'Готово' : 'Дальше';
  stopTimer();
  const nums = step.match(/(\d+)(?:[–-](\d+))?\s*мин/i);
  const box = $('#cookTimer');
  if (nums) {
    timerLeft = parseInt(nums[2] || nums[1], 10) * 60;
    box.hidden = false;
    $('#btnTimerStart').textContent = 'Старт ' + (nums[2] || nums[1]) + ' мин';
    paintTimer();
  } else {
    box.hidden = true;
  }
}

function paintTimer() {
  const mm = String(Math.floor(timerLeft / 60)).padStart(2, '0');
  const ss = String(timerLeft % 60).padStart(2, '0');
  $('#timerDisplay').textContent = mm + ':' + ss;
}

function toggleTimer() {
  if (timerRunning) { stopTimer(); return; }
  if (timerLeft <= 0) return;
  timerRunning = true;
  $('#btnTimerStart').textContent = 'Стоп';
  timerInt = setInterval(() => {
    timerLeft--;
    paintTimer();
    if (timerLeft <= 0) {
      stopTimer();
      toast('Время вышло');
      tryRunBeep();
    }
  }, 1000);
}

function stopTimer() {
  if (timerInt) clearInterval(timerInt);
  timerInt = null; timerRunning = false;
  $('#btnTimerStart').textContent = timerLeft > 0 ? 'Старт' : 'Старт';
}

function tryRunBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
    o.start(); o.stop(ctx.currentTime + 0.7);
  } catch (e) {}
}

// пока человек у плиты, телефон не должен гаснуть
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on) {
      if (!wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } else if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentScreen === 'cook') keepAwake(true);
});

function cookNext() {
  if (!currentRecipe || $('#screen-cook').hidden) return;
  if (cookIndex < currentRecipe.steps.length - 1) {
    cookIndex++; renderCook();
  } else {
    finishCooking();
  }
}

function finishCooking() {
  const r = currentRecipe;
  if (!r) return;
  state.cooked.push({ k: r.k, date: todayISO() });
  if (state.cooked.length > 300) state.cooked = state.cooked.slice(-300);
  // за каждое приготовленное блюдо — сладость питомцу
  state.sweets = (state.sweets || 0) + 1;
  // списываем по одной единице каждого продукта: 5 яиц минус одно — остаётся 4
  const used = [];
  const seen = {};
  r.ing.forEach(i => {
    if (seen[i[0]]) return;
    seen[i[0]] = 1;
    const it = shelfItemByKey(i[0]);
    if (!it) return;
    const p = qtyParts(it.qty);
    if (!p) return; // «полпучка» не считаем — решает человек
    if (p.n > 1) {
      it.qty = qtyText(p.n - 1, p.u);
      used.push(displayName(it) + ' · осталось ' + it.qty);
    } else {
      used.push(displayName(it));
      state.shelf = state.shelf.filter(x => x.id !== it.id);
    }
  });
  save();
  stopTimer();
  renderAll();
  openRecipe(r.k, { replace: true });
  toast('«' + r.t + '» готово · +1 сладость' + (used.length ? ' — списано: ' + used.join(', ') : ''));
}

/* ================= ПОКУПКИ ================= */
function addShopping(name, k, group) {
  const exists = state.shopping.find(s => !s.done && (k ? s.k === k : s.name.toLowerCase() === name.toLowerCase()));
  if (exists) return false;
  state.shopping.push({ id: uid(), name: name, k: k || null, group: group || 'Прочее', done: false });
  save();
  return true;
}

function renderShopping() {
  const box = $('#shopList');
  box.innerHTML = '';
  const groups = {};
  state.shopping.forEach(s => { (groups[s.group] = groups[s.group] || []).push(s); });
  const order = CATEGORIES.filter(c => groups[c]);
  Object.keys(groups).forEach(g => { if (!order.includes(g)) order.push(g); });
  if (!state.shopping.length) {
    box.innerHTML = '<div class="empty">Список пуст. Добавь продукт или открой рецепт и нажми «докупить нехватку».</div>';
  }
  order.forEach(g => {
    const title = document.createElement('div');
    title.className = 'shop-group';
    title.textContent = g;
    box.appendChild(title);
    groups[g].sort((a, b) => a.done - b.done).forEach(s => {
      const row = document.createElement('div');
      row.className = 'shop-item' + (s.done ? ' done' : '');
      row.innerHTML = '<div class="box">✓</div><span>' + (s.k && PRODUCT_MAP[s.k] ? PRODUCT_MAP[s.k].e + ' ' : '') + esc(s.k && PRODUCT_MAP[s.k] ? PRODUCT_MAP[s.k].n : s.name) + '</span><button class="del">✕</button>';
      row.querySelector('.box').onclick = () => { s.done = !s.done; save(); renderShopping(); };
      row.querySelector('.del').onclick = () => { state.shopping = state.shopping.filter(x => x.id !== s.id); save(); renderShopping(); };
      box.appendChild(row);
    });
  });
  const doneN = state.shopping.filter(s => s.done).length;
  $('#shopCount').textContent = state.shopping.length ? state.shopping.length + ' ' + plural(state.shopping.length, 'пункт', 'пункта', 'пунктов') : '';
  $('#btnShopClear').hidden = doneN === 0;
  $('#btnShopClear').textContent = 'положить купленное на полку (' + doneN + ')';
}

function moveBoughtToShelf() {
  const bought = state.shopping.filter(s => s.done);
  bought.forEach(s => {
    addToShelf(s.k, s.k && PRODUCT_MAP[s.k] ? PRODUCT_MAP[s.k].n : s.name, '1', addDays(todayISO(), s.k ? lifeOf(s.k) : 7));
  });
  state.shopping = state.shopping.filter(s => !s.done);
  save(); renderAll();
  toast(bought.length + ' ' + plural(bought.length, 'продукт', 'продукта', 'продуктов') + ' — на полке');
}

/* ================= ГОЛОС ================= */
function voiceEngine() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }

function parseVoiceList(text) {
  const prefix = /^(?:добавь|добавить|купить|купи|куплю|запиши|внеси|положи|надо|нужно|в список покупок|в список)\s+/;
  return String(text).toLowerCase()
    .replace(prefix, '')
    .split(/\s*(?:,|;| и |\s\+\s)\s*/)
    .map(s => s.trim().replace(prefix, '').replace(/^(?:пожалуйста|ещё|еще)\s+/, ''))
    .filter(s => s.length > 1);
}

function addSpoken(text) {
  const words = parseVoiceList(text);
  let n = 0;
  words.forEach(w => {
    const exact = PRODUCTS.find(p => p.n.toLowerCase() === w);
    const near = exact || PRODUCTS.find(p => p.n.toLowerCase().startsWith(w)) || PRODUCTS.find(p => w.startsWith(p.n.toLowerCase()));
    const name = near ? near.n : w.charAt(0).toUpperCase() + w.slice(1);
    if (addShopping(name, near ? near.k : null, near ? near.c : 'Прочее')) n++;
  });
  renderShopping();
  return n;
}

/* ================= ПЛАН НА НЕДЕЛЮ ================= */
const SHORT_WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

function planDays() {
  const out = [];
  for (let i = 0; i < 5; i++) out.push(addDays(todayISO(), i));
  return out;
}
function dayShort(iso) { return SHORT_WD[new Date(iso + 'T00:00:00').getDay()]; }
// план, собранный вчера, к сегодняшним датам уже не относится
function planFresh() {
  const days = planDays();
  return Object.keys(state.plan || {}).some(d => days.includes(d));
}

function buildPlan() {
  const plan = {};
  const used = {};
  const days = planDays();
  let left = days.length;
  for (let need = 0; need <= 2 && left > 0; need++) {
    const pool = RECIPES.filter(r => !used[r.k] && recipeMatch(r).need === need)
      .sort((a, b) => recipeScore(a) - recipeScore(b));
    for (const r of pool) {
      if (left === 0) break;
      plan[days[days.length - left]] = r.k;
      used[r.k] = 1;
      left--;
    }
  }
  if (left > 0) {
    const rest = RECIPES.filter(r => !used[r.k]).sort((a, b) => recipeMatch(a).need - recipeMatch(b).need);
    for (const r of rest) {
      if (left === 0) break;
      plan[days[days.length - left]] = r.k;
      used[r.k] = 1;
      left--;
    }
  }
  state.plan = plan;
  save();
}

function renderPlanTeaser() {
  const sub = $('#planTeaserSub');
  if (!sub) return;
  const days = planDays();
  const keys = Object.keys(state.plan || {}).filter(d => days.includes(d));
  if (!keys.length) { sub.textContent = 'собрать 5 ужинов'; return; }
  let ready = 0;
  keys.forEach(day => {
    const r = RECIPES.find(x => x.k === state.plan[day]);
    if (r && recipeMatch(r).need === 0) ready++;
  });
  sub.textContent = keys.length + ' ' + plural(keys.length, 'ужин', 'ужина', 'ужинов') + ' · всё есть у ' + ready;
}

function renderPlan() {
  const box = $('#planList');
  if (!box) return;
  if (!planFresh()) { state.plan = {}; buildPlan(); }
  const days = planDays();
  box.innerHTML = '';
  days.forEach(iso => {
    const k = state.plan[iso];
    const r = RECIPES.find(x => x.k === k);
    const row = document.createElement('div');
    row.className = 'plan-row';
    if (!r) {
      row.innerHTML = '<div class="pd"><b>' + dayShort(iso) + '</b><em>' + humanDate(iso) + '</em></div>' +
        '<div class="pt"><b>свободно</b><em>выбери блюдо сам</em></div>';
      box.appendChild(row);
      return;
    }
    const m = recipeMatch(r);
    const state_ = m.need === 0 ? 'всё есть' : 'не хватает ' + m.need;
    row.innerHTML = '<div class="pd"><b>' + dayShort(iso) + '</b><em>' + humanDate(iso) + '</em></div>' +
      '<div class="pt"><b>' + r.e + ' ' + esc(r.t) + '</b><em>' + state_ + ' · ' + r.min + ' мин</em></div>' +
      '<button class="pg" aria-label="Открыть рецепт">›</button>';
    row.querySelector('.pg').onclick = () => openRecipe(r.k);
    box.appendChild(row);
  });
  const hint = $('#planHint');
  if (hint) hint.textContent = 'до ' + humanDate(days[days.length - 1]);
}

function planMissingToShop() {
  if (!planFresh()) { state.plan = {}; buildPlan(); }
  let n = 0;
  Object.keys(state.plan).forEach(day => {
    const rk = state.plan[day];
    const r = RECIPES.find(x => x.k === rk);
    if (!r) return;
    recipeMatch(r).missing.forEach(m => {
      if (m.optional) return;
      const p = PRODUCT_MAP[m.ing[0]];
      if (addShopping(p ? p.n : m.ing[0], m.ing[0], p ? p.c : 'Прочее')) n++;
    });
  });
  renderShopping();
  toast(n ? 'Добавлено в покупки: ' + n : 'Всё уже в списке');
}

/* ================= СТАТИСТИКА И НАСТРОЙКИ ================= */
function renderStats() {
  const active = activeShelf();
  const soon = active.filter(i => daysLeft(i.expires) <= 3).length;
  const cookedAll = state.cooked.length;
  const monthAgo = isoOf(new Date(Date.now() - 30 * DAY));
  const thrown = state.thrown.filter(d => d >= monthAgo).length;
  const cards = [
    ['продуктов на полке', active.length],
    ['скоро испортится', soon],
    ['блюд приготовлено', cookedAll],
    ['выброшено за месяц', thrown]
  ];
  $('#stats').innerHTML = cards.map(c => '<div class="stat"><b>' + c[1] + '</b><em>' + c[0] + '</em></div>').join('');
}

function applySettings() {
  document.body.classList.toggle('dark', !!state.settings.dark);
  document.documentElement.setAttribute('data-theme', state.settings.dark ? 'dark' : 'light');
  $('#darkToggle').checked = !!state.settings.dark;
  $('#archiveToggle').checked = !!state.settings.showArchive;
  $('#onlyReadyToggle').checked = !!state.settings.onlyReady;
}

/* ================= НАВИГАЦИЯ ================= */
const TITLES = {
  shelf: ['Полка', 'ужин из того, что уже есть'],
  recipes: ['Рецепты', 'всё, что можно приготовить'],
  shopping: ['Покупки', 'чего не хватает'],
  me: ['Я', 'настройки и данные'],
  pick: ['Собрать ужин', 'из того, что есть дома'],
  plan: ['План на неделю', 'пять ужинов вперёд'],
  recipe: ['Рецепт', 'по твоим продуктам'],
  cook: ['Готовим', 'шаг за шагом']
};

let currentScreen = 'shelf';
const SCREENS = ['shelf','recipes','shopping','me','pick','recipe','cook','plan'];

// отрисовка экрана без записи в историю
function paintScreen(name) {
  currentScreen = name;
  SCREENS.forEach(s => {
    const el = $('#screen-' + s);
    if (el) el.hidden = (s !== name);
  });
  const t = TITLES[name] || TITLES.shelf;
  $('#pageTitle').textContent = t[0];
  $('#pageSub').textContent = t[1];
  $('#nav').hidden = ['recipe','cook','pick','plan'].includes(name);
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  window.scrollTo(0, 0);
  keepAwake(name === 'cook');
}

// push=true — «шаг вглубь» (рецепт, готовка, план): системная кнопка «назад» вернёт сюда,
// push=false — смена вкладки: история не растёт, возврат сразу закрывает приложение
function showScreen(name, opts) {
  paintScreen(name);
  const push = !!(opts && opts.push);
  try {
    const depth = (history.state && history.state.depth) || 0;
    if (push) {
      if (!history.state || history.state.screen !== name) history.pushState({ screen: name, depth: depth + 1 }, '', '#' + name);
    } else if (!history.state || history.state.screen !== name || history.state.depth !== depth) {
      history.replaceState({ screen: name, depth: depth }, '', '#' + name);
    }
  } catch (e) {}
}

function goBack(fallback) {
  const depth = (history.state && history.state.depth) || 0;
  if (depth > 0) { history.back(); return; }
  paintScreen(fallback || 'shelf');
  try { history.replaceState({ screen: currentScreen, depth: 0 }, '', '#' + currentScreen); } catch (e) {}
}

function renderAll() {
  renderShelf();
  renderPet();
  renderRecipes();
  renderShopping();
  renderStats();
  renderPlanTeaser();
  if (currentScreen === 'pick') renderPick();
  if (currentScreen === 'plan') renderPlan();
}

/* ================= данные ---------- */
function seedDemo() {
  if (state.seeded) return;
  state.seeded = true;
  // ключ, количество, сколько дней осталось — так на полке сразу есть и запас, и то, что подходит к концу
  const demo = [['egg', 5, 12], ['milk', 1, 3], ['zucchini', 1, 1], ['cheese', 1, 6],
                ['greens', 1, 1], ['rice', 1, 120], ['tomato', 2, 4], ['onion', 1, 20]];
  demo.forEach(d => {
    const p = PRODUCT_MAP[d[0]];
    addToShelf(p.k, p.n, String(d[1]), addDays(todayISO(), d[2]));
  });
  state.shopping.push({ id: uid(), name: 'Хлеб', k: 'bread', group: 'Хлеб и выпечка', done: false });
  state.shopping.push({ id: uid(), name: 'Кефир', k: 'kefir', group: 'Молочное и яйца', done: false });
  save();
}

/* ================= копия данных ---------- */
// один и тот же разбор для файла из браузера и для файла, выбранного в Android
function applyBackup(text) {
  try {
    const data = JSON.parse(text);
    if (!data || !data.shelf) throw new Error('bad');
    state = Object.assign(JSON.parse(JSON.stringify(DEFAULT_STATE)), data);
    state.settings = Object.assign({ dark: false, showArchive: true, onlyReady: false }, state.settings || {});
    sanitize(state);
    save(); applySettings(); renderAll(); showScreen('shelf');
    toast('Данные загружены');
    return true;
  } catch (e) {
    toast('Файл не подошёл');
    return false;
  }
}
window.__polkaImport = applyBackup;

/* ================= ИНИЦИАЛИЗАЦИЯ ================= */
function init() {
  const d = new Date();
  $('#todayLabel').textContent = WEEKDAYS[d.getDay()] + ' · ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  applySettings();
  renderRecipeChips();
  renderPickChips();
  renderAll();
  const start = (location.hash || '').slice(1);
  const okStart = ['shelf','recipes','shopping','me'].includes(start) ? start : 'shelf';
  paintScreen(okStart);
  try { history.replaceState({ screen: okStart, depth: 0 }, '', '#' + okStart); } catch (e) {}
  if (okStart === 'pick') renderPick();
  if (okStart === 'plan') renderPlan();

  // системная кнопка «назад» на телефоне листает экраны, а не закрывает приложение сразу
  window.addEventListener('popstate', e => {
    const n = (e.state && e.state.screen) || (location.hash || '').slice(1) || 'shelf';
    paintScreen(SCREENS.includes(n) ? n : 'shelf');
    closeSheet();
    stopTimer();
    if (n === 'pick') renderPick();
    if (n === 'plan') renderPlan();
  });

  $$('.tab').forEach(b => b.onclick = () => showScreen(b.dataset.tab));
  $('#btnSettings').onclick = () => showScreen('me');
  $('#btnPick').onclick = () => { pickFilter = ''; renderPickChips(); renderPick(); showScreen('pick', { push: true }); };
  $('#btnPickBack').onclick = () => goBack('shelf');
  $('#btnPlan').onclick = () => { renderPlan(); showScreen('plan', { push: true }); };
  $('#btnPlanBack').onclick = () => goBack('shelf');
  $('#btnPlanBuild').onclick = () => { state.plan = {}; buildPlan(); renderPlan(); renderPlanTeaser(); toast('План собран заново'); };
  $('#btnPlanToShop').onclick = planMissingToShop;
  $('#btnAddProduct').onclick = openAddSheet;
  $('#sheetClose').onclick = closeSheet;
  $('.sheet-bg').onclick = closeSheet;
  $('#addSearch').oninput = e => renderBrowse(e.target.value);
  $('#btnAnotherProduct').onclick = backToBrowse;
  $('#btnSaveProduct').onclick = saveProduct;
  $('#btnClearArchive').onclick = () => { state.shelf = state.shelf.filter(i => daysLeft(i.expires) >= 0); save(); renderAll(); toast('Архив очищен'); };
  $$('.stepper button').forEach(b => b.onclick = () => {
    const step = parseInt(b.dataset.step, 10) || 0;
    const p = qtyParts($('#addQty').value);
    if (!p) { $('#addQty').value = String(Math.max(1, 1 + step)); return; }
    $('#addQty').value = qtyText(Math.max(1, p.n + step), p.u);
  });

  $('#recipeSearch').oninput = e => { recipeQuery = e.target.value; renderRecipes(); };
  const dishNav = $('#dishNav');
  if (dishNav) dishNav.onclick = e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const sc = $('#dishScroller');
    const card = sc.querySelector('.dcard');
    const step = ((card ? card.offsetWidth : 148) + 10) * Number(btn.dataset.dir);
    const target = Math.max(0, Math.min(sc.scrollWidth - sc.clientWidth, sc.scrollLeft + step));
    sc.scrollLeft = target;
  };
  $('#btnRecipeBack').onclick = () => goBack('recipes');
  $('#btnCook').onclick = startCooking;
  $('#btnFav').onclick = () => {
    if (!currentRecipe) return;
    const k = currentRecipe.k;
    if (state.favorites.includes(k)) state.favorites = state.favorites.filter(x => x !== k);
    else state.favorites.push(k);
    save(); openRecipe(k, { replace: true });
  };
  $('#btnBuyMissing').onclick = () => {
    if (!currentRecipe) return;
    let n = 0;
    recipeMatch(currentRecipe).missing.forEach(m => {
      if (!m.optional) { const p = PRODUCT_MAP[m.ing[0]]; if (addShopping(p ? p.n : m.ing[0], m.ing[0], p ? p.c : 'Прочее')) n++; }
    });
    renderShopping();
    toast(n ? 'Добавлено в покупки: ' + n : 'Всё уже в списке');
  };
  $('#btnCookBack').onclick = () => { stopTimer(); goBack('recipe'); };
  $('#btnCookNext').onclick = cookNext;
  $('#btnCookPrev').onclick = () => { if (cookIndex > 0) { cookIndex--; renderCook(); } };
  $('#btnTimerStart').onclick = toggleTimer;
  $('#btnFeed').onclick = feedPet;

  $('#btnShopAdd').onclick = () => {
    const v = $('#shopInput').value.trim();
    if (!v) return;
    const p = PRODUCTS.find(x => x.n.toLowerCase() === v.toLowerCase()) || PRODUCTS.find(x => x.n.toLowerCase().startsWith(v.toLowerCase()));
    addShopping(p ? p.n : v, p ? p.k : null, p ? p.c : 'Прочее');
    $('#shopInput').value = '';
    renderShopping();
    if ($('#shopInput')) $('#shopInput').blur();
  };
  $('#shopInput').onkeydown = e => { if (e.key === 'Enter') $('#btnShopAdd').click(); };
  $('#btnShopClear').onclick = moveBoughtToShelf;

  // голосовой ввод: «молоко, хлеб и яйца» — сразу в список покупок
  const Voice = voiceEngine();
  if (Voice) {
    const vbtn = $('#btnShopVoice');
    vbtn.hidden = false;
    let vrec = null, listening = false;
    const stopVoice = () => { listening = false; vbtn.classList.remove('on'); };
    vbtn.onclick = () => {
      if (listening) { try { vrec.stop(); } catch (e) {} return; }
      try {
        vrec = new Voice();
        vrec.lang = 'ru-RU';
        vrec.interimResults = false;
        vrec.maxAlternatives = 1;
        vrec.onresult = e => {
          const text = (e.results[0] && e.results[0][0].transcript) || '';
          const n = addSpoken(text);
          toast(n ? 'Слышу: «' + text + '» — ' + n + ' ' + plural(n, 'пункт', 'пункта', 'пунктов') + ' в списке' : 'Не разобрала, скажи ещё раз');
        };
        vrec.onerror = ev => {
          toast(ev && ev.error === 'not-allowed' ? 'Микрофон запрещён — разреши в браузере' : 'Микрофон не ответил — впиши текстом');
        };
        vrec.onend = stopVoice;
        listening = true;
        vbtn.classList.add('on');
        vrec.start();
      } catch (e) { stopVoice(); toast('Голосовой ввод здесь недоступен'); }
    };
  }

  $('#darkToggle').onchange = e => { state.settings.dark = e.target.checked; save(); applySettings(); };
  $('#archiveToggle').onchange = e => { state.settings.showArchive = e.target.checked; save(); renderShelf(); };
  $('#onlyReadyToggle').onchange = e => { state.settings.onlyReady = e.target.checked; save(); renderRecipes(); };
  // копия данных: в браузере — файлом, в приложении для Android — через системный диалог
  const NATIVE = (window.PolkaNative && typeof window.PolkaNative.saveBackup === 'function') ? window.PolkaNative : null;
  $('#btnExport').onclick = () => {
    const json = JSON.stringify(state, null, 2);
    const name = 'polka-backup-' + todayISO() + '.json';
    if (NATIVE) {
      try { NATIVE.saveBackup(name, json); return; } catch (e) {}
    }
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    toast('Копия данных скачана');
  };
  $('#btnImport').onclick = () => {
    if (NATIVE && typeof NATIVE.pickBackup === 'function') { NATIVE.pickBackup(); return; }
    $('#importFile').click();
  };
  $('#importFile').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => applyBackup(String(r.result));
    r.readAsText(f);
    $('#importFile').value = '';
  };
  $('#btnReset').onclick = () => {
    if (!confirm('Стереть полку, покупки и историю? Отменить будет нельзя.')) return;
    state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    state.seeded = true;
    save(); applySettings(); renderAll(); showScreen('shelf');
    toast('Всё стёрто');
  };

  // установка на домашний экран
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (isStandalone) {
    document.body.classList.add('standalone');
    if ($('#installCard')) $('#installCard').hidden = true;
  }
  // приложение для Android: ставить нечего, копия данных идёт через систему
  if (window.PolkaNative) {
    document.body.classList.add('native');
    if ($('#installCard')) $('#installCard').hidden = true;
  }
  // по локальному http-адресу браузер установку не предложит — честно предупреждаем
  if (!window.isSecureContext && $('#installNote')) $('#installNote').hidden = false;
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installEvent = e;
    const b = $('#btnInstall');
    if (b) b.hidden = false;
  });
  const installBtn = $('#btnInstall');
  if (installBtn) installBtn.onclick = async () => {
    if (!installEvent) { toast('Открой меню браузера → «Установить приложение»'); return; }
    installEvent.prompt();
    try { await installEvent.userChoice; } catch (e) {}
    installEvent = null;
    installBtn.hidden = true;
  };
  window.addEventListener('appinstalled', () => {
    const b = $('#btnInstall');
    if (b) b.hidden = true;
    toast('Полка установлена');
  });

  // офлайн-кеш и автообновление
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try {
      let hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').then(reg => {
        reg.update().catch(() => {});
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          if (!sw) return;
          sw.addEventListener('statechange', () => {
            if (sw.state === 'installed' && hadController) toast('Обновление готово — перезапусти');
          });
        });
      }).catch(() => {});
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        // новая версия встала на место — один раз тихо перезагружаем страницу
        if (hadController && !window.__polkaReloaded) { window.__polkaReloaded = 1; location.reload(); }
        hadController = true;
      });
    } catch (e) {
      // в WebView service worker не поддерживается — приложению он и не нужен
    }
  }
}

document.addEventListener('DOMContentLoaded', init);
