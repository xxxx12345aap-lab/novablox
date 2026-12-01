import type { EmoteId } from './catalog';

export interface WorldBox {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  isBaseplate?: boolean;
  isSpawn?: boolean;
  isJumpPad?: boolean;
  jumpBoost?: number;
  isSeat?: boolean;
  seatYaw?: number;
}

export interface TrussZone {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface PlayerPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  onGround: boolean;
  wasOnGround: boolean;
  isClimbing: boolean;
  isSeated: boolean;
  coyoteTime: number;
  jumpBufferTime: number;
  walkPhase: number;
  climbPhase: number;
  emote: EmoteId | null;
  emoteTimer: number;
  jumpTakeoffTimer: number;
  landImpactTimer: number;
}

export interface MoveInput {
  forward: number; // -1..1 (W = -1, S = +1)
  strafe: number;  // -1..1 (A = -1, D = +1)
  jumpPressed: boolean;
  jumpJustPressed: boolean;
  camYaw: number;
  shiftLock: boolean;
}

export interface StepResult {
  jumped: boolean;
  landed: boolean;
  bouncedOnPad: boolean;
  respawned: boolean;
}

export const WALK_SPEED = 16.0;
export const JUMP_VELOCITY = 25.0;
export const GRAVITY = 66.0;
export const CLIMB_SPEED = 11.5;
export const PLAYER_RADIUS = 0.85;
export const PLAYER_HEIGHT = 5.1;

export function createInitialPlayerPhysics(): PlayerPhysicsState {
  return {
    x: 0,
    y: 0.6,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI,
    onGround: false,
    wasOnGround: false,
    isClimbing: false,
    isSeated: false,
    coyoteTime: 0,
    jumpBufferTime: 0,
    walkPhase: 0,
    climbPhase: 0,
    emote: null,
    emoteTimer: 0,
    jumpTakeoffTimer: 0,
    landImpactTimer: 0,
  };
}

export function createWorldLayout(): { boxes: WorldBox[]; trusses: TrussZone[] } {
  const boxes: WorldBox[] = [
    // Classic 600x600 Baseplate (top at y = 0)
    { id: 'baseplate', x: 0, y: -2, z: 0, w: 600, h: 4, d: 600, color: '#4d525c', isBaseplate: true },
    // Central SpawnLocation (top at y = 0.5)
    { id: 'spawn', x: 0, y: 0.25, z: 0, w: 12, h: 0.5, d: 12, color: '#6b727d', isSpawn: true },
  ];

  const trusses: TrussZone[] = [];

  return { boxes, trusses };
}

export function checkAABB(
  px: number,
  py: number,
  pz: number,
  r: number,
  h: number,
  box: { x: number; y: number; z: number; w: number; h: number; d: number }
): boolean {
  return (
    px + r > box.x - box.w / 2 &&
    px - r < box.x + box.w / 2 &&
    py + h > box.y - box.h / 2 &&
    py < box.y + box.h / 2 &&
    pz + r > box.z - box.d / 2 &&
    pz - r < box.z + box.d / 2
  );
}

