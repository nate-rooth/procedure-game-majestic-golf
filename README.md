# Majestic Golf

**A golf hole on a barrier island at golden hour, right in your browser. The scenery is the point; the golf is something to do while you are there.**

Hole 1 is a 172-yard par 3 in the spirit of the lowcountry ocean courses: a tee on an old back dune, a carry over sandy waste with a tidal lagoon to the left, and a raised green tucked in behind the foredune with the Atlantic beyond it.
All of it is made by code as the page loads: no images, no 3D models, no sound files. The whole game is **one 113 KB HTML file**.

![The tee shot coming down on the green](screenshots/flight.jpg)

## Try it

1. Download [`index.html`](index.html).
2. Open it in **Chrome** or **Edge** on a desktop computer.
3. Wait a few seconds while the island is raised, then press **Tee off**.

Nothing to install, and it works offline. It needs a browser with **WebGPU**. If you see *"This scene needs WebGPU"*, update your browser or switch to Chrome / Edge.

## What's on the island

- **The ocean:** waves that run up the beach and slide back, breakers trailing foam over the shallows, the low sun glittering on the water, wet sand that mirrors the sky
- **Dunes:** a ridge of them behind the beach, covered in sea oats and dune grass that bow to the wind, with wind ripples in the sand
- **The marsh:** cordgrass cut by winding tidal creeks, a still lagoon, hammocks of trees, a river behind
- **Trees:** cabbage palmettos, wide live oaks, loblolly pines, wax myrtle scrub, bleached driftwood on the beach
- **Sea birds:** gulls wheeling over the dunes, a line of pelicans skimming the surf
- **The hole:** a striped tee and apron, a cross-cut green with a fringe, three bunkers, a flag that ripples in the breeze
- **A soundscape** made up as you listen: surf in step with the waves you see, wind, gulls, crickets by the marsh, club on ball, the rattle of the cup

| | |
|---|---|
| ![On the tee](screenshots/tee.jpg) | ![Putting](screenshots/putt.jpg) |
| ![The beach](screenshots/beach.jpg) | ![The marsh](screenshots/marsh.jpg) |
| ![Palmettos behind the green](screenshots/palms.jpg) | ![The lagoon](screenshots/lagoon.jpg) |

![Over the island](screenshots/island.jpg)

## Playing the hole

You stand behind the ball. **Where you look is where you aim.** A dashed arc shows where a well-struck shot would fly, with a ring where it should land; the breeze is already in it.

**Hold Space and let go to swing.** The power bar fills in about a second and falls back; where you let go is the swing. The bright mark on the bar is the swing that would reach the pin, so let go as the bar meets the mark.

After the shot the camera follows the ball down and then walks you to it. The right club is picked for you; change it if you like. On the green you get the putter and a line to the hole: the line shows your aim, not the break, so reading the slope is up to you.

A ball in the water costs one stroke and is played again from where you hit it. There is no stroke limit and nothing to lose.

## Controls

