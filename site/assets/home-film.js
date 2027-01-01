function initHomeFilms(figure) {
  const nav = figure.querySelector('.home-film');
  const link = nav.querySelector('a');
  const media = figure.querySelector('.hero-media');
  const video = media.querySelector('video');
  const cover = media.querySelector('.cover');
  const plate = figure.querySelector('.plate-no');
  const caption = figure.querySelector('figcaption');
  const story = caption.querySelector('a');
  const description = caption.querySelector('span');
  const history = {
    url: video.dataset.motionSrc, poster: video.poster, label: plate.textContent,
    title: description.textContent, href: story.href, action: story.textContent
  };
  const modern = {
    url: link.getAttribute('href'), poster: '/assets/one-wheel-en-2027.webp',
    label: 'PELICANMAP / 2027', title: 'One Wheel · 2027 · EN',
    href: link.href, action: link.getAttribute('aria-label') + ' ↗'
  };
  const stage = document.createElement('div');
  stage.className = 'hero-media film-stage';
  stage.append(cover, video, ...nav.querySelectorAll('button'));
  media.replaceWith(stage);
  nav.remove();
  cover.alt = '';
  video.removeAttribute('aria-hidden');
  video.removeAttribute('tabindex');
  video.autoplay = false;
  video.controls = true;
  let current;
  let repeats;
  function show(film, start) {
    current = film;
    repeats = film === history ? 3 : 1;
    plate.textContent = film.label;
    description.textContent = film.title;
    story.href = film.href;
    story.textContent = film.action;
    cover.src = video.poster = film.poster;
    video.setAttribute('aria-label', film.title);
    video.dataset.motionSrc = film.url;
    video.src = film.url;
    if (start) video.play().catch(() => {}); // Native controls remain available.
  }
  // The shared motion manager sets loop on every resume. Let ended advance the reel.
  video.addEventListener('playing', () => { video.loop = false; });
  const other = () => current === modern ? history : modern;
  function switchFilm() {
    const enabled = document.querySelector('[data-motion-toggle]')?.getAttribute('aria-pressed') === 'true';
    show(other(), !video.paused || (enabled && video.ended));
  }
  video.addEventListener('ended', () => {
    if (--repeats > 0) video.play().catch(() => {});
    else switchFilm();
  });
  for (const button of stage.querySelectorAll('button')) {
    button.hidden = false;
    button.addEventListener('click', switchFilm);
  }
  let touch;
  stage.addEventListener('touchstart', e => {
    touch = e.touches.length === 1 ? e.touches[0] : null;
    if (touch && touch.clientY > stage.getBoundingClientRect().bottom - 55) touch = null;
  }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!touch) return;
    const end = e.changedTouches[0];
    if (Math.abs(end.clientX - touch.clientX) > 55 && Math.abs(end.clientY - touch.clientY) < 35) switchFilm();
    touch = null;
  }, { passive: true });
  show(modern, false);
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('[data-motion-toggle]');
    if (toggle) figure.append(toggle);
  }, { once: true });
}

const homeFigure = document.querySelector('[data-historical-hero]');
if (homeFigure?.querySelector('.home-film')) initHomeFilms(homeFigure);
