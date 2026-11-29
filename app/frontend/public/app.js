
const list = document.getElementById('list');
const form = document.getElementById('form');
const input = document.getElementById('name');
const message = document.getElementById('message');

// Backend identity display
function updateBackendInfo(res) {
  const indicator = document.getElementById('backend-info');

  if (!indicator) return;

  const backendName = res.headers.get('X-Backend-Name');
  const backendVersion = res.headers.get('X-Backend-Version');
  const backendPod = res.headers.get('X-Backend-Pod');

  if (!backendName) return;

  indicator.textContent =
    `${backendName} | ${backendVersion || 'unknown'} | Pod: ${backendPod || 'unknown'}`;

  indicator.className =
    backendVersion === 'v2' ? 'canary' : 'stable';
}

// Common API function
async function api(url, options) {
  const res = await fetch(url, options);

  updateBackendInfo(res);

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Error ${res.status}`);
  }

  return res.status === 204 ? null : res.json();
}

// Common error handling
async function run(action) {
  try {
    message.textContent = '';
    await action();
  } catch (err) {
    message.textContent = err.message;
  }
}

// Load all items
async function load() {
  const items = await api('/api/items');

  list.replaceChildren(...items.map((item) => {
    const li = document.createElement('li');

    const text = document.createElement('span');
    text.textContent = item.name;

    const btn = document.createElement('button');
    btn.textContent = 'Delete';
    btn.className = 'delete';

    btn.onclick = () => run(async () => {
      await api(`/api/items/${item._id}`, {
        method: 'DELETE',
      });

      await load();
    });

    li.append(text, btn);

    return li;
  }));

  if (!items.length) {
    message.textContent = 'Abhi koi data nahi hai.';
  }
}

// Add new item
form.addEventListener('submit', (event) => {
  event.preventDefault();

  run(async () => {
    await api('/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: input.value,
      }),
    });

    input.value = '';
    await load();
  });
});

// Initial data load
run(load);

// Frontend Pod information
run(async () => {
  const info = await api('/info');

  document.getElementById('info').textContent =
    `Frontend Pod: ${info.pod} | Version: ${info.version}`;
});

