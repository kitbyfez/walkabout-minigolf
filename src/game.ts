/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Walkabout Minigolf: one VR minigolf hole in a park room.
 *
 * The player grabs the putter from beside the tee and swings it through the
 * golf ball (held.swingHit pushes the dynamic ball with real physics), or
 * uses the panel's Aim / Power sliders and Putt button (desktop-friendly).
 * The ball rolls down the green, bounces off the rails and the two brick
 * obstacles, and drops in the cup by the flag. Strokes are counted per putt;
 * sinking ends the hole and shows the result. Ball return re-tees the ball,
 * Play again starts a fresh hole. The player walks the course with
 * locomotion on (thumbstick / teleport) to putt from where the ball stops.
 *
 * Blocks used: room (park), assets (golfClub putter, golf ball), held
 * (pickable putter + swingHit), toy-box (ball physics, obstacle colliders),
 * panel (scoreboard + putt controls), fx (sink celebration), game-state
 * (ready -> playing -> over). No goal-zone/thrower: the ball must stay where
 * it stops on the green, so the sink is detected by this file's system.
 */

import {
  Box3,
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  PhysicsSystem,
  TorusGeometry,
  Vector3,
  World,
  createSystem,
  type Entity,
  type Object3D,
} from '@iwsdk/core';
import { getAnchor, holdOptions, makeAsset } from './blocks/assets/index.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { playCue } from './blocks/kit/sfx.js';
import { fx } from './blocks/fx/fx.js';
import { game } from './blocks/game-state/game-state.js';
import { pickable } from './blocks/held/held.js';
import { createPanel, type PanelHandle } from './blocks/panel/panel.js';
import { buildRoom, clearScaffold } from './blocks/room/room.js';
import { makePart, makeToy } from './blocks/toy-box/toy-box.js';
import { MiniGolf } from './components.js';

export const CONFIG = {
  title: 'Walkabout Minigolf',
  room: { style: 'park' as const, size: [12, 14] as [number, number], playerStart: [0, 4.6] as [number, number] },
  /** Green: 3.2 m wide, 8.5 m long, top at y = 0.05, centred at z = -0.95. */
  green: { width: 3.2, length: 8.5, top: 0.05, centerZ: -0.95 },
  tee: new Vector3(0, 0.05, 2.6),
  cup: new Vector3(0, 0.05, -4.4),
  cupRadius: 0.075,
  /** Ball centre must be this close to the cup centre to sink. */
  sinkRadius: 0.06,
  /** A ball rolling faster than this skips over the cup instead of dropping in. */
  sinkMaxSpeed: 1.5,
  ball: { restitution: 0.35, friction: 0.5, linearDamping: 0.25, angularDamping: 0.6 },
  putt: { minPower: 0.5, maxPower: 3, defaultPower: 1.5, minAim: -30, maxAim: 30 },
};

const BEST_KEY = 'walkabout-minigolf-best';
const UP = new Vector3(0, 1, 0);

const felt = (c: number) => new MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0 });
const paint = (c: number) => new MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.05 });

