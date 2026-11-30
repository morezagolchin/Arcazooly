// arcazooly engine, core: the parts of a game page every game has. The page provides the
// elements with these ids; load this at the end of <body>, before the game's script.

const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const overlayButton = document.getElementById('overlay-button');
const pauseButton = document.getElementById('pause');
const newGameButton = document.getElementById('new-game');
const touchScreen = matchMedia('(pointer: coarse)');
const darkScheme = matchMedia('(prefers-color-scheme: dark)');

// What the page shows for a state: 'ready', 'running', 'paused' or 'over'.
function showState(state) {
  document.body.dataset.state = state;
  overlay.hidden = state === 'running';
  pauseButton.disabled = state === 'ready' || state === 'over';
  pauseButton.textContent = state === 'paused' ? 'Resume' : 'Pause';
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
