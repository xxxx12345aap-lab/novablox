import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowUp,
  HelpCircle,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Send,
  Settings,
  Users,
} from 'lucide-react';
import {
  AVATAR_PRESETS,
  type AvatarConfig,
  type EmoteId,
} from '../game/catalog';
import type { NovaNetworkManager, RemoteStatePacket } from '../game/network';
import {
  createInitialPlayerPhysics,
  createWorldLayout,
  stepPlayerPhysics,
  type PlayerPhysicsState,
} from '../game/physics';
import { computeTargetR6Pose } from '../game/r6Animation';
import { playBouncePadSound, playJumpSound, playLandingSound, playUiClickSound } from '../game/sound';
import {
  applyAvatarToRig,
  applyR6PoseToRig,
  buildCrossroadsWorld,
  buildR6Character,
  createRobloxSkyDome,
  detectSoftwareWebGL,
  type R6CharacterRig,
} from '../game/threeWorld';

export interface ChatLine {
  id: number;
  author: string;
  text: string;
  color: string;
}

interface RemotePlayerEntry {
  name: string;
  rig: R6CharacterRig;
  targetPos: THREE.Vector3;
  targetYaw: number;
  speed: number;
  vy: number;
  onGround: boolean;
  isClimbing: boolean;
  isSeated: boolean;
  emote: EmoteId | null;
  micOn: boolean;
  micSpeaking: boolean;
  lastSeen: number;
}

interface GameViewportProps {
  username: string;
  roomId: string;
  avatar: AvatarConfig;
  equippedAcc: string | null;
  friendsSet: Set<string>;
  network: NovaNetworkManager;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onLeaveGame: () => void;
  onToast: (msg: string) => void;
}

