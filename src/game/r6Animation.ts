import type { EmoteId } from './catalog';

export type R6AnimStateName =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'fall'
  | 'climb'
  | 'sit'
  | EmoteId;

export interface R6Pose {
  state: R6AnimStateName;
  bodyY: number;
  bodyPitch: number;
  bodyYaw: number;
  bodyRoll: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  headPitch: number;
  headYaw: number;
  leftArmX: number;
  leftArmZ: number;
  rightArmX: number;
  rightArmZ: number;
  leftLegX: number;
  leftLegZ: number;
  rightLegX: number;
  rightLegZ: number;
}

export interface R6AnimInput {
  speed: number;
  verticalVel: number;
  onGround: boolean;
  isClimbing: boolean;
  isSeated: boolean;
  emote: EmoteId | null;
  walkPhase: number;
  climbPhase: number;
  timeSec: number;
  landImpactTimer: number;
  jumpTakeoffTimer: number;
}

export function createNeutralR6Pose(): R6Pose {
  return {
    state: 'idle',
    bodyY: 0,
    bodyPitch: 0,
    bodyYaw: 0,
    bodyRoll: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    headPitch: 0,
    headYaw: 0,
    leftArmX: 0,
    leftArmZ: 0,
    rightArmX: 0,
    rightArmZ: 0,
    leftLegX: 0,
    leftLegZ: 0,
    rightLegX: 0,
    rightLegZ: 0,
  };
}

export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  const factor = 1 - Math.exp(-lambda * Math.max(0, dt));
  return current + (target - current) * factor;
}

/**
 * Authentic Original Roblox R6 Animation Solver.
 * Note on Three.js Right-Handed Z-rotation for downward (-Y) limbs:
 * - Left Arm (at -X): negative Z rotation tilts outward (-X), positive tilts inward (+X into torso).
 * - Right Arm (at +X): positive Z rotation tilts outward (+X), negative tilts inward (-X into torso).
 * Therefore leftArmZ <= 0 and rightArmZ >= 0 guarantees arms NEVER clip into the torso!
 */
export function computeTargetR6Pose(input: R6AnimInput): R6Pose {
  const pose = createNeutralR6Pose();
  const t = input.timeSec;

  if (input.isClimbing) {
    pose.state = 'climb';
    const cp = input.climbPhase;
    const armSwing = Math.sin(cp) * 0.9;
    const legSwing = Math.sin(cp) * 0.7;
    pose.leftArmX = -1.75 + armSwing;
    pose.rightArmX = -1.75 - armSwing;
    pose.leftArmZ = -0.04;
    pose.rightArmZ = 0.04;
    pose.leftLegX = -0.3 - legSwing;
    pose.rightLegX = -0.3 + legSwing;
  } else if (input.isSeated || input.emote === 'sit') {
    pose.state = 'sit';
    pose.bodyY = -1.0;
    pose.leftLegX = -Math.PI / 2;
    pose.rightLegX = -Math.PI / 2;
    pose.leftArmX = -0.3;
    pose.rightArmX = -0.3;
    pose.leftArmZ = -0.02;
    pose.rightArmZ = 0.02;
  } else if (!input.onGround) {
    if (input.verticalVel >= -1.5) {
      pose.state = 'jump';
      // Original Roblox R6 Jump: both arms straight overhead, slightly flared outward
      pose.leftArmX = -2.95;
      pose.rightArmX = -2.95;
      pose.leftArmZ = -0.05;
      pose.rightArmZ = 0.05;
      pose.leftLegX = -0.18;
      pose.rightLegX = 0.14;
    } else {
      pose.state = 'fall';
      // Original Roblox R6 Freefall: arms high with slight flare
      pose.leftArmX = -2.65 + Math.sin(t * 10) * 0.08;
      pose.rightArmX = -2.65 - Math.sin(t * 10) * 0.08;
      pose.leftArmZ = -0.08;
      pose.rightArmZ = 0.08;
      pose.leftLegX = 0.1 + Math.sin(t * 8) * 0.06;
      pose.rightLegX = -0.1 - Math.sin(t * 8) * 0.06;
    }
  } else if (input.speed > 0.45) {
    pose.state = 'walk';
    // Classic Roblox R6 straight-limb pendulum walk synced to speed/distance
    const p = input.walkPhase;
    const speedRatio = Math.min(1.15, input.speed / 16);
    const swingAmp = 0.92 * Math.max(0.45, speedRatio);
    const sw = Math.sin(p) * swingAmp;
    pose.bodyY = Math.abs(Math.cos(p)) * 0.08 * speedRatio;
    pose.leftArmX = sw;
    pose.rightArmX = -sw;
    pose.leftArmZ = -0.02;
    pose.rightArmZ = 0.02;
    pose.leftLegX = -sw;
    pose.rightLegX = sw;
  } else if (input.emote) {
    pose.state = input.emote;
    applyEmotePose(pose, input.emote, t);
  } else {
    pose.state = 'idle';
    // Original Roblox R6 Idle: straight vertical arms with subtle breathing sway
    const breath = Math.sin(t * 1.9);
    pose.leftArmX = breath * 0.045;
    pose.rightArmX = -breath * 0.045;
    pose.leftArmZ = -0.015;
    pose.rightArmZ = 0.015;

    // Classic Roblox R6 periodic head look-around
    const cycle = t % 8.0;
    if (cycle > 4.8 && cycle < 7.2) {
      const lookWindow = Math.sin(((cycle - 4.8) / 2.4) * Math.PI);
      pose.headYaw = Math.sin((cycle - 4.8) * 2.5) * 0.28 * lookWindow;
    }
  }

  return pose;
}

