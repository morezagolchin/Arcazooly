// Backroad regression laps: the autopilot drives every track and must match these times to the millisecond.
//   .claude/scripts/shot.py backroad/index.html <out.png> --eval .claude/scripts/laps.js
// Exits 1 on a mismatch. Change EXPECTED only when a change is meant to alter how a track drives.
(() => {
  const EXPECTED = [109364, 158380]; // Pine Hollow, Kestrel Pass (headless Firefox)
  const B = window.__backroad;
  const lines = [];
  let failed = 0;
  EXPECTED.forEach((ms, n) => {
    B.selectTrack(n);
    B.start();
    B.autopilot(true);
    B.runUntil((r) => r.state === 'over', 300);
    const r = B.read();
    const { id, warnings } = B.track;
    const ok = r.finishMs === ms && r.resets === 0 && warnings.length === 0;
    if (!ok) failed++;
    lines.push(`${ok ? 'PASS' : 'FAIL'} ${id}: ${r.finishMs} ms (want ${ms}), resets ${r.resets}, warnings ${warnings.length}`);
  });
  window.__report = lines.join(' | ');
  if (failed) throw new Error(`laps: ${failed} track(s) failed`);
})();
