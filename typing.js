// One-minute rounds. Only active time counts, and correcting an error does
// not remove the original keystroke from the accuracy calculation.
function createTypingTest(card, updateStats) {
  const snippets = [
    ['Python', 'total = sum(range(10))'], ['Python', 'names.sort(reverse=True)'],
    ['Python', 'squares = [n * n for n in nums]'], ['Python', 'print("Hello, club!")'],
    ['C', 'int count = sizeof(data) / sizeof(data[0]);'], ['C', 'printf("%d", total);'],
    ['C', 'while (n > 0) { n /= 2; }'], ['C++', 'std::sort(nums.begin(), nums.end());'],
    ['C++', 'auto last = values.back();'], ['C++', 'scores.push_back(42);'],
    ['Java', 'System.out.println(score);'], ['Java', 'int size = names.size();'],
    ['Java', 'Arrays.sort(values);']
  ];
  const get = id => document.getElementById(id);
  const input = get('typed');
  const prompt = get('snippet');
  const pause = get('pause');
  const [score, best] = document.querySelectorAll('.hud b');
  const key = 'pc.blockArcade.typing.v1';
  const record = { rounds: 0, best: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Number.isSafeInteger(saved.rounds) && saved.rounds > 0 &&
        Number.isSafeInteger(saved.best) && saved.best >= 0) Object.assign(record, { rounds: saved.rounds, best: saved.best });
  } catch { /* Storage is optional. */ }

  function showRecord() {
    if (!record.rounds) return;
    card.querySelector('.card-info p').textContent = 'Best: ' + record.best + ' WPM';
    updateStats('typing', record.rounds, record.rounds * 60, record.best + ' WPM');
  }
  showRecord();

  let state, timer, since, elapsed, attempts, hits, banked, matched, previous, target, deck;
  function nextLine() {
    if (!deck.length) {
      deck = snippets.slice();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      if (deck[deck.length - 1][1] === target) deck.reverse();
    }
    const [language, line] = deck.pop();
    target = line;
    get('snippet-label').textContent = language + ' snippet';
    input.value = previous = '';
    matched = 0;
    prompt.replaceChildren(...Array.from(line, ch => {
      const span = document.createElement('span');
      span.textContent = ch;
      return span;
    }));
  }
  function tick() {
    const ms = Math.min(60000, elapsed + (state === 'running' ? performance.now() - since : 0));
    const wpm = Math.round((banked + matched) * 12000 / Math.max(1000, ms));
    const accuracy = attempts ? Math.round(hits * 100 / attempts) + '%' : '--';
    score.textContent = wpm + ' WPM';
    get('remaining').textContent = Math.ceil((60000 - ms) / 1000) + 's';
    get('accuracy').textContent = accuracy;
    if (ms < 60000 || state !== 'running') return;
    clearInterval(timer);
    state = 'finished';
    input.disabled = pause.disabled = true;
    record.rounds++;
    record.best = Math.max(record.best, wpm);
    try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Keep this session's result. */ }
    showRecord();
    best.textContent = record.best + ' WPM';
    get('typing-result').textContent = 'Time’s up! ' + wpm + ' WPM with ' + accuracy + ' accuracy.';
    get('restart').focus();
  }

  // Compare the edited range so deletion and mid-line corrections work too.
  input.addEventListener('input', () => {
    if (state !== 'ready' && state !== 'running') return;
    tick();
    if (state === 'finished') return;
    const value = input.value;
    if (state === 'ready') {
      if (!value) return;
      since = performance.now();
      state = 'running';
      timer = setInterval(tick, 100);
    }
    let start = 0, end = value.length, oldEnd = previous.length;
    while (start < end && start < oldEnd && value[start] === previous[start]) start++;
    while (end > start && oldEnd > start && value[end - 1] === previous[oldEnd - 1]) { end--; oldEnd--; }
    attempts += end - start;
    for (let i = start; i < end; i++) if (value[i] === target[i]) hits++;
    previous = value;
    matched = 0;
    Array.from(prompt.children).forEach((span, i) => {
      const correct = target[i] === value[i];
      if (correct) matched++;
      span.className = i >= value.length ? '' : correct ? 'matched' : 'missed';
    });
    if (value === target) {
      banked += target.length;
      nextLine();
    }
    tick();
  });
  for (const event of ['paste', 'drop']) input.addEventListener(event, e => e.preventDefault());

  function start() {
    clearInterval(timer);
    state = 'ready';
    elapsed = attempts = hits = banked = 0;
    deck = [];
    nextLine();
    get('typing').hidden = false;
    get('typing-result').textContent = '';
    input.disabled = pause.disabled = false;
    pause.textContent = 'Pause';
    pause.setAttribute('aria-pressed', 'false');
    best.textContent = record.rounds ? record.best + ' WPM' : '--';
    tick();
    input.focus();
  }
  function togglePause() {
    tick();
    if (state === 'finished') return;
    const resume = state === 'paused';
    if (resume) {
      state = attempts ? 'running' : 'ready';
      since = performance.now();
    } else {
      if (state === 'running') elapsed += performance.now() - since;
      state = 'paused';
    }
    input.disabled = !resume;
    pause.textContent = resume ? 'Pause' : 'Resume';
    pause.setAttribute('aria-pressed', String(!resume));
    get('typing-result').textContent = resume ? '' : 'Clock paused.';
    if (resume) input.focus();
  }
  function close() {
    clearInterval(timer);
    state = 'closed';
    get('typing').hidden = true;
    pause.disabled = false;
    score.textContent = '0';
    best.textContent = '--';
  }
  return { start, togglePause, close };
}
