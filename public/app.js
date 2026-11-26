const canvas = document.querySelector('#chart');
const measureSelect = document.querySelector('#measure');
const scopeSelect = document.querySelector('#scope');
const statusEl = document.querySelector('#status');
const emptyEl = document.querySelector('#empty');
const plannerForm = document.querySelector('#planner-form');
const plannerStatus = document.querySelector('#planner-status');
const suggestionsEl = document.querySelector('#suggestions');
const namedPipeForm = document.querySelector('#named-pipe-form');
const namedPipeStatus = document.querySelector('#pipe-status');
const namedPipeResults = document.querySelector('#pipe-results');
const nf = new Intl.NumberFormat('sl-SI');
const percentFormat = new Intl.NumberFormat('sl-SI', { maximumFractionDigits: 1 });
let dataset;
let chart;
let activeRows = [];
let activeMeasure;
let activeYear;

namedPipeForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = document.querySelector('#pipe-submit');
  const form = new FormData(namedPipeForm);
  button.disabled = true;
  namedPipeStatus.textContent = 'Pošiljam zahtevek strežniškemu procesu …';
  namedPipeStatus.classList.remove('status-warning');

  try {
    const response = await fetch('/api/named-pipe-analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        year: form.get('year'),
        measureIndex: Number(form.get('measureIndex')),
        scope: form.get('scope'),
      }),
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Napaka ${response.status}`);
    renderNamedPipeResult(result);
    namedPipeStatus.textContent = `Odgovor prejet prek poimenovane cevi · ${new Date(result.calculatedAt).toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (error) {
    namedPipeResults.replaceChildren();
    namedPipeResults.hidden = true;
    namedPipeStatus.textContent = `${error.message} Zahtevek lahko poskusite znova.`;
    namedPipeStatus.classList.add('status-warning');
  } finally {
    button.disabled = false;
  }
});

function renderNamedPipeResult(result) {
  const heading = document.createElement('h3');
  heading.textContent = `Največje vrednosti: ${result.measure.toLocaleLowerCase('sl-SI')} · ${result.year}`;
  const summary = document.createElement('p');
  summary.className = 'pipe-summary';
  summary.textContent = `Skupaj ${nf.format(result.total)} · ${result.categoryCount} kategorij${result.previousYear ? ` · primerjava z letom ${result.previousYear}` : ' · prikazan delež zvrsti v izbranem letu'}`;
  const list = document.createElement('ol');
  list.className = 'pipe-category-list';

  for (const category of result.topCategories) {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = category.type;
    const current = document.createElement('span');
    current.textContent = `${nf.format(category.value)} ${result.measure.toLocaleLowerCase('sl-SI')}`;
    item.append(name, current);

    const comparison = document.createElement('small');
    if (category.previousValue === null) comparison.textContent = `Delež: ${percentFormat.format(category.sharePercent)} %${result.previousYear ? ' · prejšnje leto: ni podatka' : ''}`;
    else {
      const sign = category.change > 0 ? '+' : '';
      const percent = category.changePercent === null ? '' : ` (${sign}${nf.format(category.changePercent)} %)`;
      comparison.textContent = `${result.previousYear}: ${nf.format(category.previousValue)} · sprememba ${sign}${nf.format(category.change)}${percent} · delež ${percentFormat.format(category.sharePercent)} %`;
    }
    item.append(comparison);
    list.append(item);
  }

  namedPipeResults.replaceChildren(heading, summary, list);
  namedPipeResults.hidden = false;
}

const localDate = new Date();
const dateInput = document.querySelector('#event-date');
dateInput.min = new Date(localDate.getTime() - localDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
dateInput.value = dateInput.min;

plannerForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = document.querySelector('#planner-submit');
  button.disabled = true;
  plannerStatus.textContent = 'Pripravljam predloge …';
  suggestionsEl.hidden = true;
  suggestionsEl.replaceChildren();
  const form = new FormData(plannerForm);
  try {
    const response = await fetch('/api/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(form.entries())),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Napaka ${response.status}`);
    renderSuggestions(result);
    plannerStatus.textContent = `Pripravljenih predlogov: ${result.predlogi.length} · ${result.lokacija} · ${result.datum}`;
  } catch (error) {
    plannerStatus.textContent = error.message;
    plannerStatus.classList.add('status-warning');
  } finally {
    button.disabled = false;
  }
});

function renderSuggestions(result) {
  const heading = document.createElement('h3');
  heading.textContent = `${result.vrstaDogodka} v ${result.lokacija}`;
  const cards = result.predlogi.map((idea, index) => {
    const card = document.createElement('article');
    card.className = 'suggestion-card';
    const number = document.createElement('span');
    number.className = 'suggestion-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const title = document.createElement('h4');
    title.textContent = idea.naslov;
    const description = document.createElement('p');
    description.textContent = idea.opis;
    const meta = document.createElement('span');
    meta.className = 'suggestion-meta';
    meta.textContent = `${idea.trajanje_min} min · ${idea.okolje}`;
    card.append(number, title, description, meta);
    return card;
  });
  const note = document.createElement('p');
  note.className = 'suggestion-note';
  note.textContent = result.opomba;
  suggestionsEl.append(heading, ...cards, note);
  suggestionsEl.hidden = false;
}

function selectedMeasure() {
  return Number(measureSelect.value || 0);
}

