import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  SHOP_CATALOG,
  type AvatarConfig,
} from './catalog';
import {
  blendR6Pose,
  computeTargetR6Pose,
  createNeutralR6Pose,
  type R6Pose,
} from './r6Animation';
import type { TrussZone, WorldBox } from './physics';

export interface R6CharacterRig {
  name: string;
  isLocal: boolean;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Group;
  headPlainMat: THREE.MeshStandardMaterial;
  headFaceMat: THREE.MeshStandardMaterial;
  torso: THREE.Mesh;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  accGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  pose: R6Pose;
  walkPhase: number;
  labelEl?: HTMLDivElement;
  bubbleStack?: HTMLDivElement;
  micBadge?: HTMLDivElement;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function applyStudioEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();
}

export function createBaseplateTexture(rx: number, ry: number, maxAnisotropy = 4): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#383d46';
  ctx.fillRect(0, 0, 128, 128);
  for (let gx = 0; gx < 2; gx++) {
    for (let gy = 0; gy < 2; gy++) {
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx * 64, gy * 64, 64, 64);
      ctx.beginPath();
      ctx.arc(gx * 64 + 32, gy * 64 + 32, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStudPartTexture(hexColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 128, 128);
  // Subtle Roblox stud ring
  ctx.beginPath();
  ctx.arc(64, 64, 18, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpawnTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#555b66';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 94px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoundedHeadFaceTexture(skinColor: string, faceStr: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, 1024, 256);

  // Classic Roblox R6 faces
  ctx.fillStyle = '#111111';
  ctx.strokeStyle = '#111111';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (faceStr === 'B)') {
    // Cool sunglasses
    ctx.fillStyle = '#14161c';
    ctx.fillRect(450, 88, 52, 30);
    ctx.fillRect(522, 88, 52, 30);
    ctx.fillRect(442, 95, 140, 8);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(512, 128, 30, 0.18 * Math.PI, 0.72 * Math.PI);
    ctx.stroke();
  } else if (faceStr === 'XD') {
    ctx.lineWidth = 9;
    // >< eyes
    ctx.beginPath();
    ctx.moveTo(465, 92); ctx.lineTo(492, 106); ctx.lineTo(465, 120);
    ctx.moveTo(559, 92); ctx.lineTo(532, 106); ctx.lineTo(559, 120);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(512, 132, 34, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.stroke();
  } else if (faceStr === ':O') {
    ctx.beginPath(); ctx.ellipse(480, 102, 10, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(544, 102, 10, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(512, 150, 16, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2a0e12';
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath(); ctx.ellipse(480, 104, 10, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(544, 104, 10, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 10;
    ctx.beginPath();
    if (faceStr === ':D') {
      ctx.arc(512, 132, 34, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.arc(512, 126, 35, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildAccessoryMesh3D(shape: string, colorHex: string): THREE.Group {
  const g = new THREE.Group();
  const isMetal = shape === 'crown' || shape === 'valk';
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: isMetal ? 0.25 : 0.65,
    metalness: isMetal ? 0.72 : 0.0,
    envMapIntensity: isMetal ? 0.85 : 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.35,
    metalness: 0.2,
    envMapIntensity: 0.2,
  });

  if (shape === 'cap') {
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.7, 0.42, 24), mat);
    dome.position.y = 0.05;
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), trimMat);
    button.position.y = 0.28;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 0.62), mat);
    visor.position.set(0, -0.08, 0.62);
    g.add(dome, button, visor);
  } else if (shape === 'crown') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.28, 8), mat);
    g.add(band);
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.35, 4), mat);
      const a = (i / 4) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 0.44, 0.28, Math.sin(a) * 0.44);
      g.add(sp);
    }
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.15, metalness: 0.2 })
    );
    gem.position.set(0, 0.05, 0.58);
    g.add(gem);
  } else if (shape === 'halo') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.09, 10, 28),
      new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.45, roughness: 0.2 })
    );
    halo.rotation.x = Math.PI / 2;
    g.add(halo);
  } else if (shape === 'tophat') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.09, 24), mat);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.63, 0.63, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: '#d93030', roughness: 0.4 })
    );
    band.position.y = 0.11;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.72, 24), mat);
    top.position.y = 0.38;
    g.add(brim, band, top);
  } else if (shape === 'horns') {
    const l = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.68, 10), mat);
    l.position.set(-0.48, 0.25, 0);
    l.rotation.z = 0.45;
    const r = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.68, 10), mat);
    r.position.set(0.48, 0.25, 0);
    r.rotation.z = -0.45;
    g.add(l, r);
  } else if (shape === 'headphones') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.07, 10, 24, Math.PI), mat);
    arc.position.y = -0.15;
    const padMat = new THREE.MeshStandardMaterial({ color: '#335fff', roughness: 0.35, metalness: 0.3 });
    const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 16), padMat);
    cupL.rotation.z = Math.PI / 2;
    cupL.position.set(-0.72, -0.5, 0);
    const cupR = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 16), padMat);
    cupR.rotation.z = Math.PI / 2;
    cupR.position.set(0.72, -0.5, 0);
    g.add(arc, cupL, cupR);
  } else if (shape === 'valk') {
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.38, 16), mat);
    helm.position.y = 0.04;
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.45), trimMat);
    wingL.position.set(-0.78, 0.24, -0.12);
    wingL.rotation.z = 0.38;
    wingL.rotation.x = -0.25;
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.45), trimMat);
    wingR.position.set(0.78, 0.24, -0.12);
    wingR.rotation.z = -0.38;
    wingR.rotation.x = -0.25;
    g.add(helm, wingL, wingR);
  }

  return g;
}

