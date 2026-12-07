// Binary Blitz uses the existing arcade asset URL so running servers can load it.
function createBinaryBlitz(card, updateStats) {
  const el = id => document.getElementById(id);
  const panel = el('blitz'), input = el('blitz-answer'), form = el('blitz-form');
  const pause = el('pause'), status = el('blitz-status');
  const [score, best] = document.querySelectorAll('.hud b');
  const key = 'pc.blockArcade.binaryBlitz.v1';
  let record = { rounds: 0, best: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && ['rounds', 'best'].every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) record = saved;
  } catch { /* Use session scores when storage is unavailable. */ }
  function report() {
    if (!record.rounds) return;
    card.querySelector('.card-info p').textContent = 'Best: ' + record.best;
    updateStats('binaryBlitz', record.rounds, record.rounds * 60, record.best + ' binary answers');
  }
  report();
  let target, points, phase, remaining, deadline, timer;
  function promptNumber() {
    const limit = Math.min(256, 16 * 2 ** Math.min(4, Math.floor(points / 3)));
    const next = Math.floor(Math.random() * limit);
    target = next === target ? (next + 1) % limit : next;
    el('blitz-number').textContent = target;
    input.value = '';
  }
  function tick() {
    remaining = Math.max(0, deadline - performance.now());
    el('blitz-time').textContent = Math.ceil(remaining / 1000) + 's';
    if (remaining > 0) return;
    clearInterval(timer);
    phase = 'finished';
    input.disabled = form.querySelector('button').disabled = pause.disabled = true;
    record.rounds++;
    record.best = Math.max(record.best, points);
    try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Session record still updates. */ }
    report();
    best.textContent = record.best;
    status.textContent = 'Time’s up! Correct answers: ' + points + '.';
    el('restart').focus();
  }
  function run() {
    phase = 'running';
    deadline = performance.now() + remaining;
    timer = setInterval(tick, 150);
    pause.disabled = false;
  }
  input.addEventListener('input', () => { if (phase === 'ready' && /[01]/.test(input.value)) run(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (phase === 'running') tick();
    if (phase !== 'ready' && phase !== 'running') return;
    const answer = input.value.trim();
    if (!/^[01]+$/.test(answer)) { status.textContent = 'Use only 0 and 1.'; return; }
    if (phase === 'ready') run();
    if (answer.replace(/^0+(?=.)/, '') !== target.toString(2)) {
      status.textContent = 'Try again.'; input.select(); return;
    }
    score.textContent = ++points;
    promptNumber();
    status.textContent = 'Correct! Next number: ' + target + '.';
    input.focus();
  });
  function start() {
    clearInterval(timer);
    phase = 'ready'; points = 0; remaining = 60000;
    panel.hidden = input.disabled = form.querySelector('button').disabled = false;
    pause.disabled = true;
    pause.textContent = 'Pause'; pause.setAttribute('aria-pressed', 'false');
    score.textContent = 0; best.textContent = record.rounds ? record.best : '--';
    el('blitz-time').textContent = '60s'; status.textContent = '';
    promptNumber(); input.focus();
  }
  function togglePause() {
    if (phase === 'running') {
      tick();
      if (phase === 'finished') return;
      clearInterval(timer); phase = 'paused';
    } else if (phase === 'paused') run();
    else return;
    const paused = phase === 'paused';
    input.disabled = form.querySelector('button').disabled = paused;
    pause.textContent = paused ? 'Resume' : 'Pause';
    pause.setAttribute('aria-pressed', String(paused));
    status.textContent = paused ? 'Clock paused.' : '';
    if (!paused) input.focus();
  }
  function close() {
    clearInterval(timer); phase = 'closed'; panel.hidden = true;
    pause.disabled = false; score.textContent = 0; best.textContent = '--';
  }
  return { start, togglePause, close };
}
