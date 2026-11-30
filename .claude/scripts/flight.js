// Glider regression: seeded flights that must end exactly as recorded, plus the controls.
//   .claude/scripts/shot.py glider/index.html <out.png> --eval .claude/scripts/flight.js
// Exits 1 on a mismatch. Change EXPECTED only when a change is meant to alter how Glider plays.
(() => {
  const EXPECTED = {
    straight: 'over score 34 gems 0 distance 68.78 x 0.000', // No steering: flies until the first rock or tree in the way.
    dodging: 'running score 1552 gems 34 distance 1405.81 x 6.328', // A simple pilot that heads for the clearest lane, for up to 60 s.
  };
  const G = window.__glider;
  const lines = [];
  let failed = 0;
  const check = (name, ok, detail = '') => {
    if (!ok) failed++;
    lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail && `: ${detail}`}`);
  };
  const seed = (n) => { Math.random = () => (n = (n * 16807) % 2147483647) / 2147483647; };
  const result = () => {
    const r = G.read();
    return `${r.state} score ${r.score} gems ${r.gems} distance ${r.distance.toFixed(2)} x ${r.x.toFixed(3)}`;
  };

  // The lane with the most clear air ahead, nearer ones first.
  const pilot = () => {
    const { x } = G.read();
    const rocks = G.obstacles().filter((o) => o.ahead > -1 && o.ahead < 40);
    let bestX = x, bestRoom = -Infinity;
    for (let lane = -7; lane <= 7; lane++) {
      const near = rocks.filter((o) => Math.abs(o.x - lane) < o.radius + 0.9).map((o) => o.ahead);
      const room = Math.min(40, ...near) - Math.abs(lane - x) * 0.6;
      if (room > bestRoom) { bestRoom = room; bestX = lane; }
    }
    G.steer(Math.abs(bestX - x) < 0.4 ? 0 : Math.sign(bestX - x));
  };

  localStorage.clear();
  for (const [name, fly] of [['straight', () => {}], ['dodging', pilot]]) {
    seed(12345);
    G.reset();
    G.steer(0);
    G.start();
    for (let t = 0; t < 60 && G.read().state === 'running'; t += 0.1) {
      fly();
      G.step(0.1);
    }
    check(name, result() === EXPECTED[name], `${result()}${result() === EXPECTED[name] ? '' : ` (want ${EXPECTED[name]})`}`);
  }

  const best = G.read().best;
  check('best saved', best > 0 && bestScore.get('glider') === best, String(best));

  // The controls, through real events.
  const key = (code, type = 'keydown') => dispatchEvent(new KeyboardEvent(type, { code }));
  const is = (name, state) => check(name, G.read().state === state, G.read().state);
  seed(1);
  G.reset();
  G.steer(0);
  is('new game waits', 'ready');
  key('ArrowLeft');
  is('arrow takes off', 'running');
  G.step(0.5);
  check('arrow steers left', G.read().x < -1, G.read().x.toFixed(2));
  key('ArrowLeft', 'keyup');
  key('Space');
  is('Space pauses', 'paused');
  key('Space');
  is('Space resumes', 'running');
  dispatchEvent(new Event('blur'));
  is('blur pauses', 'paused');

  window.__report = lines.join(' | ');
  if (failed) throw new Error(`flight: ${failed} check(s) failed`);
})();
