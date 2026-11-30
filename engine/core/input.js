// arcazooly engine, core: keys, buttons, touch pads and looking away. Needs page.js.

// The keys every game shares. Space and P: primary(). Enter: enter(), except while running().
// Escape: pause(). direction(e) gets each key first and returns true if it was a steering key.
// `other` maps further key codes to what they do.
function bindKeys({ direction, primary, enter = primary, running, pause, other = {} }) {
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (direction(e)) {
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    // Space and Enter on a focused button or link press that instead.
    const onControl = e.target instanceof Element && e.target.closest('button, a');
    if (e.code === 'Space' || e.code === 'KeyP') {
      if (onControl && e.code === 'Space') return;
      e.preventDefault();
      primary();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (onControl || running()) return;
      e.preventDefault();
      enter();
    } else if (e.code === 'Escape') {
      pause();
    } else if (Object.prototype.hasOwnProperty.call(other, e.code)) {
      other[e.code]();
    }
  });
}

// The overlay, Pause and New game buttons.
function bindButtons({ primary, running, pause, resume, newGame }) {
  // Clicking a button doesn't focus it, so Space keeps controlling the game afterwards.
  document.addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
  });
  overlayButton.addEventListener('click', primary);
  pauseButton.addEventListener('click', () => (running() ? pause() : resume()));
  newGameButton.addEventListener('click', newGame);
}

// Touch pad buttons, acting on touch-down without waiting for the finger to lift. down(button, e)
// presses one and up(e) lets go; click(button) is Enter or Space on a focused button.
function bindPad(buttons, { down, up, click }) {
  for (const button of buttons) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      down(button, e);
    });
    if (up) {
      for (const type of ['pointerup', 'pointercancel']) button.addEventListener(type, up);
    }
    button.addEventListener('click', (e) => {
      if (e.detail === 0) click(button); // A click that no pointer made.
    });
  }
}

// Controls held down, by where each comes from ('key:ArrowLeft', 'pad:3', …).
function createHeld(names) {
  return Object.fromEntries(names.map((name) => [name, new Set()]));
}

function releaseHeld(held, source) {
  for (const set of Object.values(held)) set.delete(source);
}

function clearHeld(held) {
  for (const set of Object.values(held)) set.clear();
}

// Calls away() when the tab is hidden or loses focus, and back() when it returns.
function watchAway(away, back = () => {}) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) away();
    else back();
  });
  addEventListener('blur', () => away());
  addEventListener('focus', () => back());
}
