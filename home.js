const stage = document.querySelector('.stage');
const rig = stage.querySelector('.rig');
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)');
let frame;
function center() {
  cancelAnimationFrame(frame);
  rig.style.transform = '';
}
stage.addEventListener('pointermove', event => {
  if (!motion.matches || event.pointerType === 'touch') return;
  const box = stage.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    rig.style.transform = 'rotateX(' + (-7*y) + 'deg) rotateY(' + (10*x) + 'deg)';
  });
});
stage.addEventListener('pointerleave', center);
motion.addEventListener('change', center);
const terminal = stage.querySelector('details');
terminal.addEventListener('toggle', () => {
  terminal.querySelector('summary').lastChild.textContent = terminal.open ? ' Close lab terminal' : ' Open lab terminal';
});

const scene = stage.querySelector('.scene');
let flight;
function clearFlight() {
  flight?.remove();
  flight = null;
}
window.addEventListener('pageshow', clearFlight);

document.addEventListener('click', event => {
  const link = event.target.closest('.feature a, .terminal-body a, .monitor-link a');
  if (!link || !link.search.startsWith('?id=') || event.defaultPrevented ||
      event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
      matchMedia('(prefers-reduced-motion: reduce)').matches || !scene.naturalWidth ||
      !scene.animate) return;
  const box = scene.getBoundingClientRect();
  if (box.bottom <= 0 || box.top >= innerHeight) return;
  event.preventDefault();
  if (flight) return;

  flight = document.createElement('div');
  flight.className = 'flight';
  flight.setAttribute('aria-hidden','true');
  const photo = scene.cloneNode();
  photo.removeAttribute('class');
  photo.alt = '';
  photo.style.width = box.width + 'px';
  photo.style.height = box.height + 'px';
  flight.append(photo);
  document.body.append(flight);

  // Center the camera on the illuminated screen in the source illustration.
  const zoom = Math.max(innerWidth / (box.width * .19), innerHeight / (box.height * .20));
  const endX = innerWidth / 2 - box.width * .395 * zoom;
  const endY = innerHeight / 2 - box.height * .46 * zoom;
  const travel = photo.animate([
    {transform:'translate(' + box.left + 'px,' + box.top + 'px) scale(1)',borderRadius:'14px'},
    {transform:'translate(' + endX + 'px,' + endY + 'px) scale(' + zoom + ')',borderRadius:'0'}
  ], {duration:760,easing:'cubic-bezier(.55,.02,.28,1)',fill:'forwards'});
  flight.animate([{backgroundColor:'transparent'},{backgroundColor:'#0d1117'}],
                 {duration:760,fill:'forwards'});
  photo.animate([{opacity:1,offset:0},{opacity:1,offset:.72},{opacity:0}],
                {duration:760,fill:'forwards'});
  travel.finished.then(() => location.assign(link.href), clearFlight);
});
