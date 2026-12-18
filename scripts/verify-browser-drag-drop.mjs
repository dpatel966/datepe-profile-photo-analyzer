// Browser-level upload smoke check. Requires Microsoft Edge/Chrome with CDP enabled on port 9223.
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const targets = await fetch('http://localhost:9223/json/list').then((response) => response.json());
const page = targets.find((target) => target.type === 'page' && target.url.startsWith('http://localhost:5173/'));
if (!page) throw new Error('Open DatePe in the CDP-enabled browser before running this check.');

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) reject(new Error(message.error.message));
  else resolve(message.result);
});

const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});

await send('Page.enable');
await send('Page.navigate', { url: 'http://localhost:5173/' });
await sleep(1500);

const expression = `new Promise((resolve) => {
  const dropzone = document.querySelector('[aria-label="Upload photos by dragging and dropping"]');
  if (!dropzone) return resolve({ ok: false, reason: 'dropzone-not-found' });
  const canvas = document.createElement('canvas');
  canvas.width = 420; canvas.height = 560;
  const context = canvas.getContext('2d');
  context.fillStyle = '#e8eddf'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#91aa9a'; context.fillRect(35, 35, 350, 490);
  context.fillStyle = '#d6b58c'; context.beginPath(); context.arc(210, 205, 80, 0, Math.PI * 2); context.fill();
  context.fillStyle = '#607d6e'; context.fillRect(120, 285, 180, 210);
  canvas.toBlob((blob) => {
    const file = new File([blob], 'browser-drag-drop-fixture.png', { type: 'image/png' });
    const transfer = new DataTransfer(); transfer.items.add(file);
    for (const type of ['dragenter', 'dragover', 'drop']) {
      dropzone.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }
    setTimeout(() => resolve({
      ok: document.querySelectorAll('.photo-preview').length === 1,
      counter: document.querySelector('.count-pill')?.innerText?.replace(/\\s+/g, ' ').trim(),
      previewAlt: document.querySelector('.photo-preview')?.alt,
      errorVisible: Boolean(document.querySelector('[role="alert"]')),
      imageType: file.type,
      imageBytes: file.size,
    }), 300);
  }, 'image/png');
})`;

const evaluated = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
const result = evaluated.result?.value;
if (!result?.ok) {
  socket.close();
  throw new Error(`Browser drag-and-drop failed: ${JSON.stringify(result)}`);
}

// Leave a clean DatePe page open for the user's manual testing.
await send('Page.reload', { ignoreCache: true });
await sleep(1200);
socket.close();
console.log(JSON.stringify({ status: 'PASS', method: 'Browser DragEvent + DataTransfer with an in-browser generated PNG', ...result }));
