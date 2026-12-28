import { accessChecks, getText, providers, redact } from '/providers.js';

function addRow(tableId, label, good, verdict, detail) {
  const tr = document.querySelector(`#${tableId} tbody`).insertRow();
  tr.insertCell().textContent = label;
  const v = tr.insertCell(); v.textContent = verdict; v.className = good ? 'yes' : 'no';
  tr.insertCell().textContent = detail;
}

const keys = await (await fetch('/local/keys.json')).json();
const securities = await (await fetch('/local/securities.json')).json();

await Promise.all(accessChecks.map(async (c) => {
  try {
    const { status } = await getText(c.url);
    addRow('access', c.label, true, 'Yes', c.real ? `Real data received (HTTP ${status})` : `Answer readable (HTTP ${status}, no key used)`);
  } catch (e) {
    addRow('access', c.label, false, 'Blocked', c.real ? e.message : `${e.message}. This was an error answer without a real key, so confirm in step 2`);
  }
}));
document.body.dataset.access = 'done';

const ready = Object.keys(providers).filter((id) => keys[id]);
document.querySelector('#keyinfo').textContent = ready.length
  ? `Keys found for: ${ready.map((id) => providers[id].label).join(', ')}.`
  : 'No keys yet. Paste them into private/keys.json, save, and reload this page.';
const button = document.querySelector('#go');
button.disabled = !ready.length;

button.onclick = async () => {
  button.disabled = true;
  // Browser access is the same for every security, so one ETF and one stock are enough and save your daily limit.
  const two = [securities.find((s) => s.kind === 'etf'), securities.find((s) => s.us)];
  await Promise.all(ready.map(async (id) => {
    try {
      const rows = await providers[id].prices(two, keys[id]);
      const good = rows.filter((r) => r.ok);
      const detail = good.length
        ? good.map((r) => `${r.isin} ${r.source}: ${r.price} ${r.currency ?? '(currency not given)'} on ${r.date}`).join('; ')
        : [...new Set(rows.map((r) => r.note))].join('; ');
      addRow('real', providers[id].label, good.length > 0, good.length ? 'Works' : 'No data', redact(detail, keys));
    } catch (e) { addRow('real', providers[id].label, false, 'Failed', redact(e.message, keys)); }
  }));
  document.body.dataset.real = 'done';
};