function box(w: number, h: number, d: number, material: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A static physics box at (x, y, z) with the given size. */
function staticBox(world: World, w: number, h: number, d: number, x: number, y: number, z: number): Entity {
  const mesh = box(w, h, d, paint(0xe8e0d0));
  mesh.position.set(x, y, z);
  const entity = world.createTransformEntity(mesh);
  entity.addComponent(PhysicsShape, {
    shape: PhysicsShapeType.Box,
    dimensions: [w, h, d],
    restitution: 0.3,
    friction: 0.6,
  });
  entity.addComponent(PhysicsBody, { state: PhysicsState.Static });
  return entity;
}

export async function setupGame(world: World): Promise<void> {
  clearScaffold(world);
  buildRoom(world, {
    style: CONFIG.room.style,
    size: CONFIG.room.size,
    playerStart: CONFIG.room.playerStart,
    sign: 'WALKABOUT MINIGOLF',
  });

  // --- ECS-visible hole state --------------------------------------------
  let best = 0;
  try {
    best = Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    best = 0;
  }
  let strokes = 0;
  let sunk = false;
  let aimDeg = 0;
  let power = CONFIG.putt.defaultPower;
  let restTimer = 0;
  let wasMoving = false;

  const stateEntity = world.createTransformEntity(new Group());
  stateEntity.object3D!.name = 'minigolf-state';
  stateEntity.addComponent(MiniGolf, { strokes: 0, best, sunk: false });

  const syncState = () => {
    stateEntity.setValue(MiniGolf, 'strokes', strokes);
    stateEntity.setValue(MiniGolf, 'best', best);
    stateEntity.setValue(MiniGolf, 'sunk', sunk);
  };

  // --- The green, rails and obstacles ------------------------------------
  const { width, length, top, centerZ } = CONFIG.green;
  const greenMesh = box(width, 0.08, length, felt(0x2f9e44));
  greenMesh.position.set(0, top - 0.04, centerZ);
  const green = world.createTransformEntity(greenMesh);
  green.addComponent(PhysicsShape, {
    shape: PhysicsShapeType.Box,
    dimensions: [width, 0.08, length],
    restitution: 0.3,
    friction: 0.6,
  });
  green.addComponent(PhysicsBody, { state: PhysicsState.Static });

  const railH = 0.14;
  const railY = top + railH / 2;
  staticBox(world, 0.08, railH, length, -width / 2, railY, centerZ);
  staticBox(world, 0.08, railH, length, width / 2, railY, centerZ);
  staticBox(world, width + 0.16, railH, 0.08, 0, railY, centerZ - length / 2);
  staticBox(world, width + 0.16, railH, 0.08, 0, railY, centerZ + length / 2);

  // Two angled brick obstacles make a chicane mid-fairway. makePart gives
  // each one a static collider that follows the visible brick.
  const brickMat = felt(0x1d7a33);
  const brick = (x: number, z: number, rotY: number) => {
    const mesh = box(0.55, 0.12, 0.16, brickMat);
    mesh.position.set(x, top + 0.06, z);
    mesh.rotation.y = rotY;
    const entity = world.createTransformEntity(mesh);
    makePart(entity, {
      shape: PhysicsShapeType.Box,
      dimensions: [0.55, 0.12, 0.16],
      grab: false,
    });
    return entity;
  };
  brick(-0.55, -1.0, 0.45);
  brick(0.55, -2.9, -0.5);

  // --- The cup: dark hole, white rim, flag pin ---------------------------
  const cup = CONFIG.cup;
  const hole = new Mesh(
    new CircleGeometry(CONFIG.cupRadius, 28),
    new MeshStandardMaterial({ color: 0x0a0a0a, roughness: 1 }),
  );
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(cup.x, top + 0.001, cup.z);
  const rim = new Mesh(
    new TorusGeometry(CONFIG.cupRadius, 0.008, 10, 32),
    paint(0xffffff),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(cup.x, top + 0.002, cup.z);
  const cupGroup = new Group();
  cupGroup.add(hole, rim);
  world.createTransformEntity(cupGroup);

  const pin = new Mesh(new CylinderGeometry(0.004, 0.004, 0.95, 8), paint(0xf5f5f5));
  pin.position.set(cup.x, top + 0.475, cup.z - 0.07);
  const flagMat = paint(0xe63946);
  flagMat.side = DoubleSide;
  const flag = box(0.16, 0.1, 0.004, flagMat);
  flag.position.set(cup.x + 0.08, top + 0.9, cup.z - 0.07);
  const pinGroup = new Group();
  pinGroup.add(pin, flag);
  world.createTransformEntity(pinGroup);

  // --- The ball ------------------------------------------------------------
  const ballRaw = makeAsset('ball', { variant: 'golf' });
  ballRaw.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(ballRaw);
  const ballSize = bounds.getSize(new Vector3());
  const ballR = Math.min(0.06, Math.max(0.015, ballSize.y / 2));
  const ballCenter = bounds.getCenter(new Vector3());
  ballRaw.position.sub(ballCenter);
  const ballObj = new Group();
  ballObj.add(ballRaw);
  ballObj.position.set(CONFIG.tee.x, CONFIG.tee.y + ballR, CONFIG.tee.z);
  const ballEntity = world.createTransformEntity(ballObj);
  makeToy(ballEntity, {
    shape: PhysicsShapeType.Sphere,
    dimensions: [ballR, 0, 0],
    restitution: CONFIG.ball.restitution,
    friction: CONFIG.ball.friction,
    density: 0.8,
    linearDamping: CONFIG.ball.linearDamping,
    angularDamping: CONFIG.ball.angularDamping,
  });

  const ballSpeed = (): number => {
    const v = ballEntity.getVectorView(PhysicsBody, '_linearVelocity');
    return Math.hypot(v[0], v[1], v[2]);
  };
  const ballPos = (out: Vector3): Vector3 => ballObj.getWorldPosition(out);

  const physics = () => world.getSystem(PhysicsSystem);
  const reteeBall = () => {
    const p = new Vector3(CONFIG.tee.x, CONFIG.tee.y + ballR, CONFIG.tee.z);
    ballObj.position.copy(p);
    ballObj.quaternion.identity();
    physics()?.setBodyTransform(
      ballEntity,
      { position: p, quaternion: ballObj.quaternion },
      { resetVelocity: true },
    );
    restTimer = 0;
    wasMoving = false;
  };

  // --- Panel ---------------------------------------------------------------
  let ui: PanelHandle | null = null;
  const setStatus = (text: string) => ui?.set('status', text);
  const refreshPanel = () => {
    ui?.set('strokes', `${strokes}`);
    ui?.set('best', best > 0 ? `${best}` : '-');
  };

  ui = await createPanel(world, {
    title: CONFIG.title,
    subtitle: 'Grab the putter and swing through the ball. Sink it in as few strokes as you can.',
    follow: true,
    rows: [
      { stat: 'strokes', label: 'Strokes', value: '0' },
      { stat: 'best', label: 'Best', value: best > 0 ? `${best}` : '-' },
      { text: 'status', value: 'Pick up the putter beside the tee and take your first putt.' },
      { slider: 'aim', label: 'Aim', min: CONFIG.putt.minAim, max: CONFIG.putt.maxAim, value: 0, steps: 12 },
      { slider: 'power', label: 'Power', min: CONFIG.putt.minPower, max: CONFIG.putt.maxPower, value: power, steps: 10 },
      {
        buttons: [
          { id: 'putt', label: 'Putt' },
          { id: 'return', label: 'Ball return', variant: 'secondary' },
          { id: 'again', label: 'Play again', variant: 'secondary' },
        ],
        columns: 3,
      },
    ],
  });
  ui.onChange('aim', (v) => {
    aimDeg = v;
  });
  ui.onChange('power', (v) => {
    power = v;
  });

  const ensureStarted = () => {
    if (game.phase === 'ready') game.start();
  };
  const countStroke = () => {
    strokes += 1;
    syncState();
    refreshPanel();
  };

  const puttFromPanel = () => {
    if (sunk) {
      setStatus('Hole sunk - press Play again for a fresh hole.');
      return;
    }
    if (ballSpeed() > 0.15) {
      setStatus('Wait for the ball to stop rolling.');
      return;
    }
    const from = ballPos(new Vector3());
    const dir = new Vector3(cup.x - from.x, 0, cup.z - from.z);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize().applyAxisAngle(UP, (aimDeg * Math.PI) / 180);
    ensureStarted();
    countStroke();
    ballEntity.addComponent(PhysicsManipulation, {
      linearVelocity: [dir.x * power, 0, dir.z * power],
    });
    playCue('shoot');
    setStatus('Putt!');
    restTimer = 0;
    wasMoving = true;
  };

  ui.on('putt', puttFromPanel);
  ui.on('return', () => {
    if (sunk) {
      setStatus('Hole sunk - press Play again for a fresh hole.');
      return;
    }
    reteeBall();
    setStatus('Ball returned to the tee.');
  });
  ui.on('again', () => {
    strokes = 0;
    sunk = false;
    syncState();
    refreshPanel();
    reteeBall();
    game.start();
    setStatus('Fresh hole - pick up the putter and putt.');
  });

  // --- The putter ----------------------------------------------------------
  const putterObj = makeAsset('golfClub', { variant: 'putter', state: { rest: true } });
  putterObj.position.set(0.55, 0, CONFIG.tee.z);
  putterObj.rotation.y = -Math.PI / 2;
  world.createTransformEntity(putterObj);
  const gripAnchor = getAnchor(putterObj, 'grip');
  const holdOpts = holdOptions(putterObj);
  if (!gripAnchor) console.warn('[minigolf] putter has no grip anchor');
  pickable(world, putterObj, {
    name: 'putter',
    ...(holdOpts.grip ? { grip: holdOpts.grip } : {}),
    ...(holdOpts.tip ? { tip: holdOpts.tip } : {}),
    ...(holdOpts.shape ? { shape: holdOpts.shape } : {}),
    onPick: (tool) => {
      tool.swingHit(
        () => [ballObj as Object3D],
        (_target, point) => {
          if (sunk) return;
          // A contact while the ball is already rolling is the putter head
          // the ball just rolled past, not a new putt: leave the ball alone
          // (re-assert its velocity so the kit's automatic impart does not
          // stop it) and do not count a stroke.
          if (ballSpeed() > 0.6) {
            const v = ballEntity.getVectorView(PhysicsBody, '_linearVelocity');
            ballEntity.addComponent(PhysicsManipulation, {
              linearVelocity: [v[0], v[1], v[2]],
            });
            return;
          }
          ensureStarted();
          countStroke();
          playCue('hit');
          fx.burst(point, { color: 0xffffff, count: 8, speed: 1.2, size: 0.015 });
          setStatus('Nice putt!');
        },
        { radius: ballR + 0.03, impart: 1.6 },
      );
      setStatus('Putter in hand - swing through the ball to putt.');
    },
    onDrop: () => setStatus('Putter dropped - grab it again to putt.'),
  });

  // --- Sink / rest / out-of-bounds -----------------------------------------
  const tmpPos = new Vector3();
  const sinkBall = () => {
    sunk = true;
    const p = new Vector3(cup.x, CONFIG.green.top + ballR * 0.25, cup.z);
    ballObj.position.copy(p);
    physics()?.setBodyTransform(
      ballEntity,
      { position: p, quaternion: ballObj.quaternion },
      { resetVelocity: true },
    );
    if (strokes > 0 && (best === 0 || strokes < best)) {
      best = strokes;
      try {
        window.localStorage.setItem(BEST_KEY, `${best}`);
      } catch {
        /* private mode: best just lives for the session */
      }
    }
    syncState();
    refreshPanel();
    playCue('score');
    fx.celebrate(new Vector3(cup.x, cup.y + 0.6, cup.z), `SUNK IN ${strokes}!`);
    if (game.phase === 'ready') game.start();
    game.end(`Sunk in ${strokes} strokes!`);
    setStatus(`Sunk in ${strokes} strokes! Press Play again for another hole.`);
  };

  class MiniGolfSystem extends createSystem({ state: { required: [MiniGolf] } }) {
    update(delta: number): void {
      if (delta <= 0 || !ballEntity.object3D) return;
      const pos = ballPos(tmpPos);
      const speed = ballSpeed();
      if (!sunk) {
        const dx = pos.x - cup.x;
        const dz = pos.z - cup.z;
        if (
          dx * dx + dz * dz < CONFIG.sinkRadius * CONFIG.sinkRadius &&
          speed < CONFIG.sinkMaxSpeed &&
          pos.y < CONFIG.green.top + 0.12
        ) {
          sinkBall();
          return;
        }
      }
      if (pos.y < -0.2 || Math.abs(pos.x) > 5.5 || Math.abs(pos.z) > 6.5) {
        reteeBall();
        setStatus('Out of bounds - ball returned to the tee.');
        return;
      }
      if (speed < 0.08) {
        restTimer += delta;
        if (restTimer > 0.6 && wasMoving) {
          wasMoving = false;
          if (!sunk) setStatus('Ball at rest - walk up and putt again.');
        }
      } else {
        restTimer = 0;
        wasMoving = true;
      }
    }
  }
  world.registerSystem(MiniGolfSystem);

  exposeDebug('minigolf', {
    putt: (p = CONFIG.putt.defaultPower) => {
      power = Math.min(CONFIG.putt.maxPower, Math.max(CONFIG.putt.minPower, p));
      ui?.setSlider('power', power);
      puttFromPanel();
    },
    retee: () => {
      reteeBall();
      setStatus('Ball returned to the tee.');
    },
    reset: () => {
      strokes = 0;
      sunk = false;
      syncState();
      refreshPanel();
      reteeBall();
      game.start();
    },
    state: () => ({ strokes, best, sunk, phase: game.phase }),
  });
  refreshPanel();
}
