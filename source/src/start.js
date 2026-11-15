// ============================================================================
// start: the hole the round had reached (the first, on a first visit), then the menu
// ============================================================================
await say('Drawing the yardage book…', 0.12, 900);
bookBuild();
{
  let h0 = 0; try { h0 = JSON.parse(localStorage.majesticgolfRound).h | 0; } catch {}
  if (QS.has('hole')) h0 = (+QS.get('hole') | 0) - 1;                       // ?hole=1..9 opens on that hole
  if (ROUND.every((s) => s)) { ROUND.fill(0); h0 = 0; }                     // a finished round starts over
  await buildHole(clamp(h0, 0, HOLES.length - 1));
}
// draw the first frame and wait for the GPU to finish it (pipelines get compiled on first use) before the reveal
goPose(0); F[EXA] = 1; F[GUST] = 0.6;
await say('Listening to the surf…', 1, 400);
BIRDS.update(0); render(); await Q.onSubmittedWorkDone();
setTimeout(keep, 15e3, 'majesticgolfLoad', ''); // the load counts as survived after 15 s of frames
loading = false; ui(true);
requestAnimationFrame((t) => { F[LAST] = t; requestAnimationFrame(frame); });