export function buildR6Character(
  name: string,
  avatarCfg: AvatarConfig,
  isLocal = false,
  isPreview = false,
  labelHost?: HTMLElement
): R6CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const torsoMat = new THREE.MeshStandardMaterial({
    map: createStudPartTexture(avatarCfg.torso),
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });
  const legMat = new THREE.MeshStandardMaterial({
    map: createStudPartTexture(avatarCfg.legs),
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });
  const armMat = new THREE.MeshStandardMaterial({
    map: createStudPartTexture(avatarCfg.arms),
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });
  const headPlainMat = new THREE.MeshStandardMaterial({
    color: avatarCfg.head,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });
  const headFaceMat = new THREE.MeshStandardMaterial({
    map: createRoundedHeadFaceTexture(avatarCfg.head, avatarCfg.face),
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });

  // Classic Roblox R6 Rounded Head
  const head = new THREE.Group();
  head.position.set(0, 4.6, 0);
  const headCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.64, 0.64, 0.92, 24),
    [headFaceMat, headPlainMat, headPlainMat]
  );
  headCyl.rotation.y = Math.PI;
  headCyl.castShadow = true;
  const headTopCap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.64, 0.14, 24), headPlainMat);
  headTopCap.position.y = 0.53;
  const headBottomCap = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.5, 0.14, 24), headPlainMat);
  headBottomCap.position.y = -0.53;
  head.add(headCyl, headTopCap, headBottomCap);
  bodyPivot.add(head);

  // R6 Torso (2 x 2 x 1)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 1.0), torsoMat);
  torso.position.set(0, 3.0, 0);
  torso.castShadow = true;
  bodyPivot.add(torso);

  // R6 Shoulder-Pivoted Left & Right Arms (clear 0.06 stud seam outside 2.0-wide torso so zero clipping)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-1.54, 3.85, 0);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.98, 0.96), armMat);
  leftArm.position.set(0, -0.85, 0);
  leftArm.castShadow = true;
  leftArmPivot.add(leftArm);
  bodyPivot.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(1.54, 3.85, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.98, 0.96), armMat);
  rightArm.position.set(0, -0.85, 0);
  rightArm.castShadow = true;
  rightArmPivot.add(rightArm);
  bodyPivot.add(rightArmPivot);

  // R6 Hip-Pivoted Left & Right Legs (1 x 2 x 1)
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.5, 2.0, 0);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.0, 0.98), legMat);
  leftLeg.position.set(0, -1.0, 0);
  leftLeg.castShadow = true;
  leftLegPivot.add(leftLeg);
  bodyPivot.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.5, 2.0, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.0, 0.98), legMat);
  rightLeg.position.set(0, -1.0, 0);
  rightLeg.castShadow = true;
  rightLegPivot.add(rightLeg);
  bodyPivot.add(rightLegPivot);

  const accGroup = new THREE.Group();
  head.add(accGroup);

  // Ground Contact Shadow Disc
  const shadowGeo = new THREE.CircleGeometry(1.15, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: isPreview ? 0.22 : 0.34, depthWrite: false })
  );
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const rig: R6CharacterRig = {
    name,
    isLocal,
    root,
    bodyPivot,
    head,
    headPlainMat,
    headFaceMat,
    torso,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    accGroup,
    contactShadow,
    pose: createNeutralR6Pose(),
    walkPhase: 0,
  };

  if (!isPreview && labelHost) {
    const labelEl = document.createElement('div');
    labelEl.className = 'fixed top-0 left-0 flex flex-col items-center gap-1 whitespace-nowrap pointer-events-none';
    labelEl.style.willChange = 'transform';
    labelEl.innerHTML = `
      <div class="bubble-stack flex flex-col items-center gap-1.5 mb-0.5"></div>
      <div class="mic-overhead-badge hidden w-6 h-6 rounded-full bg-[#12141a]/90 border border-white/30 items-center justify-center text-white">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
      </div>
      ${isLocal ? '' : `<div class="rbx-nametag-shadow text-white text-[13.5px] font-extrabold tracking-wide">${name.replace(/</g, '&lt;')}</div>`}
    `;
    labelHost.appendChild(labelEl);
    rig.labelEl = labelEl;
    rig.bubbleStack = labelEl.querySelector('.bubble-stack') as HTMLDivElement;
    rig.micBadge = labelEl.querySelector('.mic-overhead-badge') as HTMLDivElement;
  }

  return rig;
}

