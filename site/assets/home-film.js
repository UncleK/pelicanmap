const film = document.querySelector('.home-film');
const player = film?.querySelector('dialog');
if (player?.showModal) {
  const link = film.querySelector('a');
  const video = player.querySelector('video');
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    player.showModal();
    video.src = link.href;
    video.play().catch(() => {}); // Native controls remain available.
  });
  player.querySelector('button').onclick = () => player.close();
  player.onclick = event => {
    if (event.target === player) player.close();
  };
  player.onclose = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}
