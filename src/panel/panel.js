const form = document.querySelector('form');
const game = document.querySelector('#game');
const region = document.querySelector('#region');
const button = form.querySelector('button');
const status = document.querySelector('#status');
const results = document.querySelector('.results');
const rows = results.querySelector('tbody');
const capture = document.querySelector('#capture');
const captureStatus = document.querySelector('#capture-status');
const captureResults = document.querySelector('#capture-results');
const loadCapture = document.querySelector('#load-capture');
const save = document.querySelector('#save-endpoint');
const saveStatus = document.querySelector('#save-status');

async function request(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

let measurable = [];
const regionKey = () => game.value === 'arena' ? 'selected-region' : `selected-region-${game.value}`;

function updateRegion() {
  button.disabled = !measurable.includes(region.value);
  status.textContent = button.disabled ? 'Configure um endpoint TCP para medir esta região.' : 'Região selecionada. Pronta para medir.';
}

async function loadRegions() {
  game.disabled = region.disabled = button.disabled = true;
  results.hidden = true;
  region.replaceChildren();
  const data = await request(`/api/regions?${new URLSearchParams({ game: game.value })}`);
  const { regions } = data;
  measurable = data.measurable;
  const saved = localStorage.getItem(regionKey());
  for (const name of regions) region.add(new Option(name === 'local-test' ? 'Teste local' : name, name));
  if (regions.includes(saved)) region.value = saved;
  region.disabled = regions.length === 0;
  updateRegion();
}

try {
  const data = await request('/api/games');
  for (const entry of data.games) game.add(new Option(entry.name, entry.id));
  const saved = localStorage.getItem('selected-game');
  game.value = data.games.some(({ id }) => id === saved) ? saved : data.defaultGame;
  await loadRegions();
} catch (error) {
  status.textContent = error.message;
} finally {
  game.disabled = !game.options.length;
}

game.addEventListener('change', async () => {
  localStorage.setItem('selected-game', game.value);
  captureResults.replaceChildren();
  save.reset();
  try {
    await loadRegions();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    game.disabled = false;
  }
});

loadCapture.addEventListener('click', async () => {
  loadCapture.disabled = true;
  try {
    const { processes, interfaces } = await request('/api/capture-options');
    for (const [field, entries] of [['pid', processes], ['interface', interfaces]]) {
      const select = capture.elements[field];
      select.replaceChildren(new Option('Selecione…', ''));
      for (const item of entries) select.add(new Option(`${item.name} (${item.id})`, item.id));
    }
    capture.hidden = false;
    captureStatus.textContent = interfaces.length ? '' : 'Nenhuma interface disponível para captura.';
  } catch (error) {
    captureStatus.textContent = error.message;
  } finally {
    loadCapture.disabled = false;
  }
});

capture.addEventListener('submit', async (event) => {
  event.preventDefault();
  const selectedGame = game.value;
  const params = new URLSearchParams(new FormData(capture));
  params.set('game', selectedGame);
  capture.querySelector('button').disabled = true;
  captureResults.replaceChildren();
  captureStatus.textContent = 'Capturando cabeçalhos…';
  try {
    const { endpoints } = await request(`/api/discover?${params}`, { method: 'POST' });
    if (game.value !== selectedGame) {
      captureStatus.textContent = 'Captura concluída para o jogo selecionado no início.';
      return;
    }
    captureStatus.textContent = endpoints.length ? 'Destinos observados' : 'Nenhum destino associado ao processo.';
    for (const endpoint of endpoints) {
      const item = document.createElement('li');
      item.textContent = `${endpoint.host} · ${endpoint.port}/${endpoint.protocol.toUpperCase()} · ${endpoint.packets} pacotes `;
      if (endpoint.protocol === 'tcp') {
        const use = document.createElement('button');
        use.textContent = 'Usar';
        use.addEventListener('click', () => {
          save.elements.host.value = endpoint.host;
          save.elements.port.value = endpoint.port;
          save.elements.region.value = region.value === 'local-test' ? '' : region.value;
          save.elements.region.focus();
        });
        item.append(use);
      }
      captureResults.append(item);
    }
  } catch (error) {
    captureStatus.textContent = error.message;
  } finally {
    capture.querySelector('button').disabled = false;
  }
});

save.addEventListener('submit', async (event) => {
  event.preventDefault();
  const selectedGame = game.value;
  const params = new URLSearchParams(new FormData(save));
  params.set('game', selectedGame);
  const submit = save.querySelector('button');
  submit.disabled = true;
  try {
    const saved = await request(`/api/endpoint?${params}`, { method: 'POST' });
    if (game.value === selectedGame) {
      localStorage.setItem(regionKey(), saved.region);
      await loadRegions().finally(() => { game.disabled = false; });
    }
    saveStatus.textContent = 'Endpoint salvo.';
  } catch (error) {
    saveStatus.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

region.addEventListener('change', () => {
  localStorage.setItem(regionKey(), region.value);
  results.hidden = true;
  updateRegion();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  game.disabled = region.disabled = button.disabled = true;
  results.hidden = true;
  status.textContent = 'Medindo…';
  try {
    const { ranking } = await request(`/api/measure?${new URLSearchParams({ game: game.value, region: region.value })}`, { method: 'POST' });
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
    game.disabled = region.disabled = button.disabled = false;
  }
});
