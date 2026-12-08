# Walkabout Minigolf

One VR minigolf hole on IWSDK 1.3.0-rc.0 (`next`), built from the
**physics-toybox** starter: a putter you hold and swing, a ball with real
rolling physics, and a cup to sink it in.

```sh
npm install
npm run dev
```

## How to play

- Grab the putter beside the tee (squeeze, ray trigger, or pinch) and swing
  it through the ball to putt. Each contact with a resting ball is one stroke.
- Or use the panel: Aim (-30..30 deg) and Power (0.5..3 m/s) sliders, then
  Putt. It works on desktop with the mouse, before entering VR.
- Walk the course with locomotion (thumbstick / teleport) and putt from where
  the ball stops. The ball bounces off the rails and the two brick obstacles.
- Sink the ball by the flag to end the hole; the panel shows strokes and your
  best. Ball return re-tees the ball, Play again starts a fresh hole.

## Layout

- Park room, 3.2 x 8.5 m green, tee at the near end, cup and flag pin at the
  far end, two angled brick obstacles forming a chicane mid-fairway.
- Game state lives in the `MiniGolf` ECS component (strokes, best, sunk), so
  it can be read and driven from the CLI (`ecs find` / `ecs query`).
- Debug hooks for tests: `__iwsdkBlocks.minigolf.putt(power)`, `.retee()`,
  `.reset()`, `.state()`.

## Verify

```sh
npx --no-install iwsdk-blocks verify   # check + typecheck + build + headless boot
```

Then `npx @iwsdk/cli dev up --headless --allow-browser-automation`,
`npx @iwsdk/cli xr enter`, putt once, `npx @iwsdk/cli browser logs`,
`npx @iwsdk/cli dev down`.