function applyEmotePose(pose: R6Pose, emote: EmoteId, t: number): void {
  switch (emote) {
    case 'wave': {
      pose.rightArmX = -2.7;
      pose.rightArmZ = 0.35 + Math.sin(t * 10.5) * 0.32;
      pose.leftArmZ = -0.02;
      pose.headYaw = 0.14;
      break;
    }
    case 'dance': {
      const beat = t * 7.5;
      pose.bodyY = Math.abs(Math.sin(beat)) * 0.16;
      pose.bodyYaw = Math.sin(beat * 0.5) * 0.28;
      pose.leftArmX = -0.85 + Math.sin(beat) * 0.8;
      pose.rightArmX = -0.85 - Math.sin(beat) * 0.8;
      pose.leftArmZ = -0.18;
      pose.rightArmZ = 0.18;
      pose.leftLegX = Math.sin(beat) * 0.38;
      pose.rightLegX = -Math.sin(beat) * 0.38;
      break;
    }
    case 'dance2': {
      const beat = t * 9.0;
      pose.bodyY = Math.abs(Math.cos(beat)) * 0.18;
      pose.bodyYaw = Math.cos(beat * 0.5) * 0.35;
      pose.leftArmX = -2.1 + Math.sin(beat) * 0.6;
      pose.rightArmX = -2.1 + Math.cos(beat) * 0.6;
      pose.leftArmZ = -0.22;
      pose.rightArmZ = 0.22;
      pose.leftLegX = Math.cos(beat) * 0.32;
      pose.rightLegX = -Math.cos(beat) * 0.32;
      break;
    }
    case 'cheer': {
      const beat = t * 9.5;
      pose.bodyY = Math.abs(Math.sin(beat)) * 0.22;
      pose.leftArmX = -2.8;
      pose.rightArmX = -2.8;
      pose.leftArmZ = -0.15 - Math.abs(Math.sin(beat)) * 0.15;
      pose.rightArmZ = 0.15 + Math.abs(Math.sin(beat)) * 0.15;
      break;
    }
    case 'laugh': {
      const ch = t * 14;
      pose.bodyPitch = -0.14 + Math.sin(ch) * 0.06;
      pose.headPitch = -0.2 + Math.sin(ch) * 0.12;
      pose.leftArmX = -0.75;
      pose.rightArmX = -0.75;
      pose.leftArmZ = -0.1;
      pose.rightArmZ = 0.1;
      break;
    }
    case 'point': {
      pose.bodyYaw = -0.2;
      pose.rightArmX = -1.55;
      pose.rightArmZ = 0.04;
      pose.leftArmZ = -0.02;
      pose.headYaw = 0.16;
      break;
    }
    case 'sit': {
      pose.bodyY = -1.0;
      pose.leftLegX = -Math.PI / 2;
      pose.rightLegX = -Math.PI / 2;
      break;
    }
  }
}

export function blendR6Pose(current: R6Pose, target: R6Pose, dt: number): R6Pose {
  const k = 28;
  return {
    state: target.state,
    bodyY: dampValue(current.bodyY, target.bodyY, k, dt),
    bodyPitch: dampValue(current.bodyPitch, target.bodyPitch, k, dt),
    bodyYaw: dampValue(current.bodyYaw, target.bodyYaw, k, dt),
    bodyRoll: dampValue(current.bodyRoll, target.bodyRoll, k, dt),
    scaleX: dampValue(current.scaleX, target.scaleX, 20, dt),
    scaleY: dampValue(current.scaleY, target.scaleY, 20, dt),
    scaleZ: dampValue(current.scaleZ, target.scaleZ, 20, dt),
    headPitch: dampValue(current.headPitch, target.headPitch, 20, dt),
    headYaw: dampValue(current.headYaw, target.headYaw, 20, dt),
    leftArmX: dampValue(current.leftArmX, target.leftArmX, k, dt),
    leftArmZ: dampValue(current.leftArmZ, target.leftArmZ, k, dt),
    rightArmX: dampValue(current.rightArmX, target.rightArmX, k, dt),
    rightArmZ: dampValue(current.rightArmZ, target.rightArmZ, k, dt),
    leftLegX: dampValue(current.leftLegX, target.leftLegX, k, dt),
    leftLegZ: dampValue(current.leftLegZ, target.leftLegZ, k, dt),
    rightLegX: dampValue(current.rightLegX, target.rightLegX, k, dt),
    rightLegZ: dampValue(current.rightLegZ, target.rightLegZ, k, dt),
  };
}
