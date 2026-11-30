// arcazooly engine, core: the animation loop. Classic script: everything here is a global.

// A requestAnimationFrame loop. tick(dt) gets the seconds since the last frame (0 on the first,
// at most maxDt, so a slow frame doesn't skip anything) and returns true to carry on.
function createLoop(tick, maxDt) {
  let frameId = 0;
  let lastTime = 0;
  function frame(time) {
    const dt = lastTime ? Math.min((time - lastTime) / 1000, maxDt) : 0;
    lastTime = time;
    frameId = tick(dt) ? requestAnimationFrame(frame) : 0;
  }
  return {
    start() {
      if (frameId) return;
      lastTime = 0;
      frameId = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(frameId);
      frameId = 0;
    },
  };
}

// Splits dt into steps of at most `step` seconds, for as long as going() says so, so fast
// things can't pass through thin ones.
function fixedSteps(dt, step, going, update) {
  for (let left = dt; left > 0 && going(); left -= step) update(Math.min(left, step));
}
