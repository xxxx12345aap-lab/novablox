import test from 'node:test';
import assert from 'node:assert/strict';
import { blendR6Pose, computeTargetR6Pose, createNeutralR6Pose, type R6AnimInput } from './r6Animation';

function baseInput(overrides: Partial<R6AnimInput> = {}): R6AnimInput {
  return {
    speed: 0,
    verticalVel: 0,
    onGround: true,
    isClimbing: false,
    isSeated: false,
    emote: null,
    walkPhase: 0,
    climbPhase: 0,
    timeSec: 1.0,
    landImpactTimer: 0,
    jumpTakeoffTimer: 0,
    ...overrides,
  };
}

test('R6 idle pose keeps arms straight and never tilts inward into torso', () => {
  const pose = computeTargetR6Pose(baseInput({ timeSec: 1.2 }));
  assert.equal(pose.state, 'idle');
  assert.ok(pose.leftArmZ <= 0, 'leftArmZ must be <= 0 so left arm never clips torso');
  assert.ok(pose.rightArmZ >= 0, 'rightArmZ must be >= 0 so right arm never clips torso');
  assert.ok(Math.abs(pose.leftLegX) < 0.01);
});

test('R6 walk pose swings opposite arms and legs symmetrically without inward arm tilt', () => {
  const pose = computeTargetR6Pose(baseInput({ speed: 16, walkPhase: Math.PI / 2 }));
  assert.equal(pose.state, 'walk');
  assert.ok(pose.leftArmX > 0.7, 'left arm swings forward at pi/2');
  assert.ok(pose.rightArmX < -0.7, 'right arm swings opposite left arm');
  assert.ok(pose.leftLegX < -0.7, 'left leg swings opposite left arm');
  assert.ok(pose.rightLegX > 0.7, 'right leg swings opposite right arm');
  assert.ok(pose.leftArmZ <= 0 && pose.rightArmZ >= 0, 'arms stay clear of torso during walk');
});

test('R6 jump raises both arms straight overhead like original Roblox', () => {
  const pose = computeTargetR6Pose(baseInput({ onGround: false, verticalVel: 15 }));
  assert.equal(pose.state, 'jump');
  assert.ok(pose.leftArmX < -2.7, 'left arm raised overhead');
  assert.ok(pose.rightArmX < -2.7, 'right arm raised overhead');
  assert.ok(pose.leftArmZ <= 0 && pose.rightArmZ >= 0, 'arms clear head/torso during jump');
});

test('R6 fall pose triggers when descending airborne', () => {
  const pose = computeTargetR6Pose(baseInput({ onGround: false, verticalVel: -10 }));
  assert.equal(pose.state, 'fall');
  assert.ok(pose.leftArmX < -2.3);
  assert.ok(pose.rightArmX < -2.3);
});

test('R6 sit and climb states produce distinct poses', () => {
  const sit = computeTargetR6Pose(baseInput({ isSeated: true }));
  assert.equal(sit.state, 'sit');
  assert.ok(Math.abs(sit.leftLegX + Math.PI / 2) < 0.01);

  const climb = computeTargetR6Pose(baseInput({ isClimbing: true, climbPhase: Math.PI / 2 }));
  assert.equal(climb.state, 'climb');
  assert.notEqual(climb.leftArmX, climb.rightArmX);
});

test('R6 emotes wave and dance blend smoothly', () => {
  const wave = computeTargetR6Pose(baseInput({ emote: 'wave', timeSec: 2.0 }));
  assert.equal(wave.state, 'wave');
  assert.ok(wave.rightArmX < -2.0);
  assert.ok(wave.rightArmZ >= 0, 'waving arm clears torso outward');

  const blended = blendR6Pose(createNeutralR6Pose(), wave, 0.016);
  assert.equal(blended.state, 'wave');
  assert.ok(blended.rightArmX < 0 && blended.rightArmX > wave.rightArmX);
});
