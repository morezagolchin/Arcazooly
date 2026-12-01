// arcazooly engine, core: the parts of a game page every game has. The page provides the
// elements with these ids; load this at the end of <body>, before the game's script.

const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const overlayButton = document.getElementById('overlay-button');
const pauseButton = document.getElementById('pause');
const newGameButton = document.getElementById('new-game');
const menu = document.getElementById('menu');
const menuResumeButton = document.getElementById('menu-resume');
const touchScreen = matchMedia('(pointer: coarse)');
const darkScheme = matchMedia('(prefers-color-scheme: dark)');

// What the page shows for a state: 'ready', 'running', 'paused' or 'over'.
// The pause menu is open whenever the game is paused, and closes when the state changes.
function showState(state) {
  document.body.dataset.state = state;
  showMenu(state === 'paused');
}

// Opens or closes the pause menu. Before and after a run it can be opened too (see input.js).
function showMenu(open) {
  const state = document.body.dataset.state;
  // Don't leave the focus on a hidden button: Space and Enter belong to the game again.
  if (!open && menu.contains(document.activeElement)) document.activeElement.blur();
  if (open && menu.hidden) {
    menu.hidden = false;
    for (const el of menu.querySelectorAll('.menu-box, .menu-body')) el.scrollTop = 0;
  }
  menu.hidden = !open;
  overlay.hidden = open || state === 'running';
  menuResumeButton.textContent = state === 'paused' ? 'Resume' : 'Back';
  pauseButton.setAttribute('aria-expanded', String(open));
  pauseButton.setAttribute('aria-label', open ? 'Close menu' : state === 'running' ? 'Pause' : 'Menu');
}

// The box over the view.
function showMessage(title, text, button) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  overlayButton.textContent = button;
}

// The score and best boxes; the best one lights up after beating it.
function showScore(score, best, isNew) {
  document.getElementById('score').textContent = score;
  document.getElementById('best').textContent = best;
  document.getElementById('best-stat').classList.toggle('is-new', isNew);
}
