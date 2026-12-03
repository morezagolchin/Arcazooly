// Renders every sound the module can make on a real OfflineAudioContext and checks the samples:
// finite, not silent, not absurdly loud, and effects do what they say. Also renders every Lab preset.
//   .claude/scripts/shot.py sound-lab/index.html /tmp/r.png --eval .claude/scripts/sounds-render.js
// The report lists each sound's peak, so a sound far louder or quieter than its neighbours shows up.
(() => {
  const problems = [];
  const rows = [];
  const expect = (ok, what) => { if (!ok) problems.push(what); };
  const render = async (recipe, seconds = recipeSeconds(recipe)) => {
    const rate = 22050;
    const ctx = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
    const out = ctx.createGain();
    out.connect(ctx.destination);
    playRecipe(makeKit(ctx, out, makeNoise(ctx)), recipe, 0, 1, out);
    const data = (await ctx.startRendering()).getChannelData(0);
    let peak = 0, energy = 0, bad = 0, late = 0;
    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      if (!isFinite(x)) bad++;
      peak = Math.max(peak, Math.abs(x));
      energy += x * x;
      if (i > data.length * 0.6) late += x * x;
    }
    return { peak, rms: Math.sqrt(energy / data.length), bad, late };
  };

  window.__wait = (async () => {
    for (const s of SOUND_LIST) {
      const r = await render({ layers: [{ sound: s.id, length: s.length, volume: 0.5 }] }, s.length + 0.2);
      rows.push(`${s.id} ${r.peak.toFixed(2)}`);
      expect(r.bad === 0, `${s.id} has non-finite samples`);
      expect(r.peak > 0.01, `${s.id} is silent (peak ${r.peak})`);
      expect(r.peak < 2.5, `${s.id} is far too loud (peak ${r.peak})`);
    }
    const dry = await render({ layers: [{ sound: 'snare', length: 0.15, volume: 0.5 }] }, 1.6);
    const wet = await render({ layers: [{ sound: 'snare', length: 0.15, volume: 0.5, reverb: 0.6 }] }, 1.6);
    expect(wet.late > dry.late * 20, `reverb leaves a tail (${wet.late} vs ${dry.late})`);
    const echo = await render({ layers: [{ sound: 'kick', length: 0.1, volume: 0.5, delay: 0.6 }] }, 1.2);
    const plain = await render({ layers: [{ sound: 'kick', length: 0.1, volume: 0.5 }] }, 1.2);
    expect(echo.late > plain.late * 20 || echo.rms > plain.rms * 1.1, `delay adds echoes (${echo.rms} vs ${plain.rms})`);
    const bright = await render({ layers: [{ sound: 'white', length: 0.3, volume: 0.5 }] }, 0.4);
    const dull = await render({ layers: [{ sound: 'white', length: 0.3, volume: 0.5, lowpass: 200 }] }, 0.4);
    expect(dull.rms < bright.rms * 0.5, `low-pass dulls noise (${dull.rms} vs ${bright.rms})`);
    const thin = await render({ layers: [{ sound: 'white', length: 0.3, volume: 0.5, highpass: 9500 }] }, 0.4);
    expect(thin.rms < bright.rms * 0.6, `high-pass thins noise (${thin.rms} vs ${bright.rms})`);
    const L = window.__lab;
    for (const [name, p] of Object.entries(L.PRESETS)) {
      const r = await render(p);
      expect(r.bad === 0 && r.peak > 0.005 && r.peak < 2.5, `preset ${name}: peak ${r.peak}`);
    }
    window.__report = problems.length ? `FAIL sounds-render: ${problems.join(' | ')}` : `PASS sounds-render · peaks: ${rows.join(', ')}`;
    if (problems.length) throw new Error(window.__report);
  })();
  document.write('<script src="/__hold?ms=4000"><\/script>');
})();
