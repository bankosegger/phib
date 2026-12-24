const $ = (id) => document.getElementById(id);

const loginForm = $('login-form');
const tokenInput = $('token-input');
const errorEl = $('error');
const dashboardEl = $('dashboard');
const logoutBtn = $('logout-btn');
const filterInput = $('filter-input');
const linksBody = $('links-body');
const emptyEl = $('empty');

// sessionStorage so the token is forgotten when the tab closes.
const TOKEN_KEY = 'phib-admin-token';

let links = [];
let sort = { key: 'createdAt', desc: true };

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = !message;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY)}` },
  });
  if (res.status === 401) {
    signOut();
    throw new Error('Wrong admin token.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Something went wrong.');
  }
  return res.status === 204 ? null : res.json();
}

async function load() {
  showError('');
  try {
    ({ links } = await api('/api/admin/links'));
    loginForm.hidden = true;
    dashboardEl.hidden = false;
    logoutBtn.hidden = false;
    render();
  } catch (err) {
    showError(err.message);
  }
}

function signOut() {
  sessionStorage.removeItem(TOKEN_KEY);
  links = [];
  loginForm.hidden = false;
  dashboardEl.hidden = true;
  logoutBtn.hidden = true;
}

function compare(a, b) {
  const x = a[sort.key] ?? '';
  const y = b[sort.key] ?? '';
  const order = typeof x === 'number' ? x - y : String(x).localeCompare(String(y));
  return sort.desc ? -order : order;
}

function render() {
  const total = links.reduce((sum, link) => sum + link.clicks, 0);
  $('stat-links').textContent = links.length.toLocaleString();
  $('stat-clicks').textContent = total.toLocaleString();
  $('stat-unclicked').textContent = links.filter((link) => !link.clicks).length.toLocaleString();

  for (const btn of document.querySelectorAll('.sort-btn')) {
    btn.dataset.active = btn.dataset.sort === sort.key ? (sort.desc ? 'desc' : 'asc') : '';
  }

  const query = filterInput.value.trim().toLowerCase();
  const visible = links
    .filter((link) => !query || `${link.code} ${link.target} ${describeTarget(link)}`.toLowerCase().includes(query))
    .sort(compare);

  linksBody.innerHTML = '';
  for (const link of visible) {
    const tr = document.createElement('tr');

    const codeCell = document.createElement('td');
    const a = document.createElement('a');
    a.href = link.shortUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = link.code;
    codeCell.appendChild(a);

    const targetCell = document.createElement('td');
    targetCell.className = 'admin-target';
    if (link.target) {
      const target = document.createElement('a');
      const shown = link.tweet || link.youtube || link.instagram;
      target.href = shown ? shown.url : link.target;
      target.target = '_blank';
      target.rel = 'noopener';
      target.textContent = describeTarget(link);
      target.title = link.target;
      targetCell.appendChild(target);
    } else {
      // The server couldn't read what was saved, so the link leads nowhere.
      targetCell.classList.add('admin-muted');
      targetCell.textContent = 'Unreadable record';
    }

    const createdCell = document.createElement('td');
    createdCell.className = 'admin-muted';
    if (link.createdAt) {
      const date = new Date(link.createdAt);
      createdCell.textContent = date.toLocaleDateString();
      createdCell.title = date.toLocaleString();
    }

    const clicksCell = document.createElement('td');
    clicksCell.className = 'num';
    clicksCell.textContent = link.clicks.toLocaleString();

    const actionCell = document.createElement('td');
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'delete';
    del.addEventListener('click', () => remove(link, del));
    actionCell.appendChild(del);

    tr.append(codeCell, targetCell, createdCell, clicksCell, actionCell);
    linksBody.appendChild(tr);
  }
  emptyEl.hidden = visible.length > 0;
}

async function remove(link, button) {
  if (!confirm(`Delete ${link.shortUrl}? It will stop working immediately.`)) {
    return;
  }
  button.disabled = true;
  showError('');
  try {
    await api(`/api/admin/links/${encodeURIComponent(link.code)}`, { method: 'DELETE' });
    links = links.filter((item) => item !== link);
    render();
  } catch (err) {
    button.disabled = false;
    showError(err.message);
  }
}

loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sessionStorage.setItem(TOKEN_KEY, tokenInput.value);
  tokenInput.value = '';
  load();
});

$('refresh-btn').addEventListener('click', load);
logoutBtn.addEventListener('click', signOut);
filterInput.addEventListener('input', render);

for (const btn of document.querySelectorAll('.sort-btn')) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.sort;
    sort = { key, desc: sort.key === key ? !sort.desc : key !== 'code' };
    render();
  });
}

if (sessionStorage.getItem(TOKEN_KEY)) {
  load();
}
