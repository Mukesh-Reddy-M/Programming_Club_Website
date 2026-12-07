// The tail vacates its square on a normal move, so the head can enter it.
function nextSnakeBody(body, direction, food, gold, width) {
  const head = body[0], next = head + direction;
  if (next < 0 || next >= width * width ||
      (Math.abs(direction) === 1 && Math.floor(next / width) !== Math.floor(head / width))) return null;
  const eating = next === food;
  const keep = eating && !gold ? body.length : body.length - 1;
  if (body.slice(0, keep).includes(next)) return null;
  const length = eating && gold ? Math.max(2, keep - 2) : keep;
  return [next, ...body.slice(0, length)];
}

function createSnake(card, updateStats) {
  const width = 16;
  const panel = document.querySelector('#snake');
  const grid = document.querySelector('#snake-grid');
  const status = document.querySelector('#snake-status');
  const pause = document.querySelector('#pause');
  const [score, best] = document.querySelectorAll('.hud b');
  const pad = [...document.querySelectorAll('.controls button')];
  const key = 'pc.blockArcade.snake.v1';
  const record = { rounds: 0, seconds: 0, best: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Object.keys(record).every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) {
      Object.assign(record, saved);
    }
  } catch { /* Scores remain available for this visit. */ }
  function report() {
    if (!record.rounds) return;
    card.querySelector('.card-info p').textContent = 'Best: ' + record.best;
    updateStats('snake', record.rounds, record.seconds, record.best + ' snake pts');
  }
  report();

  const tiles = Array.from({ length: width * width }, () => document.createElement('i'));
  grid.replaceChildren(...tiles);
  let body, direction, queue, food, packets, points, phase, timer, since, elapsed;
  const gold = () => packets % 4 === 3;
  function placeFood() {
    const free = tiles.map((_, i) => i).filter(i => !body.includes(i));
    return free[Math.floor(Math.random() * free.length)];
  }
  function render() {
    tiles.forEach(tile => { tile.className = ''; });
    body.forEach(i => { tiles[i].className = 'segment'; });
    tiles[body[0]].className = 'head';
    if (food !== undefined) tiles[food].className = gold() ? 'packet gold' : 'packet';
    score.textContent = points;
    best.textContent = record.rounds || points ? Math.max(record.best, points) : '--';
  }
  function save() {
    clearTimeout(timer);
    if (phase !== 'running' && phase !== 'paused') return;
    if (phase === 'running') elapsed += performance.now() - since;
    record.rounds++;
    record.seconds += Math.round(elapsed / 1000);
    record.best = Math.max(points, record.best);
    try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Keep session record. */ }
    report();
  }
  function finish(message) {
    save();
    phase = 'finished';
    pause.disabled = true;
    status.textContent = message + ' Score: ' + points + '.';
    render();
    document.querySelector('#restart').focus();
  }
  function schedule() {
    timer = setTimeout(step, Math.max(105, 240 - packets * 5));
  }
  function step() {
    if (phase !== 'running') return;
    direction = queue.shift() ?? direction;
    const next = nextSnakeBody(body, direction, food, gold(), width);
    if (!next) return finish('Signal lost!');
    body = next;
    if (body[0] === food) {
      points += gold() ? 30 : 10;
      packets++;
      food = placeFood();
      if (food === undefined) return finish('Board cleared!');
      status.textContent = gold() ? 'Gold packet available.' : 'Packet collected.';
    }
    render();
    schedule();
  }
  function steer(dir) {
    if (phase !== 'ready' && phase !== 'running') return;
    const last = queue[queue.length - 1] ?? direction;
    if (dir === -last || queue.length === 2) return;
    if (dir !== last) queue.push(dir);
    if (phase === 'ready') {
      phase = 'running';
      since = performance.now();
      pause.disabled = false;
      status.textContent = 'Collect the pink packet.';
      step();
    }
  }
  const keys = { arrowup: -width, w: -width, arrowdown: width, s: width, arrowleft: -1, a: -1, arrowright: 1, d: 1 };
  grid.addEventListener('keydown', e => {
    const dir = keys[e.key.toLowerCase()];
    if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) steer(dir);
  });
  pad.slice(0, 4).forEach(b => b.addEventListener('click', () => steer(keys['arrow' + b.getAttribute('aria-label').toLowerCase()])));
  function start() {
    save();
    phase = 'ready';
    body = [136, 135, 134];
    direction = 1;
    queue = [];
    points = packets = elapsed = 0;
    food = placeFood();
    panel.hidden = false;
    pause.disabled = true;
    pause.textContent = 'Pause';
    pause.setAttribute('aria-pressed', 'false');
    pad.forEach((b, i) => { b.hidden = b.disabled = i >= 4; });
    status.textContent = 'Press up, down or right to start.';
    render();
    grid.focus();
  }
  function togglePause() {
    if (phase === 'running') {
      clearTimeout(timer);
      elapsed += performance.now() - since;
      phase = 'paused';
      queue = [];
      pause.textContent = 'Resume';
      pause.setAttribute('aria-pressed', 'true');
      status.textContent = 'Snake paused.';
    } else if (phase === 'paused') {
      phase = 'running';
      since = performance.now();
      pause.textContent = 'Pause';
      pause.setAttribute('aria-pressed', 'false');
      status.textContent = 'Snake moving.';
      grid.focus();
      schedule();
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'running') togglePause();
  });
  function close() {
    save();
    phase = 'closed';
    panel.hidden = true;
    pause.disabled = false;
    score.textContent = '0';
    best.textContent = '--';
    pad.forEach(b => { b.hidden = false; b.disabled = true; });
  }
  return { start, togglePause, close };
}