| | Keyboard & mouse |
|---|---|
| Aim / look around | Move the mouse (drag, where the mouse can't be captured) |
| Swing | Hold `Space` and let go (or hold the mouse button) |
| Change club | `Q` longer, `E` shorter |
| Walk away from the ball | `W` `A` `S` `D` or the arrow keys; `Shift` runs, `Space` jumps |
| Back to the ball | `G` |
| Fly / walk | `F` switches between walking and a free-flying camera (`Q` / `E` down and up) |
| Jump to a viewpoint | `1` to `6` (tee, green, beach, dunes, marsh, over the island) |
| Restart the hole | `R` |
| Menu | `Esc` releases the mouse and opens the menu |
| Sound on / off | `M` |
| Performance stats | `H` |
| Detail level | **Low**, **Medium** or **High** in the menu (reloads) |

You can leave the ball whenever you like and wander: over the dunes to the beach, into the surf up to your waist, along the marsh. **Just wander** in the menu skips the golf altogether.

**On a touchscreen:** drag to aim, hold the round **Swing** button and let go. **Club** steps through the bag. **Walk** lets you wander (left thumb moves, right thumb looks) and **To ball** brings you back. A phone held upright shows the page on its side, so turn it to landscape. Phones start on Low or Medium detail.

## Detail levels

| Level | What it is | Picked on a first visit for |
|---|---|---|
| **High** | The full scene | Computers |
| **Medium** | Half of the grass; a smaller shadow map | Phones with 8 GB of memory |
| **Low** | A quarter of the grass, no anti-aliasing, simpler shadows, 480p to start with | Other phones, and computers with 4 GB of memory or less |

While it runs, the scene aims for 60 fps by lowering first the resolution and then how far away plants are drawn, in small steps. If loading crashes the tab, or the graphics driver gives up, the page starts again one level lower.

## How it works

- **Terrain.** A height field built from the shape of a barrier island: distance from the ocean shore gives beach, then dune ridge; distance from the river shore gives marsh; layered noise fills in the rest. The tee, green, bunkers, lagoon and creeks are then cut into it.
- **The course.** The green, fringe, mown turf and bunkers are stored as distances in a small texture, so their edges stay crisp at any range, and the same functions tell the ball what it is lying on.
- **Water.** One sheet for the whole sea. Where the water stands and how deep it is are worked out per pixel from the ground height, which is how the waves run up the beach and the foam follows the shoaling bottom.
- **Plants.** Each tree is first described as tubes and flat foliage cards, then baked at three levels of detail. Fronds, leaves and seed heads are not textures: the shape on each card is computed in the pixel shader.
- **Light.** Shadows of the whole island are baked once into one shadow map. Sky, clouds, haze, sand and bark are all formulas.
- **The ball.** Gravity, drag, lift from backspin and the breeze in flight; bounce, roll and friction by lie on the ground, with the slope pulling it downhill. The aiming arc and the mark on the power bar come from playing the shot through ahead of time.
- **Drawing.** WebGPU directly. No game engine or 3D library is used. From the tee, a frame at High detail is about 200 draw calls and 1.7 million triangles.
- **Sound** is synthesized live with the Web Audio API.

## How this was checked

The game was built and tested in a headless Chromium with **software** WebGPU, which can't show a canvas, so every picture here was rendered off screen (the `?cap` switch) at 1280×720 on High detail.

What that covered: the page loads and runs without errors on all three detail levels; a hole was played through by script with real key presses and with touch on an emulated phone (tee shot, bunker, putt, holing out, a ball in the water, restart); walking, flying and the viewpoints behave as described; the sound graph runs without errors.

What it could not cover, so treat these as untested: **frame rate on a real graphics card**, how the **sound** actually sounds, how the **swing timing feels** at full speed, a **real phone**, and browsers other than Chromium. If the graphics card rejects something, the first error is printed in the top left corner of the page.

## Make it your own

The readable source code is in the [`source`](source) folder. To change something and rebuild `index.html` you need [Node.js](https://nodejs.org) 18 or newer:

```bash
cd source
npm install
npm run build
```

`npm run build:readable` writes an unminified version instead. `npm run build:dev` writes a separate `dev.html` with a `DF` object on the page for scripts and the console (move the camera, step the world, place the ball, swing, grab a frame). `npm run build:artifact` writes `artifact.html`, the same page without its `<html>`, `<head>` and `<body>` tags, for viewers that wrap a page in their own.

Address switches: `?lv=0` to `?lv=2` forces a detail level for one visit, `?seed=XXXXX` grows the land around the hole from another seed, and `?cap` draws into a texture instead of the page.

| File | What's inside |
|---|---|
| [`source/src/terrain.js`](source/src/terrain.js) | The island and the hole: shores, dunes, marsh, creeks, tee, green and bunkers. **Where a second hole would start.** |
| [`source/src/flora.js`](source/src/flora.js) | How each tree and grass is grown, and where everything stands |
| [`source/src/golf.js`](source/src/golf.js) | The ball, the clubs, the swing, the shot camera and the score |
| [`source/src/shaders.js`](source/src/shaders.js) | The look: light, sky, clouds, sea, sand, turf, foliage (WGSL shader code) |
| [`source/src/birds.js`](source/src/birds.js) | Gulls and pelicans |
| [`source/src/main.js`](source/src/main.js) | The renderer, the camera, walking and flying, the controls and the menu |
| [`source/src/audio.js`](source/src/audio.js) | The soundscape |
| [`source/src/quality.js`](source/src/quality.js) | The detail levels and the seed |
| [`source/src/math.js`](source/src/math.js) | Noise, random numbers and mesh-building helpers |
| [`source/template.html`](source/template.html) | The page around the scene: menu, golf display and their styles |

Some easy first tweaks:

- **Sun colour and height:** `SUNC` in `shaders.js`, `SUNEL` in `main.js`
- **Haze and brightness:** `FA` in `shaders.js`, `EXPO` and `RAYS` in `main.js`
- **The breeze:** `WSPD` in `golf.js`, its direction in `terrain.js` (`wind`)
- **Where the pin is:** `PIN` in `terrain.js`
- **How far each club goes:** the `CLUBS` table in `golf.js`
- **How fast the green is:** the fourth number of `L_D` in `golf.js`

## Credits and license

Built on the engine of [Dark Forest](https://github.com/nate-rooth/procedure-game-dark-forest), itself based on [Abyssal Garden](https://github.com/Noniv/abyssal-garden) by Maksymilian Dendura (Noniv). The build setup, the page shell, the WebGPU scaffolding, the bloom and tone mapping, the dynamic resolution and the math, noise and plant-baking helpers come from them; the island, the sea, the course and the golf are new.

[MIT](LICENSE): free to use, change and share, including in your own projects.