export function stepPlayerPhysics(
  p: PlayerPhysicsState,
  input: MoveInput,
  boxes: WorldBox[],
  trusses: TrussZone[],
  rawDt: number
): StepResult {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const result: StepResult = {
    jumped: false,
    landed: false,
    bouncedOnPad: false,
    respawned: false,
  };

  p.wasOnGround = p.onGround;
  p.jumpTakeoffTimer = Math.max(0, p.jumpTakeoffTimer - dt);
  p.landImpactTimer = Math.max(0, p.landImpactTimer - dt);

  if (p.emoteTimer > 0) {
    p.emoteTimer -= dt;
    if (p.emoteTimer <= 0) {
      p.emote = null;
      p.emoteTimer = 0;
    }
  }

  let inX = input.strafe;
  let inZ = input.forward;
  const inLen = Math.hypot(inX, inZ);
  if (inLen > 1) {
    inX /= inLen;
    inZ /= inLen;
  }

  const sinY = Math.sin(input.camYaw);
  const cosY = Math.cos(input.camYaw);
  const moveX = inX * cosY + inZ * sinY;
  const moveZ = -inX * sinY + inZ * cosY;

  p.vx = moveX * WALK_SPEED;
  p.vz = moveZ * WALK_SPEED;

  if (input.shiftLock) {
    p.yaw = input.camYaw + Math.PI;
  } else if (inLen > 0.08) {
    const targetYaw = Math.atan2(moveX, moveZ);
    let diff = targetYaw - p.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.yaw += diff * Math.min(1, dt * 15);
    // Moving breaks out of standing/sitting emotes just like Roblox
    if (p.emote) {
      p.emote = null;
      p.emoteTimer = 0;
    }
    p.isSeated = false;
  }

  // Check if touching a truss ladder
  let touchingTruss = false;
  for (const tr of trusses) {
    if (checkAABB(p.x, p.y + 0.5, p.z, PLAYER_RADIUS + 0.35, 3.0, tr)) {
      touchingTruss = true;
      break;
    }
  }

  p.isClimbing = touchingTruss && (Math.abs(inZ) > 0.15 || input.jumpPressed);

  if (input.jumpJustPressed) {
    p.jumpBufferTime = 0.12;
  } else {
    p.jumpBufferTime = Math.max(0, p.jumpBufferTime - dt);
  }

  if (p.onGround) {
    p.coyoteTime = 0.12;
  } else {
    p.coyoteTime = Math.max(0, p.coyoteTime - dt);
  }

  if (p.isClimbing) {
    p.vy = inZ < -0.1 || input.jumpPressed ? CLIMB_SPEED : inZ > 0.1 ? -CLIMB_SPEED * 0.7 : 0;
    p.climbPhase += Math.abs(p.vy) * dt * 1.1;
    p.onGround = false;
    p.isSeated = false;
  } else {
    if ((input.jumpPressed && p.coyoteTime > 0) || (p.jumpBufferTime > 0 && p.onGround)) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
      p.coyoteTime = 0;
      p.jumpBufferTime = 0;
      p.emote = null;
      p.emoteTimer = 0;
      p.isSeated = false;
      p.jumpTakeoffTimer = 0.14;
      result.jumped = true;
    }
    p.vy -= GRAVITY * dt;
  }

  // Horizontal X + collision
  p.x += p.vx * dt;
  for (const b of boxes) {
    if (checkAABB(p.x, p.y + 0.45, p.z, PLAYER_RADIUS, PLAYER_HEIGHT - 0.5, b)) {
      p.x = p.vx > 0 ? b.x - b.w / 2 - PLAYER_RADIUS : b.x + b.w / 2 + PLAYER_RADIUS;
    }
  }

  // Horizontal Z + collision
  p.z += p.vz * dt;
  for (const b of boxes) {
    if (checkAABB(p.x, p.y + 0.45, p.z, PLAYER_RADIUS, PLAYER_HEIGHT - 0.5, b)) {
      p.z = p.vz > 0 ? b.z - b.d / 2 - PLAYER_RADIUS : b.z + b.d / 2 + PLAYER_RADIUS;
    }
  }

  // Vertical Y + ground / seat / bounce pad detection
  const prevY = p.y;
  p.y += p.vy * dt;
  p.onGround = false;

  for (const b of boxes) {
    if (checkAABB(p.x, p.y, p.z, PLAYER_RADIUS, PLAYER_HEIGHT, b)) {
      const top = b.y + b.h / 2;
      if (p.vy <= 0 && prevY >= top - 0.75) {
        p.y = top;
        if (b.isJumpPad) {
          p.vy = b.jumpBoost ?? 46;
          p.onGround = false;
          p.jumpTakeoffTimer = 0.16;
          result.bouncedOnPad = true;
        } else {
          if (!p.wasOnGround && p.vy < -14) {
            p.landImpactTimer = 0.14;
            result.landed = true;
          }
          p.vy = 0;
          p.onGround = true;
          if (b.isSeat && inLen < 0.08 && !input.jumpPressed) {
            p.isSeated = true;
            if (typeof b.seatYaw === 'number') p.yaw = b.seatYaw;
          }
        }
      } else if (p.vy > 0 && prevY + PLAYER_HEIGHT <= b.y - b.h / 2 + 0.6) {
        p.y = b.y - b.h / 2 - PLAYER_HEIGHT;
        p.vy = 0;
      }
    }
  }

  // Advance distance-synced walk phase (zero foot skate!)
  const horizSpeed = Math.hypot(p.vx, p.vz);
  if (p.onGround && horizSpeed > 0.45) {
    p.walkPhase += horizSpeed * dt * 0.68;
  }

  // Void safety respawn
  if (p.y < -35) {
    p.x = 0;
    p.y = 0.6;
    p.z = 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.emote = null;
    p.isSeated = false;
    result.respawned = true;
  }

  return result;
}
