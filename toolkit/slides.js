// Click-through slides: buttons, arrow keys, swipe, and #slide numbers in the address
(function () {
  const deck = document.querySelector('.deck');
  const slides = [...document.querySelectorAll('.slide')];
  const notes = [...document.querySelectorAll('.notes')];
  const $ = id => document.getElementById(id);
  const clamp = n => Math.min(Math.max(n, 0), slides.length - 1);
  const fromHash = () => clamp((parseInt(location.hash.slice(1), 10) || 1) - 1);
  let current = 0;

  function show(n, focus) {
    current = clamp(n);
    slides.forEach((s, i) => {
      s.classList.toggle('on', i === current);
      if (i !== current) s.querySelectorAll('video').forEach(v => v.pause());
    });
    notes.forEach((s, i) => s.classList.toggle('on', i === current));
    $('count').textContent = (current + 1) + ' of ' + slides.length;
    $('prev').disabled = current === 0;
    $('next').disabled = current === slides.length - 1;
    history.replaceState(null, '', '#' + (current + 1));
    if (focus) { slides[current].focus({ preventScroll: true }); window.scrollTo(0, 0); deck.scrollTop = 0; }
  }

  $('prev').addEventListener('click', () => show(current - 1, true));
  $('next').addEventListener('click', () => show(current + 1, true));
  $('notes').addEventListener('click', e => {
    const on = deck.classList.toggle('show-notes');
    e.currentTarget.setAttribute('aria-pressed', on);
  });
  if (deck.requestFullscreen) {
    $('full').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : deck.requestFullscreen());
    document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
  } else $('full').hidden = true;

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('video')) return;
    const onControl = e.target.closest('button, a');
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && !onControl)) show(current + 1, true);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') show(current - 1, true);
    else if (e.key === 'Home') show(0, true);
    else if (e.key === 'End') show(slides.length - 1, true);
    else return;
    e.preventDefault();
  });

  let start = null;
  const stage = document.querySelector('.stage');
  stage.addEventListener('touchstart', e => { start = e.touches.length === 1 && !e.target.closest('video') ? e.touches[0] : null; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.clientX, dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) show(current + (dx < 0 ? 1 : -1), true);
    start = null;
  }, { passive: true });

  window.addEventListener('hashchange', () => show(fromHash(), true));
  document.documentElement.classList.add('js');
  show(fromHash());
})();