export const GameViewport: React.FC<GameViewportProps> = ({
  username,
  roomId,
  avatar,
  equippedAcc,
  friendsSet,
  network,
  isFullscreen,
  onToggleFullscreen,
  onLeaveGame,
  onToast,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const labelsHostRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);

  // HUD React states (updated only on discrete user actions / events, never at 60Hz)
  const [escOpen, setEscOpen] = useState(false);
  const [escTab, setEscTab] = useState<'people' | 'settings' | 'help'>('people');
  const [chatVisible, setChatVisible] = useState(true);
  const [leaderboardVisible, setLeaderboardVisible] = useState(() => window.innerWidth >= 768);
  const [chatInput, setChatInput] = useState('');
  const [chatLines, setChatLines] = useState<ChatLine[]>([
    {
      id: 1,
      author: 'النظام',
      text: 'أهلاً بك! تحرك بمفاتيح الحركة واقفز بمسافة، واضغط / للدردشة.',
      color: '#38efdf',
    },
  ]);

  // Settings
  const [volume, setVolume] = useState(8);
  const [sensitivity, setSensitivity] = useState(5);
  const [touchMode, setTouchMode] = useState(
    () => typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  );
  const [graphicsQuality, setGraphicsQuality] = useState<'high' | 'low'>('high');
  const [skyTime, setSkyTime] = useState<'day' | 'sunset' | 'night'>('day');
  const [micEnabled, setMicEnabled] = useState(false);
  const [micLoopback, setMicLoopback] = useState(false);
  const [micSpeaking, setMicSpeaking] = useState(false);
  const [playerList, setPlayerList] = useState<{ name: string; micOn: boolean }[]>([
    { name: username, micOn: false },
  ]);

  // Mutable simulation refs so WebGL scene never tears down on HUD updates
  const settingsRef = useRef({
    volume: 8,
    sensitivity: 5,
    graphicsQuality: 'high' as 'high' | 'low',
    skyTime: 'day' as 'day' | 'sunset' | 'night',
    escOpen: false,
    micEnabled: false,
    micLoopback: false,
    micSpeaking: false,
  });
  settingsRef.current = {
    volume,
    sensitivity,
    graphicsQuality,
    skyTime,
    escOpen,
    micEnabled,
    micLoopback,
    micSpeaking,
  };

  const avatarRef = useRef({ avatar, equippedAcc });
  avatarRef.current = { avatar, equippedAcc };

  const physicsRef = useRef<PlayerPhysicsState>(createInitialPlayerPhysics());
  const keysRef = useRef<Record<string, boolean>>({});
  const jumpJustPressedRef = useRef(false);
  const joyInputRef = useRef({ x: 0, y: 0 });
  const camStateRef = useRef({
    yaw: 0,
    pitch: 0.26,
    dist: 14.5,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const sceneRefs = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    localRig?: R6CharacterRig;
    skyDome?: THREE.Mesh;
    ambientLight?: THREE.HemisphereLight;
    dirLight?: THREE.DirectionalLight;
    remotePlayers: Map<string, RemotePlayerEntry>;
    isSwGl: boolean;
  }>({ remotePlayers: new Map(), isSwGl: false });

  // Audio Mic refs
  const micRefs = useRef<{
    stream: MediaStream | null;
    ctx: AudioContext | null;
    analyser: AnalyserNode | null;
    gain: GainNode | null;
    data: Uint8Array<ArrayBuffer> | null;
    simFallback: boolean;
  }>({ stream: null, ctx: null, analyser: null, gain: null, data: null, simFallback: false });

  const appendChat = useCallback((author: string, text: string, color = '#ffffff') => {
    setChatLines((prev) => [...prev.slice(-45), { id: Date.now() + Math.random(), author, text, color }]);
  }, []);

  const showBubbleOnRig = useCallback((rig: R6CharacterRig | undefined, text: string) => {
    if (!rig || !rig.bubbleStack) return;
    const stack = rig.bubbleStack;
    while (stack.children.length >= 3 && stack.firstElementChild) {
      stack.removeChild(stack.firstElementChild);
    }
    const b = document.createElement('div');
    b.className = 'rbx-bubble';
    b.dir = 'rtl';
    b.textContent = text;
    stack.appendChild(b);

    window.setTimeout(() => {
      if (!b.parentElement) return;
      b.classList.add('rbx-bubble-leave');
      window.setTimeout(() => {
        if (b.parentElement) b.remove();
      }, 240);
    }, 6500);
  }, []);

  const syncPlayerListState = useCallback(() => {
    const entries: { name: string; micOn: boolean }[] = [
      { name: username, micOn: settingsRef.current.micEnabled },
    ];
    for (const rp of sceneRefs.current.remotePlayers.values()) {
      entries.push({ name: rp.name, micOn: rp.micOn });
    }
    setPlayerList(entries);
  }, [username]);

  const applySkyToScene = useCallback((mode: 'day' | 'sunset' | 'night') => {
    const { skyDome, scene, ambientLight, dirLight } = sceneRefs.current;
    if (!skyDome || !scene || !ambientLight || !dirLight) return;
    const u = (skyDome.material as THREE.ShaderMaterial).uniforms;
    if (mode === 'day') {
      u.topColor.value.setHex(0x2270d4);
      u.midColor.value.setHex(0x5da9f5);
      u.bottomColor.value.setHex(0xcbe6ff);
      (scene.fog as THREE.Fog).color.setHex(0xc4e2ff);
      ambientLight.intensity = 1.25;
      dirLight.intensity = 2.15;
    } else if (mode === 'sunset') {
      u.topColor.value.setHex(0x4a3f78);
      u.midColor.value.setHex(0xd66d75);
      u.bottomColor.value.setHex(0xffb570);
      (scene.fog as THREE.Fog).color.setHex(0xf3a172);
      ambientLight.intensity = 1.05;
      dirLight.intensity = 1.85;
    } else {
      u.topColor.value.setHex(0x060a16);
      u.midColor.value.setHex(0x111a33);
      u.bottomColor.value.setHex(0x1c2947);
      (scene.fog as THREE.Fog).color.setHex(0x141d35);
      ambientLight.intensity = 0.72;
      dirLight.intensity = 1.05;
    }
  }, []);

  // Sync body state attribute
  useEffect(() => {
    document.body.dataset.state = escOpen ? 'paused' : 'playing';
  }, [escOpen]);

  useEffect(() => {
    applySkyToScene(skyTime);
  }, [skyTime, applySkyToScene]);

  useEffect(() => {
    const { renderer, isSwGl } = sceneRefs.current;
    if (renderer && !isSwGl) {
      renderer.shadowMap.enabled = graphicsQuality === 'high';
    }
  }, [graphicsQuality]);

  useEffect(() => {
    network.setVolume(volume);
  }, [volume, network]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatLines]);

  const resetCharacter = useCallback(() => {
    const p = physicsRef.current;
    p.x = 0;
    p.y = 0.8;
    p.z = 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.emote = null;
    p.emoteTimer = 0;
    p.isSeated = false;
    p.isClimbing = false;
    onToast('تمت إعادة توليد الشخصية');
  }, [onToast]);

  const toggleMicrophone = useCallback(async () => {
    if (settingsRef.current.micEnabled) {
      setMicEnabled(false);
      setMicSpeaking(false);
      micRefs.current.simFallback = false;
      if (micRefs.current.stream) {
        micRefs.current.stream.getTracks().forEach((t) => t.stop());
        micRefs.current.stream = null;
      }
      network.setMicStream(null);
      if (sceneRefs.current.localRig?.micBadge) {
        sceneRefs.current.localRig.micBadge.style.display = 'none';
      }
      onToast('تم إغلاق الميكروفون');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicEnabled(true);
      micRefs.current.simFallback = true;
      onToast('المتصفح يتطلب HTTPS للمايك الحقيقي (تم تفعيل الوضع التوضيحي)');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const gain = ctx.createGain();
      gain.gain.value = settingsRef.current.micLoopback ? 0.8 : 0;
      src.connect(gain);
      gain.connect(ctx.destination);

      micRefs.current = {
        stream,
        ctx,
        analyser,
        gain,
        data: new Uint8Array(analyser.frequencyBinCount),
        simFallback: false,
      };
      network.setMicStream(stream);
      for (const name of sceneRefs.current.remotePlayers.keys()) {
        network.callPeerVoice(name);
      }
      setMicEnabled(true);
      if (sceneRefs.current.localRig?.micBadge) {
        sceneRefs.current.localRig.micBadge.style.display = 'flex';
      }
      onToast('الميكروفون يعمل الآن');
    } catch {
      setMicEnabled(true);
      micRefs.current.simFallback = true;
      if (sceneRefs.current.localRig?.micBadge) {
        sceneRefs.current.localRig.micBadge.style.display = 'flex';
      }
      onToast('تعذر الوصول للمايكروفون — تم تفعيل الوضع التوضيحي');
    }
  }, [network, onToast]);

  // Mount Three.js World ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    const labelsHost = labelsHostRef.current;
    if (!mount || !labelsHost) return;

    const isSwGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSwGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(isSwGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = !isSwGl && settingsRef.current.graphicsQuality === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'block w-full h-full touch-none';
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xc4e2ff, 340, 720);

    const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 2000);

    const skyDome = createRobloxSkyDome();
    scene.add(skyDome);

    const ambientLight = new THREE.HemisphereLight(0xeef6ff, 0x262b36, 1.25);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.15);
    dirLight.position.set(55, 90, 55);
    dirLight.castShadow = !isSwGl;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.camera.left = -70;
    dirLight.shadow.camera.right = 70;
    dirLight.shadow.camera.top = 70;
    dirLight.shadow.camera.bottom = -70;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const { boxes, trusses } = createWorldLayout();
    const maxAniso = isSwGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    buildCrossroadsWorld(scene, boxes, trusses, maxAniso);

    const localRig = buildR6Character(username, avatarRef.current.avatar, true, false, labelsHost);
    applyAvatarToRig(localRig, avatarRef.current.avatar, avatarRef.current.equippedAcc);
    scene.add(localRig.root);

    sceneRefs.current = {
      renderer,
      scene,
      camera,
      localRig,
      skyDome,
      ambientLight,
      dirLight,
      remotePlayers: new Map(),
      isSwGl,
    };

    if (!isSwGl) {
      renderer.compile(scene, camera);
    }

    syncPlayerListState();
    applySkyToScene(settingsRef.current.skyTime);

    // Connect room networking
    network.setInGame(true, roomId);
    network.connectToPublicRoom(roomId, 1);

    const prevOnPacket = network.onPacket;
    network.onPacket = (pkt) => {
      if (pkt.type === 'state') {
        const statePkt = pkt as RemoteStatePacket;
        if (statePkt.roomId !== roomId) return;
        const map = sceneRefs.current.remotePlayers;
        let rp = map.get(statePkt.from);
        if (!rp) {
          const rig = buildR6Character(
            statePkt.from,
            statePkt.avatar || AVATAR_PRESETS[0],
            false,
            false,
            labelsHost
          );
          applyAvatarToRig(rig, statePkt.avatar || AVATAR_PRESETS[0], statePkt.acc);
          scene.add(rig.root);
          rp = {
            name: statePkt.from,
            rig,
            targetPos: new THREE.Vector3(statePkt.pos.x, statePkt.pos.y, statePkt.pos.z),
            targetYaw: statePkt.yaw,
            speed: 0,
            vy: 0,
            onGround: true,
            isClimbing: false,
            isSeated: false,
            emote: null,
            micOn: false,
            micSpeaking: false,
            lastSeen: Date.now(),
          };
          map.set(statePkt.from, rp);
          syncPlayerListState();
          appendChat('النظام', `انضم ${statePkt.from} إلى السيرفر`, '#00e699');
        }
        rp.targetPos.set(statePkt.pos.x, statePkt.pos.y, statePkt.pos.z);
        rp.targetYaw = statePkt.yaw;
        rp.speed = statePkt.speed || 0;
        rp.vy = statePkt.vy || 0;
        rp.onGround = statePkt.onGround;
        rp.isClimbing = statePkt.isClimbing;
        rp.isSeated = statePkt.isSeated;
        rp.emote = statePkt.emote;
        rp.micOn = statePkt.micOn;
        rp.micSpeaking = statePkt.micSpeaking;
        rp.lastSeen = Date.now();
        if (rp.rig.micBadge) {
          rp.rig.micBadge.style.display = rp.micOn ? 'flex' : 'none';
          rp.rig.micBadge.style.backgroundColor = rp.micSpeaking ? '#00b06f' : 'rgba(18,20,26,0.85)';
        }
      } else if (pkt.type === 'chat') {
        if (pkt.roomId !== roomId) return;
        const isFr = friendsSet.has(pkt.from.toLowerCase());
        appendChat(pkt.from, pkt.text, isFr ? '#00e699' : '#ffd147');
        const rp = sceneRefs.current.remotePlayers.get(pkt.from);
        if (rp) showBubbleOnRig(rp.rig, pkt.text);
      } else {
        prevOnPacket(pkt);
      }
    };

    // Pre-allocated scratch math objects (zero GC in loop)
    const _camTarget = new THREE.Vector3();
    const _projVec = new THREE.Vector3();
    let frameId = 0;
    let alive = true;
    let lastTime = performance.now();
    let lastBroadcast = 0;
    let lastSpeakingUI = false;

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    // Canvas camera orbit input
    const canvas = renderer.domElement;
    const onMouseDown = (e: MouseEvent) => {
      camStateRef.current.dragging = true;
      camStateRef.current.lastX = e.clientX;
      camStateRef.current.lastY = e.clientY;
      chatInputRef.current?.blur();
    };
    const onMouseUp = () => {
      camStateRef.current.dragging = false;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!camStateRef.current.dragging) return;
      const s = 0.002 + (settingsRef.current.sensitivity / 10) * 0.0065;
      camStateRef.current.yaw -= (e.clientX - camStateRef.current.lastX) * s;
      camStateRef.current.pitch = THREE.MathUtils.clamp(
        camStateRef.current.pitch + (e.clientY - camStateRef.current.lastY) * s,
        -0.32,
        1.32
      );
      camStateRef.current.lastX = e.clientX;
      camStateRef.current.lastY = e.clientY;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camStateRef.current.dist = THREE.MathUtils.clamp(camStateRef.current.dist + e.deltaY * 0.015, 0.8, 36);
    };

    let camTouchId: number | null = null;
    const onTouchStart = (e: TouchEvent) => {
      chatInputRef.current?.blur();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (camTouchId === null) {
          camTouchId = t.identifier;
          camStateRef.current.lastX = t.clientX;
          camStateRef.current.lastY = t.clientY;
        }
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      const s = 0.0025 + (settingsRef.current.sensitivity / 10) * 0.007;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === camTouchId) {
          camStateRef.current.yaw -= (t.clientX - camStateRef.current.lastX) * s;
          camStateRef.current.pitch = THREE.MathUtils.clamp(
            camStateRef.current.pitch + (t.clientY - camStateRef.current.lastY) * s,
            -0.3,
            1.3
          );
          camStateRef.current.lastX = t.clientX;
          camStateRef.current.lastY = t.clientY;
        }
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === camTouchId) camTouchId = null;
      }
    };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd);

    const onBlurClear = () => {
      keysRef.current = {};
      camStateRef.current.dragging = false;
    };
    window.addEventListener('blur', onBlurClear);
    const onVisChange = () => {
      if (document.hidden) keysRef.current = {};
    };
    document.addEventListener('visibilitychange', onVisChange);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!alive) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const timeSec = now / 1000;

      // Mic level polling
      let speaking = false;
      if (settingsRef.current.micEnabled) {
        if (!micRefs.current.simFallback && micRefs.current.analyser && micRefs.current.data) {
          micRefs.current.analyser.getByteFrequencyData(micRefs.current.data);
          let sum = 0;
          for (let i = 0; i < micRefs.current.data.length; i++) sum += micRefs.current.data[i];
          speaking = sum / micRefs.current.data.length > 12;
        } else if (micRefs.current.simFallback) {
          speaking = Math.sin(timeSec * 6) > 0.35;
        }
      }
      if (speaking !== lastSpeakingUI) {
        lastSpeakingUI = speaking;
        setMicSpeaking(speaking);
        if (localRig.micBadge) {
          localRig.micBadge.style.backgroundColor = speaking ? '#00b06f' : 'rgba(18,20,26,0.85)';
        }
      }

      // Physics step
      const P = physicsRef.current;
      if (!settingsRef.current.escOpen) {
        const k = keysRef.current;
        let fwd = 0;
        let strafe = 0;
        if (k['KeyW'] || k['ArrowUp']) fwd -= 1;
        if (k['KeyS'] || k['ArrowDown']) fwd += 1;
        if (k['KeyA'] || k['ArrowLeft']) strafe -= 1;
        if (k['KeyD'] || k['ArrowRight']) strafe += 1;
        if (Math.abs(joyInputRef.current.x) > 0.1 || Math.abs(joyInputRef.current.y) > 0.1) {
          strafe += joyInputRef.current.x;
          fwd += joyInputRef.current.y;
        }

        const stepRes = stepPlayerPhysics(
          P,
          {
            forward: fwd,
            strafe,
            jumpPressed: !!k['Space'],
            jumpJustPressed: jumpJustPressedRef.current,
            camYaw: camStateRef.current.yaw,
            shiftLock: false,
          },
          boxes,
          trusses,
          dt
        );
        jumpJustPressedRef.current = false;

        if (stepRes.jumped) playJumpSound(settingsRef.current.volume);
        if (stepRes.bouncedOnPad) playBouncePadSound(settingsRef.current.volume);
        if (stepRes.landed) playLandingSound(settingsRef.current.volume);
      }

      // Local R6 Pose & Root update
      localRig.root.position.set(P.x, P.y, P.z);
      localRig.root.rotation.y = P.yaw;
      const horizSpeed = Math.hypot(P.vx, P.vz);
      const targetPose = computeTargetR6Pose({
        speed: horizSpeed,
        verticalVel: P.vy,
        onGround: P.onGround,
        isClimbing: P.isClimbing,
        isSeated: P.isSeated,
        emote: P.emote,
        walkPhase: P.walkPhase,
        climbPhase: P.climbPhase,
        timeSec,
        landImpactTimer: P.landImpactTimer,
        jumpTakeoffTimer: P.jumpTakeoffTimer,
      });
      applyR6PoseToRig(localRig, targetPose, dt);
      localRig.root.visible = camStateRef.current.dist >= 1.8;

      // Sky & Directional shadow anchor
      skyDome.position.set(P.x, P.y, P.z);
      dirLight.position.set(P.x + 55, 90, P.z + 55);
      dirLight.target.position.set(P.x, P.y, P.z);

      // Camera Follow
      _camTarget.set(P.x, P.y + 3.7, P.z);
      const cs = camStateRef.current;
      camera.position.set(
        _camTarget.x + cs.dist * Math.cos(cs.pitch) * Math.sin(cs.yaw),
        Math.max(0.65, _camTarget.y + cs.dist * Math.sin(cs.pitch)),
        _camTarget.z + cs.dist * Math.cos(cs.pitch) * Math.cos(cs.yaw)
      );
      camera.lookAt(_camTarget);

      // Remote Network Players
      const nowMs = Date.now();
      let listDirty = false;
      for (const [uname, rp] of sceneRefs.current.remotePlayers.entries()) {
        if (nowMs - rp.lastSeen > 12000) {
          scene.remove(rp.rig.root);
          rp.rig.labelEl?.remove();
          sceneRefs.current.remotePlayers.delete(uname);
          listDirty = true;
          continue;
        }
        rp.rig.root.position.lerp(rp.targetPos, 1 - Math.exp(-15 * dt));
        rp.rig.root.rotation.y = rp.targetYaw;
        if (rp.onGround && rp.speed > 0.45) rp.rig.walkPhase += rp.speed * dt * 0.68;
        const rpPose = computeTargetR6Pose({
          speed: rp.speed,
          verticalVel: rp.vy,
          onGround: rp.onGround,
          isClimbing: rp.isClimbing,
          isSeated: rp.isSeated,
          emote: rp.emote,
          walkPhase: rp.rig.walkPhase,
          climbPhase: timeSec * 8,
          timeSec,
          landImpactTimer: 0,
          jumpTakeoffTimer: 0,
        });
        applyR6PoseToRig(rp.rig, rpPose, dt);
      }
      if (listDirty) syncPlayerListState();

      // Network broadcast (~20Hz)
      if (now - lastBroadcast > 50) {
        lastBroadcast = now;
        network.broadcastRoomPacket({
          type: 'state',
          pos: { x: P.x, y: P.y, z: P.z },
          yaw: P.yaw,
          speed: horizSpeed,
          vy: P.vy,
          onGround: P.onGround,
          isClimbing: P.isClimbing,
          isSeated: P.isSeated,
          emote: P.emote,
          avatar: avatarRef.current.avatar,
          acc: avatarRef.current.equippedAcc,
          micOn: settingsRef.current.micEnabled,
          micSpeaking: speaking,
        });
      }

      renderer.render(scene, camera);

      // World-to-screen Nameplates & Bubble Chat Projection
      camera.updateMatrixWorld();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const allRigs: R6CharacterRig[] = [
        localRig,
        ...Array.from(sceneRefs.current.remotePlayers.values()).map((r) => r.rig),
      ];
      for (const rig of allRigs) {
        if (!rig.labelEl) continue;
        if (rig.isLocal && cs.dist < 1.8) {
          rig.labelEl.style.display = 'none';
          continue;
        }
        _projVec.set(rig.root.position.x, rig.root.position.y + 5.75, rig.root.position.z);
        _projVec.project(camera);
        if (_projVec.z > 1 || _projVec.z < -1) {
          rig.labelEl.style.display = 'none';
        } else {
          const sx = (_projVec.x * 0.5 + 0.5) * vw;
          const sy = (-_projVec.y * 0.5 + 0.5) * vh;
          rig.labelEl.style.display = 'flex';
          rig.labelEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }

      if (isSwGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('blur', onBlurClear);
      document.removeEventListener('visibilitychange', onVisChange);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      network.setInGame(false, roomId);
      network.leaveRoom();
      if (micRefs.current.stream) {
        micRefs.current.stream.getTracks().forEach((t) => t.stop());
      }
      labelsHost.innerHTML = '';
      renderer.dispose();
    };
  }, [username, roomId, network, friendsSet, appendChat, showBubbleOnRig, syncPlayerListState, applySkyToScene]);

  // Global keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement === chatInputRef.current) return;
      if (e.key === 'Escape' || e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setEscOpen((v) => !v);
        return;
      }
      if (e.key === '/' || e.key === 'ظ') {
        e.preventDefault();
        setChatVisible(true);
        window.setTimeout(() => chatInputRef.current?.focus(), 20);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setLeaderboardVisible((v) => !v);
        return;
      }
      if (e.key.toLowerCase() === 'r' && settingsRef.current.escOpen) {
        resetCharacter();
        setEscOpen(false);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!keysRef.current['Space']) jumpJustPressedRef.current = true;
      }
      keysRef.current[e.code] = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [resetCharacter]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const val = chatInput.trim();
    setChatInput('');
    if (!val) return;

    if (val === '/clear') {
      setChatLines([]);
      return;
    }

    appendChat(username, val, '#66d9ff');
    showBubbleOnRig(sceneRefs.current.localRig, val);
    network.broadcastRoomPacket({ type: 'chat', text: val });
  };

  // Virtual Joystick handlers
  const joyTouchIdRef = useRef<number | null>(null);
  const updateJoystick = (clientX: number, clientY: number, el: HTMLDivElement) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const maxR = 38;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
    }
    joyInputRef.current = { x: dx / maxR, y: dy / maxR };
  };

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#6eb5f7]">
      {/* ISOLATED 3D WEBGL MOUNT */}
      <div ref={canvasMountRef} data-testid="game-webgl-mount" className="absolute inset-0 w-full h-full" />

      {/* 3D WORLD NAMEPLATES & STACKED BUBBLE CHAT */}
      <div ref={labelsHostRef} className="fixed inset-0 pointer-events-none overflow-hidden z-10" />

      {/* ROBLOX COREGUI OVERLAY (ZERO BACKDROP-BLUR OVER WEBGL!) */}
      <div className="fixed inset-0 pointer-events-none z-20" dir="rtl">
        {/* TOP-LEFT ROBLOX CHROME UNIBAR */}
        <div
          className="absolute top-3 left-3 flex items-center gap-2 pointer-events-auto"
          style={{ direction: 'ltr' }}
        >
          <button
            type="button"
            aria-label="قائمة روبلوكس والإعدادات"
            onClick={() => {
              playUiClickSound(volume);
              setEscOpen((v) => !v);
            }}
            className="w-10 h-10 rounded-full bg-[#12141a]/88 hover:bg-[#1e222b] border border-white/15 flex items-center justify-center shadow-lg transition-transform active:scale-95"
          >
            <span className="rbx-tilt-logo w-[18px] h-[18px] border-[4px] border-white" />
          </button>

          <div className="h-10 px-1.5 rounded-full bg-[#12141a]/88 border border-white/15 flex items-center gap-1 shadow-lg">
            <button
              type="button"
              aria-label="قائمة اللاعبين"
              onClick={() => {
                playUiClickSound(volume);
                setLeaderboardVisible((v) => !v);
              }}
              className={`w-8 h-8 rounded-full flex items-center justify-center text-white transition-colors ${
                leaderboardVisible ? 'bg-white/25' : 'hover:bg-white/15'
              }`}
            >
              <Users className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label="إظهار أو إخفاء الشات"
              onClick={() => {
                playUiClickSound(volume);
                setChatVisible((v) => !v);
              }}
              className={`w-8 h-8 rounded-full flex items-center justify-center text-white transition-colors ${
                chatVisible ? 'bg-white/25' : 'hover:bg-white/15'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label={micEnabled ? 'إيقاف الميكروفون' : 'تشغيل الميكروفون'}
              onClick={toggleMicrophone}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                micEnabled
                  ? micSpeaking
                    ? 'bg-[#00b06f]/35 text-[#00ff9d] ring-2 ring-[#00ff9d]'
                    : 'bg-[#00b06f]/25 text-[#00e699]'
                  : 'text-white hover:bg-white/15'
              }`}
            >
              {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <button
              type="button"
              aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
              onClick={onToggleFullscreen}
              className={`w-8 h-8 rounded-full flex items-center justify-center text-white transition-colors ${
                isFullscreen ? 'bg-white/25' : 'hover:bg-white/15'
              }`}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* COMPACT ROBLOX CHAT WINDOW */}
        {chatVisible && (
          <div
            className="absolute top-15 left-3 w-60 sm:w-[252px] max-w-[calc(100vw-24px)] bg-[#12141a]/78 border border-white/15 rounded-xl overflow-hidden pointer-events-auto flex flex-col shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <div className="h-24 overflow-y-auto px-2.5 py-1.5 flex flex-col gap-0.5 text-[11.5px] leading-snug text-right">
              {chatLines.map((line) => (
                <div key={line.id} className="break-words drop-shadow">
                  <span className="font-extrabold ml-1" style={{ color: line.color }}>
                    [{line.author}]:
                  </span>
                  <span className="text-white font-medium">{line.text}</span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form
              onSubmit={handleSendChat}
              className="flex items-center gap-1 bg-[#0c0e12]/88 border-t border-white/10 px-2 py-1"
            >
              <input
                ref={chatInputRef}
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="اضغط / أو اكتب..."
                maxLength={120}
                className="flex-1 bg-transparent border-none outline-none text-white text-[12px] placeholder:text-white/45"
              />
              <button
                type="submit"
                aria-label="إرسال رسالة"
                className="w-7 h-6 rounded-md bg-[#335fff] hover:bg-[#466eff] text-white flex items-center justify-center transition-colors"
              >
                <Send className="w-3 h-3" />
              </button>
            </form>
          </div>
        )}

        {/* ROBLOX PLAYER LIST (LEADERBOARD) */}
        {leaderboardVisible && (
          <div className="absolute top-3 right-3 w-48 bg-[#12141a]/82 border border-white/15 rounded-xl overflow-hidden pointer-events-auto shadow-lg">
            <div className="px-3 py-2 bg-black/35 text-[11px] font-extrabold text-[#9aa2b2] flex items-center justify-between">
              <span>اللاعبون ({playerList.length})</span>
              <span>المايك</span>
            </div>
            <div className="max-h-44 overflow-y-auto">
              {playerList.map((pl) => (
                <div
                  key={pl.name}
                  className="px-3 py-1.5 text-xs font-bold flex items-center justify-between border-t border-white/5 text-white"
                >
                  <span className="truncate">{pl.name}</span>
                  <span className={pl.micOn ? 'text-[#00e699]' : 'text-[#9aa2b2]'}>
                    {pl.micOn ? 'شغال' : 'مقفل'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MOBILE / TOUCH CONTROLS */}
        {touchMode && (
          <>
            <div
              className="fixed bottom-5 left-5 w-28 h-28 rounded-full bg-white/15 border-2 border-white/30 pointer-events-auto touch-none"
              onTouchStart={(e) => {
                e.preventDefault();
                joyTouchIdRef.current = e.changedTouches[0].identifier;
                updateJoystick(e.changedTouches[0].clientX, e.changedTouches[0].clientY, e.currentTarget);
              }}
              onTouchMove={(e) => {
                e.preventDefault();
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    updateJoystick(e.changedTouches[i].clientX, e.changedTouches[i].clientY, e.currentTarget);
                  }
                }
              }}
              onTouchEnd={(e) => {
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    joyTouchIdRef.current = null;
                    if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate(0px, 0px)';
                    joyInputRef.current = { x: 0, y: 0 };
                  }
                }
              }}
            >
              <div
                ref={joyKnobRef}
                className="absolute top-1/2 left-1/2 w-11 h-11 -mt-[22px] -ml-[22px] rounded-full bg-white/85 shadow"
              />
            </div>

            <button
              type="button"
              aria-label="قفز"
              onTouchStart={(e) => {
                e.preventDefault();
                if (!keysRef.current['Space']) jumpJustPressedRef.current = true;
                keysRef.current['Space'] = true;
              }}
              onTouchEnd={() => {
                keysRef.current['Space'] = false;
              }}
              className="fixed bottom-6 right-5 w-18 h-18 rounded-full bg-[#12141a]/65 border-2 border-white/75 text-white flex items-center justify-center pointer-events-auto touch-none active:scale-95"
            >
              <ArrowUp className="w-7 h-7" />
            </button>
          </>
        )}
      </div>

      {/* ROBLOX ESCAPE PAUSE & SETTINGS MENU */}
      {escOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0c0e14]/72 flex items-center justify-center p-4 pt-14"
          dir="rtl"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEscOpen(false);
          }}
        >
          <div className="w-full max-w-[760px] max-h-[85vh] bg-[#191b20] border border-white/15 rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            <div className="flex border-b border-white/10">
              <button
                type="button"
                onClick={() => setEscTab('people')}
                className={`flex-1 py-3.5 text-sm font-extrabold flex items-center justify-center gap-2 border-b-2 transition-colors ${
                  escTab === 'people' ? 'text-white border-white' : 'text-[#9aa2b2] border-transparent hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>الأشخاص</span>
              </button>
              <button
                type="button"
                onClick={() => setEscTab('settings')}
                className={`flex-1 py-3.5 text-sm font-extrabold flex items-center justify-center gap-2 border-b-2 transition-colors ${
                  escTab === 'settings' ? 'text-white border-white' : 'text-[#9aa2b2] border-transparent hover:text-white'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>الإعدادات</span>
              </button>
              <button
                type="button"
                onClick={() => setEscTab('help')}
                className={`flex-1 py-3.5 text-sm font-extrabold flex items-center justify-center gap-2 border-b-2 transition-colors ${
                  escTab === 'help' ? 'text-white border-white' : 'text-[#9aa2b2] border-transparent hover:text-white'
                }`}
              >
                <HelpCircle className="w-4 h-4" />
                <span>المساعدة</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              {escTab === 'people' && (
                <div>
                  <div className="grid grid-cols-3 gap-2.5 mb-5">
                    <button
                      type="button"
                      onClick={() => setEscOpen(false)}
                      className="h-11 rounded-xl bg-[#335fff] hover:bg-[#466eff] text-white text-sm font-black transition-colors"
                    >
                      إستئناف
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetCharacter();
                        setEscOpen(false);
                      }}
                      className="h-11 rounded-xl bg-[#2c2f37] hover:bg-[#373b46] text-white text-sm font-extrabold transition-colors"
                    >
                      إعادة التوليد (R)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEscOpen(false);
                        onLeaveGame();
                      }}
                      className="h-11 rounded-xl bg-[#2c2f37] hover:bg-red-600/80 text-white text-sm font-extrabold transition-colors"
                    >
                      مغادرة
                    </button>
                  </div>

                  <h3 className="text-sm font-extrabold text-white mb-2.5">اللاعبون في السيرفر</h3>
                  <div className="flex flex-wrap gap-2">
                    {playerList.map((pl) => (
                      <div
                        key={pl.name}
                        className="px-3.5 py-2 rounded-xl bg-[#23252b] border border-white/10 text-xs font-bold text-white"
                      >
                        {pl.name} {pl.name === username ? '(أنت)' : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {escTab === 'settings' && (
                <div className="flex flex-col gap-1">
                  <div className="text-sm font-black text-white mt-1 mb-1">الصوت</div>
                  <div className="flex items-center justify-between py-2.5 border-b border-white/10 text-sm">
                    <span className="text-[#d3d8e2] font-bold">مستوى الصوت</span>
                    <div className="flex gap-1" dir="ltr">
                      {Array.from({ length: 10 }, (_, idx) => idx + 1).map((i) => (
                        <button
                          key={i}
                          type="button"
                          aria-label={`مستوى الصوت ${i}`}
                          onClick={() => setVolume(volume === i && i === 1 ? 0 : i)}
                          className={`w-5 h-5 rounded transition-colors ${
                            i <= volume ? 'bg-[#e8eaed]' : 'bg-white/15 hover:bg-white/25'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-2.5 border-b border-white/10 text-sm">
                    <span className="text-[#d3d8e2] font-bold">الميكروفون</span>
                    <button
                      type="button"
                      onClick={toggleMicrophone}
                      className="px-4 py-1.5 rounded-lg bg-[#2c2f37] text-white text-xs font-extrabold"
                    >
                      {micEnabled ? 'مشغّل' : 'مُغلق'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-2.5 border-b border-white/10 text-sm">
                    <span className="text-[#d3d8e2] font-bold">اختبار سماع صوتك</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !micLoopback;
                        setMicLoopback(next);
                        if (micRefs.current.gain) micRefs.current.gain.gain.value = next ? 0.8 : 0;
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[#2c2f37] text-white text-xs font-extrabold"
                    >
                      {micLoopback ? 'تشغيل' : 'إيقاف'}
                    </button>
                  </div>

                  <div className="text-sm font-black text-white mt-3 mb-1">الكاميرا والتحكم</div>
                  <div className="flex items-center justify-between py-2.5 border-b border-white/10 text-sm">
                    <span className="text-[#d3d8e2] font-bold">حساسية الكاميرا</span>
                    <div className="flex gap-1" dir="ltr">
                      {Array.from({ length: 10 }, (_, idx) => idx + 1).map((i) => (
                        <button
                          key={i}
                          type="button"
                          aria-label={`حساسية الكاميرا ${i}`}
                          onClick={() => setSensitivity(i)}
                          className={`w-5 h-5 rounded transition-colors ${
                            i <= sensitivity ? 'bg-[#e8eaed]' : 'bg-white/15 hover:bg-white/25'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-2.5 border-b border-white/10 text-sm">
                    <span className="text-[#d3d8e2] font-bold">أزرار اللمس على الشاشة</span>
                    <button
                      type="button"
                      onClick={() => setTouchMode((v) => !v)}
                      className="px-4 py-1.5 rounded-lg bg-[#2c2f37] text-white text-xs font-extrabold"
                    >
                      {touchMode ? 'إظهار' : 'إخفاء'}
                    </button>
                  </div>

                  <div className="text-sm font-black text-white mt-3 mb-1">الرسوميات والبيئة</div>
                  <div className="flex items-center justify-between py-2.5 border-b border-white/10 text-sm">
                    <span className="text-[#d3d8e2] font-bold">جودة الظلال</span>
                    <button
                      type="button"
                      onClick={() => setGraphicsQuality((q) => (q === 'high' ? 'low' : 'high'))}
                      className="px-4 py-1.5 rounded-lg bg-[#2c2f37] text-white text-xs font-extrabold"
                    >
                      {graphicsQuality === 'high' ? 'عالية' : 'سريعة بدون ظلال'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-2.5 text-sm">
                    <span className="text-[#d3d8e2] font-bold">وقت السماء</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSkyTime((s) => (s === 'day' ? 'sunset' : s === 'sunset' ? 'night' : 'day'))
                      }
                      className="px-4 py-1.5 rounded-lg bg-[#2c2f37] text-white text-xs font-extrabold"
                    >
                      {skyTime === 'day' ? 'نهار' : skyTime === 'sunset' ? 'غروب' : 'ليل'}
                    </button>
                  </div>
                </div>
              )}

              {escTab === 'help' && (
                <ul className="space-y-2.5 text-sm text-[#c4cad6] pr-4 list-disc">
                  <li>
                    <strong className="text-white">الحركة والقفز:</strong> مفاتيح WASD أو الأسهم + Space للقفز بحركة R6 الأصلية.
                  </li>
                  <li>
                    <strong className="text-white">الكاميرا:</strong> اسحب بالماوس أو اللمس للدوران، وعجلة الماوس للتقريب.
                  </li>
                  <li>
                    <strong className="text-white">الشات:</strong> اضغط <code>/</code> للكتابة السريعة أو <code>/clear</code> لمسح المحادثة.
                  </li>
                  <li>
                    <strong className="text-white">اختصارات سريعة:</strong> <code>Tab</code> لقائمة اللاعبين · <code>Esc</code> للإعدادات.
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
