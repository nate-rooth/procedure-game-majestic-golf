// ============================================================================
// start: the first frame, then the menu
// ============================================================================
// draw the first frame and wait for the GPU to finish it (pipelines get compiled on first use) before the reveal
$('u').textContent = `Sea Oats Island · Hole 1 · Par ${PAR} · ${round(hypot(PIN[0] - TEE[0], PIN[1] - TEE[1]) * YD)} yards`;
setMode(0); goPose(0); F[EXA] = 1; F[GUST] = 0.6;
await say('Listening to the surf…', 1, 400);
BIRDS.update(0); render(); await Q.onSubmittedWorkDone();
setTimeout(keep, 15e3, 'majesticgolfLoad', ''); // the load counts as survived after 15 s of frames
ui(true);
requestAnimationFrame((t) => { F[LAST] = t; requestAnimationFrame(frame); });
