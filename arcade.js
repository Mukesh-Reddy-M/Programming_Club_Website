// Arcade navigation and favorites. Favorite slots store stable game names on this device.
(() => {
  const cards = [...document.querySelectorAll('.cartridge')];
  const slots = [...document.querySelectorAll('.hotbar button')];
  const names = cards.map(card => card.querySelector('h3').textContent);
  const key = 'pc.blockArcade.favorites';
  const notice = document.querySelector('#notice');
  const lobby = document.querySelector('#lobby');
  const view = document.querySelector('#game-view');
  const title = document.querySelector('#game-title');
  const pause = document.querySelector('#pause');
  const boardMessage = document.querySelector('#game-board p');
  const records = new Map();
  function updateStats(game, rounds, seconds, best) {
    records.set(game, { rounds, seconds, best });
    const all = [...records.values()];
    const [played, high, time] = document.querySelectorAll('.stats strong');
    played.textContent = all.reduce((n, r) => n + r.rounds, 0);
    high.textContent = all.map(r => r.best).join(' · ');
    const total = Math.floor(all.reduce((n, r) => n + r.seconds, 0));
    time.textContent = total < 60 ? total + 's' : Math.floor(total / 60) + 'm';
  }
  const games = {
    Minesweeper: createMinesweeper(cards[names.indexOf('Minesweeper')], updateStats),
    Snake: createSnake(cards[names.indexOf('Snake')], updateStats),
    'Code Typing Test': createTypingTest(cards[names.indexOf('Code Typing Test')], updateStats),
    'Binary Blitz': createBinaryBlitz(cards[names.indexOf('Binary Blitz')], updateStats),
    'Tic-Tac-Toe': createTicTacToe(cards[names.indexOf('Tic-Tac-Toe')], updateStats),
    'Maze Runner': createMazeRunner(cards[names.indexOf('Maze Runner')], updateStats)
  };
  let active;
  let opener;
  let favorites = [];

  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) {
      favorites = [...new Set(saved.map(name => ['2048', 'Power Circuit'].includes(name) ? 'Binary Blitz' : name).filter(name => names.includes(name)))].slice(0, slots.length);
    }
  } catch { /* Storage may be unavailable in private or local-file previews. */ }

  function renderFavorites() {
    cards.forEach((card, index) => {
      const button = card.querySelector('.favorite');
      const selected = favorites.includes(names[index]);
      button.setAttribute('aria-pressed', String(selected));
      button.textContent = selected ? '★' : '☆';
    });
    slots.forEach((slot, index) => {
      const name = favorites[index];
      slot.disabled = !name;
      slot.setAttribute('aria-label', name ? 'Play ' + name : 'Empty favorite slot ' + (index + 1));
      slot.title = name || '';
      const content = slot.querySelector('b, svg');
      const card = cards[names.indexOf(name)];
      const icon = card ? card.querySelector('.thumbnail > svg').cloneNode(true) : document.createElement('b');
      if (!card) icon.textContent = '+';
      content.replaceWith(icon);
    });
  }

  function toggleFavorite(name) {
    if (favorites.includes(name)) favorites = favorites.filter(item => item !== name);
    else if (favorites.length < slots.length) favorites.push(name);
    else {
      notice.textContent = 'Hotbar full. Remove a favorite to make room.';
      return;
    }
    renderFavorites();
    notice.textContent = favorites.includes(name) ? name + ' added to hotbar.' : name + ' removed from hotbar.';
    try { localStorage.setItem(key, JSON.stringify(favorites)); } catch { /* Keep session favorites in memory. */ }
  }

  // Other cartridges still use the preview surface.
  function setPaused(paused, message) {
    pause.setAttribute('aria-pressed', String(paused));
    pause.textContent = paused ? 'Resume' : 'Pause';
    boardMessage.textContent = message;
  }
  function openGame(name, trigger) {
    opener = trigger;
    lobby.hidden = true;
    view.hidden = false;
    title.textContent = name;
    setPaused(false, 'Game board preview');
    active = games[name];
    boardMessage.hidden = Boolean(active);
    document.querySelector('.controls').hidden = name === 'Binary Blitz' || name === 'Code Typing Test' || name === 'Tic-Tac-Toe' || name === 'Minesweeper';
    document.querySelector('.hud [aria-label="3 lives"]').hidden = Boolean(active);
    if (active) active.start();
    else title.focus();
  }
  cards.forEach((card, index) => {
    card.querySelector('.favorite').addEventListener('click', () => toggleFavorite(names[index]));
    card.querySelector('.play').addEventListener('click', event => openGame(names[index], event.currentTarget));
  });
  slots.forEach((slot, index) => slot.addEventListener('click', () => openGame(favorites[index], slot)));
  pause.addEventListener('click', () => {
    if (active) return active.togglePause();
    const paused = pause.getAttribute('aria-pressed') !== 'true';
    setPaused(paused, paused ? 'Preview paused' : 'Game board preview');
  });
  document.querySelector('#restart').addEventListener('click', () => active ? active.start() : setPaused(false, 'Preview restarted'));
  document.querySelector('#back').addEventListener('click', () => {
    if (active) active.close();
    active = null;
    view.hidden = true;
    lobby.hidden = false;
    opener.focus();
  });
  renderFavorites();
})();
