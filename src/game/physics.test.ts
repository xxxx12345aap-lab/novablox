import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialPlayerPhysics,
  createWorldLayout,
  stepPlayerPhysics,
  WALK_SPEED,
} from './physics';

test('clean baseplate layout has only baseplate and spawn pad', () => {
  const { boxes, trusses } = createWorldLayout();
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0].isBaseplate, true);
  assert.equal(boxes[1].isSpawn, true);
  assert.equal(trusses.length, 0);
});

test('player settles cleanly on spawn pad at y=0.5 without falling through', () => {
  const { boxes, trusses } = createWorldLayout();
  const player = createInitialPlayerPhysics();

  for (let i = 0; i < 30; i++) {
    stepPlayerPhysics(
      player,
      { forward: 0, strafe: 0, jumpPressed: false, jumpJustPressed: false, camYaw: 0, shiftLock: false },
      boxes,
      trusses,
      0.016
    );
  }

  assert.equal(player.onGround, true);
  assert.ok(Math.abs(player.y - 0.5) < 0.01, `Expected y=0.5 on SpawnLocation, got ${player.y}`);
});

test('pressing forward moves player at Roblox WalkSpeed and advances walkPhase', () => {
  const { boxes, trusses } = createWorldLayout();
  const player = createInitialPlayerPhysics();
  player.y = 0.5;
  player.onGround = true;

  const startZ = player.z;
  for (let i = 0; i < 20; i++) {
    stepPlayerPhysics(
      player,
      { forward: -1, strafe: 0, jumpPressed: false, jumpJustPressed: false, camYaw: 0, shiftLock: false },
      boxes,
      trusses,
      0.02
    );
  }

  assert.ok(player.z < startZ - 4, 'Player should move forward along -Z when camYaw=0');
  assert.ok(Math.hypot(player.vx, player.vz) > WALK_SPEED * 0.9);
  assert.ok(player.walkPhase > 1.0, 'walkPhase should advance proportionally with distance');
});

test('jumping lifts player into the air cleanly', () => {
  const { boxes, trusses } = createWorldLayout();
  const player = createInitialPlayerPhysics();
  player.y = 0.5;
  player.onGround = true;

  const res = stepPlayerPhysics(
    player,
    { forward: 0, strafe: 0, jumpPressed: true, jumpJustPressed: true, camYaw: 0, shiftLock: false },
    boxes,
    trusses,
    0.016
  );

  assert.equal(res.jumped, true);
  assert.equal(player.onGround, false);
  assert.ok(player.vy > 20);
});

test('falling into void respawns player safely on SpawnLocation', () => {
  const { boxes, trusses } = createWorldLayout();
  const player = createInitialPlayerPhysics();
  player.y = -40;
  const res = stepPlayerPhysics(
    player,
    { forward: 0, strafe: 0, jumpPressed: false, jumpJustPressed: false, camYaw: 0, shiftLock: false },
    boxes,
    trusses,
    0.016
  );
  assert.equal(res.respawned, true);
  assert.equal(player.x, 0);
  assert.equal(player.z, 0);
  assert.ok(player.y > 0);
});