export function applyAccessoryToRig(rig: R6CharacterRig, accId: string | null): void {
  while (rig.accGroup.children.length) {
    rig.accGroup.remove(rig.accGroup.children[0]);
  }
  if (!accId) return;
  const item = SHOP_CATALOG.find((i) => i.id === accId);
  if (!item) return;
  const mesh = buildAccessoryMesh3D(item.shape, item.color);
  mesh.position.y = item.shape === 'halo' ? 0.92 : 0.65;
  rig.accGroup.add(mesh);
}

export function applyAvatarToRig(rig: R6CharacterRig, cfg: AvatarConfig, accId: string | null): void {
  const torsoMat = rig.torso.material as THREE.MeshStandardMaterial;
  const leftArmMat = rig.leftArm.material as THREE.MeshStandardMaterial;
  const rightArmMat = rig.rightArm.material as THREE.MeshStandardMaterial;
  const leftLegMat = rig.leftLeg.material as THREE.MeshStandardMaterial;
  const rightLegMat = rig.rightLeg.material as THREE.MeshStandardMaterial;

  torsoMat.map = createStudPartTexture(cfg.torso);
  torsoMat.needsUpdate = true;

  const armTex = createStudPartTexture(cfg.arms);
  leftArmMat.map = armTex;
  leftArmMat.needsUpdate = true;
  rightArmMat.map = armTex;
  rightArmMat.needsUpdate = true;

  const legTex = createStudPartTexture(cfg.legs);
  leftLegMat.map = legTex;
  leftLegMat.needsUpdate = true;
  rightLegMat.map = legTex;
  rightLegMat.needsUpdate = true;

  rig.headPlainMat.color.set(cfg.head);
  rig.headFaceMat.map = createRoundedHeadFaceTexture(cfg.head, cfg.face);
  rig.headFaceMat.needsUpdate = true;

  applyAccessoryToRig(rig, accId);
}

export function applyR6PoseToRig(rig: R6CharacterRig, targetPose: R6Pose, dt: number): void {
  rig.pose = blendR6Pose(rig.pose, targetPose, dt);
  const p = rig.pose;

  rig.bodyPivot.position.y = p.bodyY;
  rig.bodyPivot.rotation.set(p.bodyPitch, p.bodyYaw, p.bodyRoll);
  rig.bodyPivot.scale.set(p.scaleX, p.scaleY, p.scaleZ);

  rig.head.rotation.set(p.headPitch, p.headYaw, 0);

  rig.leftArmPivot.rotation.set(p.leftArmX, 0, p.leftArmZ);
  rig.rightArmPivot.rotation.set(p.rightArmX, 0, p.rightArmZ);
  rig.leftLegPivot.rotation.set(p.leftLegX, 0, p.leftLegZ);
  rig.rightLegPivot.rotation.set(p.rightLegX, 0, p.rightLegZ);
}

export function createRobloxSkyDome(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3a84db) },
      midColor: { value: new THREE.Color(0x78bbf8) },
      bottomColor: { value: new THREE.Color(0xd5ecff) },
      sunDir: { value: new THREE.Vector3(55, 90, 55).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vWorldPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 d = normalize(vWorldPos);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.25, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        float sunAmt = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.96, 0.82) * pow(sunAmt, 140.0) * 1.4;
        col += vec3(1.0, 0.94, 0.8) * pow(sunAmt, 14.0) * 0.18;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 16), mat);
  mesh.renderOrder = -1;
  return mesh;
}

