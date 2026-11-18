// ============================================================================
// quality level and world seed, chosen before anything is built
// ============================================================================
// LV: 0 High, 1 Medium, 2 Low. Medium and Low keep every 2nd / 4th tuft of grass and bake a smaller shadow map;
// Low also drops anti-aliasing and uses fewer steps for the sunlit haze.
// localStorage.majesticgolf = "level,pixels,detail". majesticgolfLoad is set while the world is built: still set on the
// next visit means that load crashed the tab, so this one runs a level lower.
const mob = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory;
const keep = (k, v) => { try { localStorage[k] = v; } catch {} };
const QS = new URLSearchParams(location.search);
let SV = [], LV, bad;
try { SV = (localStorage.majesticgolf || '').split(','); bad = localStorage.majesticgolfLoad; } catch {}
LV = SV[0] ? +SV[0] : mob ? (mem > 7 ? 1 : 2) : mem <= 4 ? 2 : 0;
if (bad && LV < 2) { SV = [++LV]; keep('majesticgolf', LV); }
if (QS.has('lv')) { LV = +QS.get('lv') | 0; SV = [LV]; } // ?lv=0..2 forces a level for this visit
const THIN = 1 << LV, SHADOW = LV ? 2048 : 4096, AA = LV > 1 ? 1 : 4, RAYN = LV > 1 ? 10 : LV ? 16 : 24;

// The course is grown from a seed. A golf hole is a place you come back to, so the seed is fixed: every visit finds
// the same dunes, lagoon and green. An address ending in #XXXXX (or ?seed=XXXXX) grows the land from another seed
// (the hole keeps its layout; the dunes, marsh and trees around it change).
const seedOf = (s) => (s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
let SEEDS = seedOf(QS.get('seed')) || seedOf(location.hash);
try { SEEDS ||= seedOf(sessionStorage.mgSeed); sessionStorage.mgSeed = ''; } catch {}
SEEDS ||= 'OCEAN';
const SEED = parseInt(SEEDS, 36);
// the page's own address without a seed (also right for a file opened from disk)
const HOME = location.href.split(/[?#]/)[0], link = () => HOME + '#' + SEEDS;
// inside another page (a hosted viewer) the address is not ours to hand out
let EMBED = true; try { EMBED = top !== self; } catch {}
// reloads the page with the land grown from `seed`, at detail level `lv` if given
const restart = (seed, lv) => {
  if (lv !== undefined) keep('majesticgolf', lv);
  try { sessionStorage.mgSeed = seed; } catch {}
  const to = HOME + (seed && seed !== 'OCEAN' ? '#' + seed : '');
  // a different address loads by itself; one that differs only after the # needs the reload
  if (location.href.split('#')[0] !== HOME) location.replace(to);
  else { try { history.replaceState(null, '', to); } catch { location.hash = seed; } location.reload(); }
};
