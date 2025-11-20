const form = document.getElementById('path-form');
const progressLog = document.getElementById('progress-log');
const pathOutput = document.getElementById('path-output');
const statusLabel = document.getElementById('status');

function addLog(message) {
  const line = document.createElement('div');
  line.className = 'log-line';
  line.textContent = message;
  progressLog.appendChild(line);
  progressLog.scrollTop = progressLog.scrollHeight;
}

function renderPath(path) {
  pathOutput.innerHTML = '';
  if (!path || path.length === 0) {
    pathOutput.textContent = 'No connection found within the search limit.';
    return;
  }

  path.forEach((hop, idx) => {
    const el = document.createElement('div');
    el.className = 'path-hop';
    el.textContent = `${idx + 1}. ${hop}`;
    pathOutput.appendChild(el);
  });
}

async function findPath(from, to) {
  progressLog.innerHTML = '';
  addLog('Starting search...');
  statusLabel.textContent = 'Searching';
  pathOutput.textContent = 'Working...';

  try {
    const response = await fetch(`/api/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    const contentType = response.headers.get('content-type') || '';

    let data;
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      const snippet = text.slice(0, 160).trim();
      throw new Error(`Unexpected response (${response.status}): ${snippet || 'non-JSON payload'}`);
    }

    if (!response.ok) {
      const errorMsg = (data && data.progress?.[data.progress.length - 1]) || `Request failed: ${response.status}`;
      throw new Error(errorMsg);
    }

    (data.progress || []).forEach((line) => addLog(line));
    statusLabel.textContent = data.path ? 'Path found' : 'No path within bounds';
    renderPath(data.path);
  } catch (error) {
    addLog(`Error: ${error.message}`);
    statusLabel.textContent = 'Error';
    pathOutput.textContent = 'An error occurred while searching.';
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const from = document.getElementById('from').value.trim();
  const to = document.getElementById('to').value.trim();
  if (!from || !to) return;
  findPath(from, to);
});
