// Backroad regression laps: the autopilot drives every track in every car and must match these times to the millisecond.
//   .claude/scripts/shot.py backroad/index.html <out.png> --eval .claude/scripts/laps.js
// Exits 1 on a mismatch. Change EXPECTED only when a change is meant to alter how a track drives.
(() => {
  const EXPECTED = { // [Pine Hollow, Kestrel Pass] in headless Firefox
    hatch: [113853, 164876],
    sport: [110321, 160347],
    jeep: [119609, 170314],
  };
  const B = window.__backroad;
  const lines = [];
  let failed = 0;
  Object.entries(EXPECTED).forEach(([car, times], c) => times.forEach((ms, n) => {
    B.selectCar(c);
    B.selectTrack(n);
    B.start();
    B.autopilot(true);
    B.runUntil((r) => r.state === 'over', 300);
    const r = B.read();
    const { id, warnings } = B.track;
    const ok = r.carId === car && r.finishMs === ms && r.resets === 0 && warnings.length === 0;
    if (!ok) failed++;
    lines.push(`${ok ? 'PASS' : 'FAIL'} ${car} ${id}: ${r.finishMs} ms (want ${ms}), resets ${r.resets}, warnings ${warnings.length}`);
  }));
  window.__report = lines.join(' | ');
  if (failed) throw new Error(`laps: ${failed} lap(s) failed`);
})();
