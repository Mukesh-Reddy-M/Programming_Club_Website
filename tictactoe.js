const ticLines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6],
    [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]
  ];

function chooseTicMove(board, difficulty) {
  const empty = () => board.map((v, i) => v ? -1 : i).filter(i => i >= 0);
  const wins = mark => ticLines.some(line => line.every(i => board[i] === mark));
  const moves = empty();
  const random = () => moves[Math.floor(Math.random() * moves.length)];
  if (difficulty === 'Easy') return random();
  if (difficulty === 'Medium') {
    for (const mark of ['O', 'X']) {
      for (const i of moves) {
        board[i] = mark;
        const won = wins(mark);
        board[i] = '';
        if (won) return i;
      }
    }
    return random();
  }
  // Search from O's perspective, preferring earlier wins and later losses.
  function evaluate(mark, depth) {
    if (wins('O')) return 10 - depth;
    if (wins('X')) return depth - 10;
    const choices = empty();
    if (!choices.length) return 0;
    const scores = choices.map(i => {
      board[i] = mark;
      const score = evaluate(mark === 'O' ? 'X' : 'O', depth + 1);
      board[i] = '';
      return score;
    });
    return mark === 'O' ? Math.max(...scores) : Math.min(...scores);
  }
  let best = -Infinity, chosen;
  for (const i of moves) {
    board[i] = 'O';
    const score = evaluate('X', 1);
    board[i] = '';
    if (score > best) { best = score; chosen = i; }
  }
  return chosen;
}

function createTicTacToe(card, updateStats) {
  const panel = document.querySelector('#tic');
  const grid = document.querySelector('#tic-grid');
  const status = document.querySelector('#tic-status');
  const rematch = document.querySelector('#tic-rematch');
  const pause = document.querySelector('#pause');
  const [score, best] = document.querySelectorAll('.hud b');
  const level = document.querySelector('#tic-level');
  const key = 'pc.blockArcade.tictactoe.solo.v1';
  const record = { rounds: 0, seconds: 0, best: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    const legacy = saved || JSON.parse(localStorage.getItem('pc.blockArcade.tictactoe.v1'));
    if (legacy && Object.keys(record).every(k => Number.isSafeInteger(legacy[k]) && legacy[k] >= 0)) {
      Object.assign(record, legacy, { best: saved ? saved.best : 0 });
    }
  } catch { /* Keep scores in memory when storage is unavailable. */ }

  function report() {
    if (!record.rounds) return;
    const label = record.best + '-win streak';
    card.querySelector('.card-info p').textContent = 'Best: ' + label;
    updateStats('tictactoe', record.rounds, record.seconds, label);
  }
  report();

  let marks, opener, turn, phase, started, elapsed, streak, wins;
  const other = mark => mark === 'X' ? 'O' : 'X';
  const buttons = Array.from({ length: 9 }, (_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => { if (turn === 'X') play(i); });
    grid.append(button);
    return button;
  });
  function render() {
    buttons.forEach((button, i) => {
      button.textContent = marks[i];
      button.setAttribute('aria-label', 'Row ' + (Math.floor(i / 3) + 1) + ', column ' + (i % 3 + 1) + ', ' + (marks[i] || 'empty'));
      button.disabled = phase !== 'playing' || Boolean(marks[i]);
    });
    score.textContent = 'You ' + wins.X + ' · CPU ' + wins.O;
    best.textContent = record.rounds ? record.best + '-win streak' : '--';
  }
  function round() {
    marks = Array(9).fill('');
    buttons.forEach(b => b.classList.remove('winning'));
    phase = 'playing';
    turn = opener;
    elapsed = 0;
    started = performance.now();
    rematch.hidden = true;
    pause.disabled = false;
    pause.textContent = 'Pause';
    pause.setAttribute('aria-pressed', 'false');
    status.textContent = turn + ' goes first.';
    render();
    if (turn === 'O') play(chooseTicMove(marks, level.value));
    else buttons[0].focus();
  }
  function play(i) {
    if (phase !== 'playing' || marks[i]) return;
    marks[i] = turn;
    const winning = ticLines.filter(line => line.every(pos => marks[pos] === turn));
    if (!winning.length && marks.includes('')) {
      turn = other(turn);
      if (turn === 'O') { play(chooseTicMove(marks, level.value)); return; }
      status.textContent = 'Your turn (X).';
      render();
      buttons[marks.indexOf('')].focus({ preventScroll: true });
      return;
    }
    phase = 'finished';
    if (winning.length) {
      winning.flat().forEach(pos => buttons[pos].classList.add('winning'));
      wins[turn]++;
      streak = turn === 'X' ? streak + 1 : 0;
      status.textContent = turn === 'X' ? 'You win!' : 'Computer wins.';
    } else {
      streak = 0;
      status.textContent = 'Draw. The board is full.';
    }
    record.best = Math.max(record.best, streak);
    record.rounds++;
    record.seconds += Math.round((elapsed + performance.now() - started) / 1000);
    try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Session score still updates. */ }
    report();
    render();
    pause.disabled = true;
    rematch.hidden = false;
    rematch.focus();
  }
  rematch.addEventListener('click', () => {
    if (phase !== 'finished') return;
    opener = other(opener);
    round();
  });
  function start() {
    if (panel.hidden) {
      opener = 'X';
      wins = { X: 0, O: 0 };
      panel.hidden = false;
    }
    streak = 0;
    round();
  }
  level.addEventListener('change', () => {
    opener = 'X';
    wins = { X: 0, O: 0 };
    start();
  });
  function togglePause() {
    if (phase !== 'paused' && phase !== 'playing') return;
    const resume = phase === 'paused';
    if (resume) started = performance.now();
    else elapsed += performance.now() - started;
    phase = resume ? 'playing' : 'paused';
    pause.textContent = resume ? 'Pause' : 'Resume';
    pause.setAttribute('aria-pressed', String(!resume));
    status.textContent = resume ? turn + ' to play.' : 'Round paused.';
    render();
    if (resume) buttons[marks.indexOf('')].focus();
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
