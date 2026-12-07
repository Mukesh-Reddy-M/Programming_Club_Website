// Carve passages between odd-coordinate rooms. Every room joins the
// existing tree exactly once, so the exit always has a path from spawn.
function carveMaze(size) {
  const cells = Array(size * size).fill(false);
  const stack = [size + 1];
  cells[stack[0]] = true;
  while (stack.length) {
    const here = stack[stack.length - 1];
    const x = here % size, y = Math.floor(here / size);
    const options = [];
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = x + dx * 2, ny = y + dy * 2;
      if (nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && !cells[ny * size + nx]) {
        options.push(ny * size + nx);
      }
    }
    if (!options.length) { stack.pop(); continue; }
    const next = options[Math.floor(Math.random() * options.length)];
    cells[(here + next) / 2] = cells[next] = true;
    stack.push(next);
  }
  return cells;
}

function createMazeRunner(card, updateStats) {
  const panel = document.querySelector('#maze');
  const grid = document.querySelector('#maze-grid');
  const message = document.querySelector('#maze-status');
  const next = document.querySelector('#maze-next');
  const pause = document.querySelector('#pause');
  const [score, best] = document.querySelectorAll('.hud b');
  const pad = [...document.querySelectorAll('.controls button')];
  const storageKey = 'pc.blockArcade.maze.v1';
  let record = { best: 0, clears: 0, seconds: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Object.keys(record).every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) record = saved;
  } catch { /* Private browsing can disable storage. */ }

  function showRecord() {
    if (!record.clears) return;
    card.querySelector('.card-info p').textContent = 'Best: Lv ' + record.best;
    updateStats('maze', record.clears, record.seconds, 'Lv ' + record.best);
  }
  showRecord();
  let cells, size, level, player, exit, state, started, elapsed;
  function beginLevel() {
    size = Math.min(9 + 2 * level, 25);
    cells = carveMaze(size);
    player = size + 1;
    exit = size * size - size - 2;
    grid.style.setProperty('--maze-size', size);
    grid.replaceChildren(...cells.map(open => {
      const tile = document.createElement('i');
      tile.className = open ? 'passage' : 'wall';
      tile.setAttribute('aria-hidden', 'true');
      return tile;
    }));
    grid.children[player].classList.add('rover');
    grid.children[exit].classList.add('beacon');
    score.textContent = 'Lv ' + level;
    best.textContent = record.best ? 'Lv ' + record.best : '--';
    state = 'playing';
    started = performance.now();
    elapsed = 0;
    message.textContent = 'Level ' + level + ' · Find the beacon.';
    next.hidden = true;
    pause.disabled = false;
    pause.textContent = 'Pause';
    pause.setAttribute('aria-pressed', 'false');
    grid.focus();
  }

  function move(direction) {
    if (state !== 'playing') return;
    const step = { Up: -size, Left: -1, Down: size, Right: 1 }[direction];
    if (!cells[player + step]) return;
    grid.children[player].classList.remove('rover');
    player += step;
    grid.children[player].classList.add('rover');
    if (player !== exit) return;
    state = 'cleared';
    record.clears++;
    record.best = Math.max(level, record.best);
    record.seconds += Math.round((elapsed + performance.now() - started) / 1000);
    try { localStorage.setItem(storageKey, JSON.stringify(record)); } catch { /* Keep the in-memory record. */ }
    showRecord();
    best.textContent = 'Lv ' + record.best;
    message.textContent = 'Level ' + level + ' cleared!';
    pause.disabled = true;
    next.hidden = false;
    next.focus();
  }
  const keys = { ArrowUp: 'Up', w: 'Up', ArrowDown: 'Down', s: 'Down', ArrowLeft: 'Left', a: 'Left', ArrowRight: 'Right', d: 'Right' };
  grid.addEventListener('keydown', event => {
    const dir = keys[event.key] || keys[event.key.toLowerCase()];
    if (!dir || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    move(dir);
  });
  pad.slice(0, 4).forEach(button => button.addEventListener('click', () => move(button.getAttribute('aria-label'))));
  next.addEventListener('click', () => { if (state === 'cleared') { level++; beginLevel(); } });

  function start() {
    level = 1;
    panel.hidden = false;
    pad.forEach((button, i) => { button.hidden = i >= 4; button.disabled = i >= 4; });
    beginLevel();
  }
  function togglePause() {
    if (state !== 'paused' && state !== 'playing') return;
    const resumed = state === 'paused';
    if (resumed) started = performance.now();
    else elapsed += performance.now() - started;
    state = resumed ? 'playing' : 'paused';
    pause.textContent = resumed ? 'Pause' : 'Resume';
    pause.setAttribute('aria-pressed', String(!resumed));
    message.textContent = resumed ? 'Find the beacon.' : 'Maze paused.';
    if (resumed) grid.focus();
  }
  function close() {
    state = 'closed';
    panel.hidden = true;
    pause.disabled = false;
    score.textContent = '0';
    best.textContent = '--';
    pad.forEach(button => { button.hidden = false; button.disabled = true; });
  }
  return { start, togglePause, close };
}
