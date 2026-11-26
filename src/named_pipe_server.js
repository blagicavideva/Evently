const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const PIPE_PATH = process.env.EVENTLY_PIPE_PATH || (process.platform === 'win32'
  ? '\\\\.\\pipe\\evently-concert-analysis'
  : path.join(os.tmpdir(), 'evently-concert-analysis.sock'));
const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;

function numericValue(row, year) {
  const point = row.values?.find(value => String(value.year) === String(year));
  if (!point || point.hasValue === false || point.value === null || point.value === undefined) return null;
  const value = Number(point.value);
  return Number.isFinite(value) ? value : null;
}

function analyze(request) {
  const dataset = request?.dataset;
  const query = request?.query;
  if (!dataset || !query || !Array.isArray(dataset.years) || !Array.isArray(dataset.measures) || !Array.isArray(dataset.rows)) {
    throw new Error('Zahtevek nima pričakovanih podatkov PC-Axis.');
  }

  const year = String(query.year || '');
  const yearIndex = dataset.years.findIndex(value => String(value) === year);
  if (yearIndex < 0) throw new Error('Izbrano leto ni na voljo v podatkih.');

  const measureIndex = Number(query.measureIndex);
  if (!Number.isInteger(measureIndex) || measureIndex < 0 || measureIndex >= dataset.measures.length) {
    throw new Error('Izbrana meritev ni na voljo.');
  }
  const scope = query.scope === 'all' ? 'all' : 'music';
  const measure = dataset.measures[measureIndex];
  const previousYear = yearIndex > 0 ? String(dataset.years[yearIndex - 1]) : null;

  const rows = dataset.rows
    .filter(row => row.measure === measure)
    .filter(row => Number(row.typeIndex) > 0 && (scope === 'all' || Number(row.typeIndex) <= 10))
    .map(row => {
      const value = numericValue(row, year);
      const previousValue = previousYear ? numericValue(row, previousYear) : null;
      const change = value !== null && previousValue !== null ? value - previousValue : null;
      return {
        type: row.type,
        value,
        previousValue,
        change,
        changePercent: change !== null && previousValue !== 0 ? (change / previousValue) * 100 : null,
      };
    })
    .filter(row => row.value !== null)
    .sort((a, b) => b.value - a.value);

  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return {
    measure,
    year,
    previousYear,
    scope,
    categoryCount: rows.length,
    total,
    topCategories: rows.slice(0, 5).map(row => ({
      ...row,
      sharePercent: total > 0 ? (row.value / total) * 100 : 0,
    })),
    calculatedAt: new Date().toISOString(),
  };
}

const server = net.createServer(socket => {
  socket.setEncoding('utf8');
  socket.setTimeout(15000, () => socket.destroy(new Error('Zahtevek je potekel.')));
  let buffer = '';
  let handled = false;

  socket.on('data', chunk => {
    if (handled) return;
    buffer += chunk;
    if (Buffer.byteLength(buffer, 'utf8') > MAX_MESSAGE_BYTES) {
      handled = true;
      socket.end(`${JSON.stringify({ error: 'Zahtevek je prevelik.' })}\n`);
      return;
    }
    const newline = buffer.indexOf('\n');
    if (newline < 0) return;
    handled = true;
    try {
      const request = JSON.parse(buffer.slice(0, newline));
      socket.end(`${JSON.stringify({ result: analyze(request) })}\n`);
    } catch (error) {
      socket.end(`${JSON.stringify({ error: error.message || 'Analize ni bilo mogoče izvesti.' })}\n`);
    }
  });
});

server.on('error', error => {
  console.error(`Named Pipes strežnik: ${error.message}`);
  process.exitCode = 1;
});

server.listen(PIPE_PATH, () => {
  console.log(`Named Pipes strežnik posluša na ${PIPE_PATH}`);
});

function stop() {
  server.close(() => {
    if (process.platform !== 'win32') {
      try { require('node:fs').unlinkSync(PIPE_PATH); } catch (error) {
        if (error.code !== 'ENOENT') console.error(`Cev ni bila odstranjena: ${error.message}`);
      }
    }
    process.exit(0);
  });
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
