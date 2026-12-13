const form = document.querySelector('form');
const region = document.querySelector('#region');
const button = form.querySelector('button');
const status = document.querySelector('#status');
const results = document.querySelector('.results');
const rows = results.querySelector('tbody');

async function request(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

try {
  const { regions } = await request('/api/regions');
  const saved = localStorage.getItem('selected-region');
  for (const name of regions) region.add(new Option(name === 'local-test' ? 'Teste local' : name, name));
  if (regions.includes(saved)) region.value = saved;
  region.disabled = button.disabled = regions.length === 0;
  status.textContent = regions.length ? 'Selecione uma região e inicie a medição TCP.' : 'Nenhuma região com endpoints TCP configurados.';
} catch (error) {
  status.textContent = error.message;
}

region.addEventListener('change', () => {
  localStorage.setItem('selected-region', region.value);
  results.hidden = true;
  status.textContent = 'Região selecionada. Pronta para medir.';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  region.disabled = button.disabled = true;
  results.hidden = true;
  status.textContent = 'Medindo…';
  try {
    const { ranking } = await request(`/api/measure?${new URLSearchParams({ region: region.value })}`, { method: 'POST' });
    rows.replaceChildren();
    for (const endpoint of ranking) {
      const row = rows.insertRow();
      const ms = (value) => value === null ? '—' : `${value} ms`;
      for (const value of [endpoint.name, ms(endpoint.latencyMs), ms(endpoint.jitterMs), `${endpoint.lossPct}%`]) {
        row.insertCell().textContent = value;
      }
    }
    results.hidden = false;
    const best = ranking.find((endpoint) => endpoint.reachable);
    status.textContent = best ? `Melhor endpoint observado · ${best.name}` : 'Nenhum endpoint aceitou conexão TCP.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    region.disabled = button.disabled = false;
  }
});
