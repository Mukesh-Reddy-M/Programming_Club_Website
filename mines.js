// Seed only after the first reveal, reserving the entire opening neighborhood.
function createMinesweeper(card, updateStats) {
  const size = 6, mineCount = 6, total = size * size;
  const el = id => document.getElementById(id);
  const panel = el('mines'), grid = el('mine-grid'), status = el('mine-status');
  const flag = el('mine-flag'), scan = el('mine-scan'), pause = el('pause');
  const [score, best] = document.querySelectorAll('.hud b');
  const key = 'pc.blockArcade.mines.v1';
  const record = { rounds: 0, seconds: 0, best: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Object.keys(record).every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) {
      Object.assign(record, saved);
    }
  } catch { /* Keep the session record if storage is unavailable. */ }
  const neighbors = Array.from({ length: total }, (_, i) =>
    Array.from({ length: total }, (_, j) => j).filter(j => j !== i &&
      Math.abs(j % size - i % size) <= 1 && Math.abs(Math.floor(j / size) - Math.floor(i / size)) <= 1));
  let mines, opened, flags, phase, flagging, scanned, hint, hit, elapsed, since;
  const buttons = neighbors.map((_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.addEventListener('click', () => flagging ? mark(i) : reveal(i));
    b.addEventListener('contextmenu', e => { e.preventDefault(); mark(i); });
    grid.append(b);
    return b;
  });
  function report() {
    if (!record.rounds) return;
    card.querySelector('.card-info p').textContent = 'Best: ' + record.best + '/30';
    updateStats('mines', record.rounds, record.seconds, record.best + '/30 tiles');
  }
  report();
  function seed(first) {
    const pool = buttons.map((_, i) => i).filter(i => i !== first && !neighbors[first].includes(i));
    mines = new Set();
    while (mines.size < mineCount) mines.add(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  const playable = () => phase === 'ready' || phase === 'running';
  const clue = i => neighbors[i].filter(n => mines.has(n)).length;
  function render() {
    buttons.forEach((b, i) => {
      let label = 'covered', symbol = '', style = '';
      if (phase === 'finished' && mines.has(i)) {
        label = 'mine'; symbol = '✹'; style = i === hit ? 'hit' : 'mine';
      } else if (flags.has(i)) {
        label = 'flagged'; symbol = '⚑'; style = 'flagged';
      } else if (opened.has(i)) {
        const n = clue(i);
        label = n + ' nearby mines'; symbol = n || '·'; style = 'open';
      } else if (hint === i) {
        label = 'scanned safe'; symbol = '◇'; style = 'safe';
      }
      b.textContent = symbol;
      b.className = style;
      b.disabled = !playable() || opened.has(i);
      b.setAttribute('aria-label', 'Row ' + (Math.floor(i / size) + 1) + ', column ' + (i % size + 1) + ', ' + label);
    });
    score.textContent = opened.size + '/30';
    best.textContent = record.rounds ? record.best + '/30' : '--';
    flag.disabled = !playable();
    flag.setAttribute('aria-pressed', String(flagging));
    scan.disabled = phase !== 'running' || scanned;
    el('mine-count').textContent = flags.size + ' / ' + mineCount + ' flags';
  }
  function finish(won) {
    phase = 'finished';
    record.seconds += Math.round((elapsed + performance.now() - since) / 1000);
    record.rounds++;
    record.best = Math.max(record.best, opened.size);
    try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Keep playing offline. */ }
    report();
    pause.disabled = true;
    status.textContent = won ? 'Field cleared! All 30 safe tiles found.' : 'Mine hit. Restart for a new field.';
    el('restart').focus();
  }
  function reveal(i) {
    if (!playable() || flags.has(i) || opened.has(i)) return;
    if (phase === 'ready') {
      seed(i);
      phase = 'running';
      since = performance.now();
      pause.disabled = false;
      status.textContent = 'Field active. One safe scan available.';
    }
    if (mines.has(i)) {
      hit = i;
      finish(false);
    } else {
      const pending = [i];
      while (pending.length) {
        const pos = pending.pop();
        if (opened.has(pos) || flags.has(pos)) continue;
        opened.add(pos);
        if (!clue(pos)) pending.push(...neighbors[pos]);
      }
      if (opened.size === total - mineCount) finish(true);
    }
    render();
  }
  function mark(i) {
    if (!playable() || opened.has(i)) return;
    if (flags.has(i)) flags.delete(i);
    else if (flags.size < mineCount) flags.add(i);
    else { status.textContent = 'All six flags placed. Remove one to mark another tile.'; return; }
    render();
  }
  flag.addEventListener('click', () => { flagging = !flagging; render(); });
  scan.addEventListener('click', () => {
    if (phase !== 'running' || scanned) return;
    const free = buttons.map((_, i) => i).filter(i => !mines.has(i) && !opened.has(i));
    hint = free[Math.floor(Math.random() * free.length)];
    flags.delete(hint);
    flagging = false;
    scanned = true;
    render();
    buttons[hint].focus();
    status.textContent = 'The diamond marks a safe tile.';
  });
  function start() {
    phase = 'ready';
    mines = new Set(); opened = new Set(); flags = new Set();
    flagging = scanned = false;
    hit = hint = -1;
    elapsed = 0;
    panel.hidden = false;
    pause.disabled = true;
    pause.textContent = 'Pause';
    pause.setAttribute('aria-pressed', 'false');
    status.textContent = 'Choose your first tile. Its neighbors are safe too.';
    render();
    buttons[0].focus();
  }
  function togglePause() {
    if (phase !== 'running' && phase !== 'paused') return;
    const resume = phase === 'paused';
    if (resume) since = performance.now();
    else elapsed += performance.now() - since;
    phase = resume ? 'running' : 'paused';
    pause.textContent = resume ? 'Pause' : 'Resume';
    pause.setAttribute('aria-pressed', String(!resume));
    status.textContent = resume ? 'Field active.' : 'Field paused.';
    render();
  }
  function close() {
    phase = 'closed';
    panel.hidden = true;
    pause.disabled = false;
    score.textContent = '0';
    best.textContent = '--';
  }
  return { start, togglePause, close };
}