function renderChart() {
  if (!dataset) return;
  const measureIndex = selectedMeasure();
  const measure = activeMeasure || dataset.measures[measureIndex];
  const year = activeYear || dataset.years.at(-1);
  const rows = activeRows;

  document.querySelector('#legend-label').textContent = measure;
  document.querySelector('#summary-label').textContent = measure;
  document.querySelector('#summary-year').textContent = year;
  document.querySelector('#summary-total').textContent = nf.format(rows.reduce((sum, row) => sum + row.value, 0));
  emptyEl.hidden = rows.length > 0;
  canvas.hidden = rows.length === 0;
  if (!rows.length) {
    chart?.destroy();
    chart = null;
    return;
  }
  canvas.style.height = `${Math.max(280, rows.length * 34)}px`;
  canvas.setAttribute('aria-label', `${measure} po ${scopeSelect.value === 'all' ? 'vseh vrstah prireditev' : 'glasbenih zvrsteh'} v Sloveniji, ${year}`);
  if (chart) {
    chart.data.labels = rows.map(row => row.type);
    chart.data.datasets[0].label = measure;
    chart.data.datasets[0].data = rows.map(row => row.value);
    chart.update('none');
    return;
  }
  chart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: rows.map(row => row.type),
      datasets: [{
        label: measure,
        data: rows.map(row => row.value),
        backgroundColor: '#c9afe3',
        hoverBackgroundColor: '#b995d5',
        borderRadius: 5,
        barThickness: 18,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: context => `${measure}: ${nf.format(context.parsed.x)}` } },
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: 'rgba(103,78,120,.13)' },
          ticks: { color: '#83738e', callback: value => nf.format(value) },
        },
        y: {
          grid: { display: false },
          ticks: { color: '#655570', font: { family: 'DM Sans', size: 11 } },
        },
      },
    },
  });
}

async function loadUnaryChart() {
  const params = new URLSearchParams({ measureIndex: String(selectedMeasure()), scope: scopeSelect.value });
  const response = await fetch(`/api/chart-data?${params}`, { cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Napaka ${response.status}`);
  activeRows = result.rows;
  activeMeasure = result.measure;
  activeYear = result.year;
  renderChart();
  statusEl.textContent = `Podatki prejeti z gRPC klicem · ${result.rows.length} vrst.`;
  statusEl.classList.remove('status-warning');
}

async function loadStreamChart() {
  const params = new URLSearchParams({ measureIndex: String(selectedMeasure()), scope: scopeSelect.value });
  const response = await fetch(`/api/chart-stream?${params}`, { cache: 'no-store' });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || `Napaka ${response.status}`);
  }
  activeRows = [];
  activeMeasure = dataset.measures[selectedMeasure()];
  activeYear = dataset.years.at(-1);
  chart?.destroy();
  chart = null;
  renderChart();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  while (true) {
    const { value, done } = await reader.read();
    pending += decoder.decode(value || new Uint8Array(), { stream: !done });
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      activeMeasure = row.measure;
      activeYear = row.year;
      activeRows.push({ type: row.type, value: row.value });
      renderChart();
      statusEl.textContent = `gRPC pretakanje podatkov · prejetih ${activeRows.length} vrst …`;
      statusEl.classList.remove('status-warning');
    }
    if (done) break;
  }
  if (pending.trim()) {
    const row = JSON.parse(pending);
    activeRows.push({ type: row.type, value: row.value });
    activeMeasure = row.measure;
    activeYear = row.year;
    renderChart();
  }
  statusEl.textContent = `gRPC pretakanje končano · ${activeRows.length} vrst.`;
}

async function load() {
  try {
    const [datasetResponse, measuresResponse] = await Promise.all([
      fetch('/api/prireditve', { cache: 'no-store' }),
      fetch('/api/measures', { cache: 'no-store' }),
    ]);
    const [data, measuresData] = await Promise.all([datasetResponse.json(), measuresResponse.json()]);
    if (!datasetResponse.ok) throw new Error(data.error || `Napaka ${datasetResponse.status}`);
    if (!measuresResponse.ok) throw new Error(measuresData.error || `Napaka ${measuresResponse.status}`);
    dataset = data;
    const pipeYearSelect = document.querySelector('#pipe-year');
    pipeYearSelect.replaceChildren(...dataset.years.map(year => {
      const option = document.createElement('option');
      option.value = year;
      option.textContent = year;
      return option;
    }));
    pipeYearSelect.value = dataset.years.at(-1);
    const pipeMeasureSelect = document.querySelector('#pipe-measure');
    pipeMeasureSelect.replaceChildren(...measuresData.measures.map((measure, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = measure;
      return option;
    }));
    measureSelect.replaceChildren(...measuresData.measures.map((measure, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = measure;
      return option;
    }));
    measureSelect.disabled = false;
    measureSelect.addEventListener('change', () => loadUnaryChart().catch(showChartError));
    scopeSelect.addEventListener('change', () => loadStreamChart().catch(showChartError));
    document.querySelector('#source-link').href = dataset.sourceUrl;
    document.querySelector('#updated').textContent = dataset.zivVir
      ? `Osveženo ob ${new Date(dataset.osvezeno).toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}`
      : 'Prikazana je lokalna kopija PC-Axis';
    statusEl.textContent = dataset.zivVir ? 'Podatki so osveženi ob nalaganju.' : dataset.opozorilo;
    statusEl.classList.toggle('status-warning', !dataset.zivVir);
    await loadUnaryChart();
  } catch (error) {
    statusEl.textContent = `Podatkov ni bilo mogoče naložiti: ${error.message}`;
    statusEl.classList.add('status-warning');
  }
}

function showChartError(error) {
  statusEl.textContent = `Pridobivanje grafa prek gRPC ni uspelo: ${error.message}`;
  statusEl.classList.add('status-warning');
}

load();
