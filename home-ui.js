(() => {
  const main = document.querySelector('.home main');
  if (!main) return;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  // Final counts are already visible when motion is reduced or JS is unavailable.
  if (!motion.matches && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        if (motion.matches) continue;

        const index = [...target.parentElement.children].indexOf(target);
        target.animate(
          [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
          { duration: 300, delay: (index % 4) * 35, fill: 'backwards' }
        );

        const counters = target.querySelectorAll('[data-count]');
        if (!counters.length) continue;
        const start = performance.now();
        function frame(now) {
          const progress = motion.matches ? 1 : Math.min(1, (now - start) / 650);
          for (const counter of counters) {
            counter.textContent = Math.round(Number(counter.dataset.count) * progress);
          }
          if (progress < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }
    });

    main.querySelectorAll('.stats, .door, .champ, .results, .team-teaser')
      .forEach(element => observer.observe(element));
  }

  // Use an ISO timestamp with its timezone in data-deadline to activate the clock.
  const card = main.querySelector('[data-deadline]');
  const clock = card?.querySelector('time');
  const deadline = Date.parse(card?.dataset.deadline);
  if (!clock || !Number.isFinite(deadline) || card.querySelector('a[href="/problems"]')) return;

  function updateClock() {
    const remaining = deadline - Date.now();
    clock.hidden = remaining <= 0;
    if (clock.hidden) return;
    const minutes = Math.ceil(remaining / 60000);
    clock.dateTime = new Date(deadline).toISOString();
    clock.textContent = `Closes in ${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h ${minutes % 60}m`;
    setTimeout(updateClock, Math.min(remaining, 30000));
  }
  updateClock();
})();