export function buildCrossroadsWorld(
  scene: THREE.Scene,
  boxes: WorldBox[],
  _trusses: TrussZone[],
  maxAnisotropy: number
): void {
  const bpMat = new THREE.MeshStandardMaterial({
    map: createBaseplateTexture(300, 300, maxAnisotropy),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });

  for (const box of boxes) {
    if (box.isBaseplate) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), bpMat);
      m.position.set(box.x, box.y, box.z);
      m.receiveShadow = true;
      scene.add(m);
    } else if (box.isSpawn) {
      const spMat = [0, 1, 2, 3, 4, 5].map((idx) =>
        idx === 2
          ? new THREE.MeshStandardMaterial({
              map: createSpawnTexture(),
              roughness: 0.84,
              metalness: 0.0,
              envMapIntensity: 0.0,
            })
          : new THREE.MeshStandardMaterial({
              color: '#555b66',
              roughness: 0.88,
              metalness: 0.0,
              envMapIntensity: 0.0,
            })
      );
      const m = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), spMat);
      m.position.set(box.x, box.y, box.z);
      m.receiveShadow = true;
      scene.add(m);
    }
  }

  // Stylized High Sky Clouds (high above horizon, clean baseplate below)
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
  for (let i = 0; i < 14; i++) {
    const cloudGrp = new THREE.Group();
    const angle = (i / 14) * Math.PI * 2 + 0.25;
    const rad = 180 + (i % 3) * 70;
    const baseW = 26 + (i % 4) * 7;
    const puffMain = new THREE.Mesh(new THREE.BoxGeometry(baseW, 3.2, 16), cloudMat);
    const puffTop = new THREE.Mesh(new THREE.BoxGeometry(baseW * 0.62, 2.8, 11), cloudMat);
    puffTop.position.set(2, 2.4, 0);
    const puffSide = new THREE.Mesh(new THREE.BoxGeometry(baseW * 0.45, 2.2, 10), cloudMat);
    puffSide.position.set(-baseW * 0.35, 1.1, 2);
    cloudGrp.add(puffMain, puffTop, puffSide);
    cloudGrp.position.set(Math.cos(angle) * rad, 110 + (i % 4) * 9, Math.sin(angle) * rad);
    scene.add(cloudGrp);
  }
}

// Shared offscreen thumbnail renderer for 3D Shop & Portraits
let thumbRenderer: THREE.WebGLRenderer | null = null;
let thumbScene: THREE.Scene | null = null;
let thumbCam: THREE.PerspectiveCamera | null = null;
const thumbCache = new Map<string, string>();

export function get3DItemThumb(
  cacheKey: string,
  buildFn: (sc: THREE.Scene, cam: THREE.PerspectiveCamera) => void
): string {
  if (thumbCache.has(cacheKey)) return thumbCache.get(cacheKey)!;
  try {
    if (!thumbRenderer) {
      thumbRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      thumbRenderer.setSize(128, 128);
      thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
      thumbRenderer.toneMapping = THREE.NoToneMapping;
      thumbScene = new THREE.Scene();
      thumbCam = new THREE.PerspectiveCamera(40, 1, 0.1, 40);
      thumbScene.add(new THREE.HemisphereLight(0xf5f9ff, 0x353b4a, 1.35));
      const dl = new THREE.DirectionalLight(0xffffff, 2.05);
      dl.position.set(3, 5, 4);
      thumbScene.add(dl);
    }
    while (thumbScene!.children.length > 2) {
      thumbScene!.remove(thumbScene!.children[2]);
    }
    buildFn(thumbScene!, thumbCam!);
    thumbRenderer.render(thumbScene!, thumbCam!);
    const url = thumbRenderer.domElement.toDataURL('image/png');
    thumbCache.set(cacheKey, url);
    return url;
  } catch {
    return '';
  }
}

export function generateAvatarPortrait(cfg: AvatarConfig, accId: string | null = null): string {
  return get3DItemThumb(`p_${cfg.head}_${cfg.torso}_${cfg.face}_${accId ?? 'none'}`, (sc, cam) => {
    const rig = buildR6Character('', cfg, false, true);
    applyAccessoryToRig(rig, accId);
    rig.root.rotation.y = 0.34;
    sc.add(rig.root);
    cam.position.set(0, 4.15, 3.7);
    cam.lookAt(0, 3.9, 0);
  });
}
