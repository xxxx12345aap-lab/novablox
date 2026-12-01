import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Bell,
  Copy,
  Home,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Play,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AVATAR_PRESETS,
  FACE_OPTIONS,
  SHOP_CATALOG,
  SKIN_COLORS,
  TORSO_COLORS,
  type AvatarConfig,
  type FriendRecord,
} from '../game/catalog';
import { computeTargetR6Pose } from '../game/r6Animation';
import {
  applyAvatarToRig,
  applyR6PoseToRig,
  buildAccessoryMesh3D,
  buildR6Character,
  detectSoftwareWebGL,
  generateAvatarPortrait,
  get3DItemThumb,
  type R6CharacterRig,
} from '../game/threeWorld';

interface HubScreenProps {
  username: string;
  novix: number;
  avatar: AvatarConfig;
  ownedItems: Set<string>;
  equippedAcc: string | null;
  friends: FriendRecord[];
  pendingRequests: { name: string; avatar: AvatarConfig; acc: string | null }[];
  netOnline: boolean;
  netLabel: string;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onPlayNow: (roomId?: string) => void;
  onSelectPreset: (preset: AvatarConfig) => void;
  onUpdateAvatarColors: (partial: Partial<AvatarConfig>) => void;
  onBuyOrEquipAcc: (itemId: string) => void;
  onSendFriendRequest: (targetName: string) => void;
  onAcceptFriendRequest: (name: string) => void;
  onDeclineFriendRequest: (name: string) => void;
  onInviteFriend: (friendName: string) => void;
  onLogout: () => void;
  onToast: (msg: string) => void;
}

type PreviewMotion = 'idle' | 'walk' | 'jump';

export const HubScreen: React.FC<HubScreenProps> = ({
  username,
  novix,
  avatar,
  ownedItems,
  equippedAcc,
  friends,
  pendingRequests,
  netOnline,
  netLabel,
  isFullscreen,
  onToggleFullscreen,
  onPlayNow,
  onSelectPreset,
  onUpdateAvatarColors,
  onBuyOrEquipAcc,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onInviteFriend,
  onLogout,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'home' | 'avatar'>('home');
  const [avatarSubtab, setAvatarSubtab] = useState<'presets' | 'accs' | 'colors' | 'faces'>('presets');
  const [previewMotion, setPreviewMotion] = useState<PreviewMotion>('idle');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [friendInput, setFriendInput] = useState('');

  // Live 3D Avatar Preview Stage Refs
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewRigRef = useRef<R6CharacterRig | null>(null);
  const previewYawRef = useRef(0.35);
  const previewMotionRef = useRef<PreviewMotion>('idle');
  previewMotionRef.current = previewMotion;

  const myPortraitUrl = useMemo(
    () => generateAvatarPortrait(avatar, equippedAcc),
    [avatar, equippedAcc]
  );

  // Build thumbnails once per state change
  const presetThumbs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of AVATAR_PRESETS) {
      map[p.id] = get3DItemThumb(`preset_${p.id}`, (sc, cam) => {
        const rig = buildR6Character('', p, false, true);
        rig.root.rotation.y = 0.42;
        sc.add(rig.root);
        cam.position.set(0, 2.9, 7.6);
        cam.lookAt(0, 2.6, 0);
      });
    }
    return map;
  }, []);

  const accThumbs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of SHOP_CATALOG) {
      map[item.id] = get3DItemThumb(`acc_${item.id}`, (sc, cam) => {
        const m = buildAccessoryMesh3D(item.shape, item.color);
        m.rotation.set(0.25, 0.55, 0);
        sc.add(m);
        cam.position.set(0, 0.45, 2.8);
        cam.lookAt(0, 0, 0);
      });
    }
    return map;
  }, []);

  // Mount & Animate Live 3D Avatar Preview in Avatar Tab
  useEffect(() => {
    if (activeTab !== 'avatar') return;
    const container = previewContainerRef.current;
    if (!container) return;

    const isSwGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !isSwGl });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(isSwGl ? 1 : Math.min(window.devicePixelRatio, 2));
    const rect = container.getBoundingClientRect();
    renderer.setSize(Math.max(200, rect.width), Math.max(180, rect.height));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(42, Math.max(200, rect.width) / Math.max(180, rect.height), 0.1, 50);
    cam.position.set(0, 3.15, 10.2);
    cam.lookAt(0, 2.75, 0);

    scene.add(new THREE.HemisphereLight(0xf2f7ff, 0x2a303d, 1.3));
    const dl = new THREE.DirectionalLight(0xffffff, 2.05);
    dl.position.set(4, 7, 5);
    scene.add(dl);
    const rim = new THREE.DirectionalLight(0xdcebff, 0.75);
    rim.position.set(-4, 5, -5);
    scene.add(rim);

    // Subtle Roblox Turntable Pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.35, 0.28, 32),
      new THREE.MeshStandardMaterial({ color: '#262b36', roughness: 0.45, metalness: 0.2 })
    );
    pedestal.position.y = -0.14;
    scene.add(pedestal);

    const rig = buildR6Character('', avatar, false, true);
    applyAvatarToRig(rig, avatar, equippedAcc);
    scene.add(rig.root);
    previewRigRef.current = rig;

    let dragging = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      previewYawRef.current += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const handleResize = () => {
      const r = container.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      cam.aspect = r.width / r.height;
      cam.updateProjectionMatrix();
      renderer.setSize(r.width, r.height);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    let alive = true;
    let walkPhase = 0;
    let lastTime = performance.now();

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
      const mode = previewMotionRef.current;

      if (!dragging) {
        previewYawRef.current += dt * 0.28;
      }
      rig.root.rotation.y = previewYawRef.current;

      if (mode === 'walk') walkPhase += 14 * dt * 0.68;
      const jumpLoop = mode === 'jump' ? Math.sin(timeSec * 4.5) > -0.2 : true;

      const targetPose = computeTargetR6Pose({
        speed: mode === 'walk' ? 14 : 0,
        verticalVel: mode === 'jump' ? Math.cos(timeSec * 4.5) * 16 : 0,
        onGround: mode === 'jump' ? !jumpLoop : true,
        isClimbing: false,
        isSeated: false,
        emote: null,
        walkPhase,
        climbPhase: 0,
        timeSec,
        landImpactTimer: 0,
        jumpTakeoffTimer: 0,
      });
      applyR6PoseToRig(rig, targetPose, dt);

      renderer.render(scene, cam);
      if (isSwGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.remove();
      renderer.dispose();
      previewRigRef.current = null;
    };
  }, [activeTab]);

  // Live-update avatar appearance on preview rig without rebuilding WebGL context
  useEffect(() => {
    if (previewRigRef.current) {
      applyAvatarToRig(previewRigRef.current, avatar, equippedAcc);
    }
  }, [avatar, equippedAcc]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#111216] text-[#f4f6fa]" dir="rtl">
      {/* ROBLOX TOP BAR */}
      <header className="h-14 px-4 bg-[#191b20] border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="فتح القائمة الجانبية"
            onClick={() => setDrawerOpen(true)}
            className="w-9 h-9 rounded-full bg-[#23252b] hover:bg-[#2c2f37] border border-white/10 flex items-center justify-center text-white transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2.5 font-black text-lg tracking-wide text-white whitespace-nowrap">
            <span className="rbx-tilt-logo w-[18px] h-[18px] border-[4px] border-white" />
            <span>NOVABLOX</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#9aa2b2]">
            <span
              className={`w-2 h-2 rounded-full ${netOnline ? 'bg-[#00b06f]' : 'bg-amber-400'}`}
            />
            <span>{netLabel}</span>
          </span>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#23252b] border border-white/10 text-xs font-extrabold text-[#ffd147] tabular-nums">
            <span className="inline-block w-2.5 h-2.5 rotate-45 border-2 border-[#ffd147] rounded-[2px]" />
            <span>{novix}</span>
          </div>

          <button
            type="button"
            aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            onClick={onToggleFullscreen}
            className="w-9 h-9 rounded-full bg-[#23252b] hover:bg-[#2c2f37] border border-white/10 flex items-center justify-center text-white transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            aria-label="الأصدقاء وطلبات الصداقة"
            onClick={() => setFriendsModalOpen(true)}
            className="relative w-9 h-9 rounded-full bg-[#23252b] hover:bg-[#2c2f37] border border-white/10 flex items-center justify-center text-white transition-colors"
          >
            <Bell className="w-4 h-4" />
            {pendingRequests.length > 0 && (
              <span className="absolute -top-1 -left-1 bg-[#335fff] text-white text-[10px] font-extrabold px-1.5 rounded-full border-2 border-[#191b20]">
                {pendingRequests.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* MAIN SCROLLABLE CONTENT */}
      <main className="flex-1 overflow-y-auto px-4 pt-4 pb-20">
        {activeTab === 'home' ? (
          <div key="hub-home-tab" className="max-w-4xl mx-auto flex flex-col gap-5">
            {/* Profile Banner */}
            <div className="bg-[#191b20] border border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <img
                  src={myPortraitUrl}
                  alt={username}
                  className="w-14 h-14 rounded-full bg-[#23252b] border-2 border-white/15 object-cover"
                />
                <div>
                  <h1 className="text-lg font-extrabold text-white leading-tight">{username}</h1>
                  <p className="text-xs font-bold text-[#ffd147] mt-0.5 tabular-nums">
                    {novix} Novix · جاهز للعب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('avatar')}
                className="px-4 py-2 rounded-xl bg-[#2c2f37] hover:bg-[#373b46] border border-white/10 text-xs font-extrabold text-white transition-colors whitespace-nowrap"
              >
                تعديل الشخصية R6
              </button>
            </div>

            {/* Connections / Friends Strip */}
            <section>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-base font-extrabold text-white">
                  الأصدقاء ({friends.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setFriendsModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#335fff] hover:bg-[#466eff] text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>إضافة صديق</span>
                </button>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setFriendsModalOpen(true)}
                  className="w-20 shrink-0 bg-[#191b20] hover:bg-[#23252b] border border-white/10 rounded-2xl p-2.5 flex flex-col items-center gap-1.5 transition-colors"
                >
                  <div className="w-12 h-12 rounded-full bg-[#23252b] border border-white/15 flex items-center justify-center text-xl font-bold text-white">
                    +
                  </div>
                  <span className="text-xs font-bold text-white">إضافة</span>
                </button>

                {friends.map((f) => (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => (f.inGame && f.roomId ? onPlayNow(f.roomId) : setFriendsModalOpen(true))}
                    className="w-20 shrink-0 bg-[#191b20] hover:bg-[#23252b] border border-white/10 rounded-2xl p-2.5 flex flex-col items-center gap-1 transition-colors"
                  >
                    <div className="relative w-12 h-12 rounded-full bg-[#23252b] border-2 border-[#00b06f]">
                      <img
                        src={generateAvatarPortrait(f.avatar || AVATAR_PRESETS[0], f.acc)}
                        alt={f.name}
                        className="w-full h-full rounded-full object-cover"
                      />
                      <span
                        className={`absolute -bottom-0.5 -left-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#191b20] ${
                          f.inGame ? 'bg-[#335fff]' : f.online ? 'bg-[#00b06f]' : 'bg-[#6c7484]'
                        }`}
                      />
                    </div>
                    <span className="text-[11.5px] font-extrabold text-[#5effc2] truncate w-full text-center">
                      {f.name}
                    </span>
                    <span className="text-[10px] text-[#9aa2b2]">
                      {f.inGame ? 'انضم معه' : f.online ? 'متصل' : 'أوفلاين'}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Featured Roblox Experience Card */}
            <section>
              <h2 className="text-base font-extrabold text-white mb-2.5">التجارب الموصى بها</h2>
              <div
                onClick={() => onPlayNow()}
                className="bg-[#191b20] border border-white/10 rounded-2xl overflow-hidden shadow-xl cursor-pointer group"
              >
                <div className="relative w-full aspect-[16/7.2] bg-gradient-to-b from-[#3b84db] via-[#8cc7ff] to-[#464b55] overflow-hidden flex items-center justify-center">
                  {/* Stylized Crossroads Plaza Preview */}
                  <div
                    className="absolute inset-x-0 bottom-0 h-[48%]"
                    style={{
                      backgroundImage: 'radial-gradient(rgba(255,255,255,0.22) 1.5px, transparent 1.5px)',
                      backgroundSize: '14px 14px',
                      backgroundColor: '#505560',
                    }}
                  />
                  {/* Clean Baseplate + Spawn Preview */}
                  <div className="relative z-10 flex items-end justify-center translate-y-4">
                    <div className="w-32 h-8 bg-[#6c727c] border-2 border-[#a5acb8] rounded flex items-center justify-center text-white text-xs font-black shadow-lg">
                      SPAWN ★
                    </div>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <h3 className="text-lg font-black text-white">الأرضية الكلاسيكية (Classic Baseplate)</h3>
                    <p className="text-xs text-[#9aa2b2] mt-0.5">
                      أنيميشن R6 أصلي · أرضية صافية · شات ومايك جماعي
                    </p>
                  </div>
                  <button
                    type="button"
                    data-start="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayNow();
                    }}
                    className="px-7 py-3 rounded-xl bg-[#00b06f] hover:bg-[#00c87e] active:scale-[0.97] text-white font-black text-sm flex items-center gap-2 shadow-lg shadow-[#00b06f]/30 transition-all"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>العب الآن</span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* AVATAR & 3D SHOP TAB */
          <div key="hub-avatar-tab" className="max-w-4xl mx-auto flex flex-col gap-3">
            {/* Live 3D R6 Turntable Stage */}
            <div className="relative h-72 sm:h-80 rounded-2xl border border-white/10 overflow-hidden bg-gradient-to-b from-[#293142] via-[#1b202b] to-[#13161e]">
              <div ref={previewContainerRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />

              <div className="relative z-10 p-3 flex items-center justify-between pointer-events-none">
                <button
                  type="button"
                  onClick={() => setActiveTab('home')}
                  className="pointer-events-auto px-3.5 py-1.5 rounded-xl bg-[#23252b]/90 hover:bg-[#2c2f37] border border-white/15 text-xs font-extrabold text-white"
                >
                  رجوع للرئيسية
                </button>
                <div className="px-3.5 py-1.5 rounded-full bg-[#111216]/90 border border-white/15 text-xs font-extrabold text-[#ffd147] tabular-nums">
                  {novix} Novix
                </div>
              </div>

              {/* R6 Animation Tester Strip at bottom of stage */}
              <div className="absolute bottom-2.5 inset-x-3 z-10 flex items-center justify-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'idle', label: 'وقوف R6' },
                    { id: 'walk', label: 'مشي R6' },
                    { id: 'jump', label: 'قفز R6' },
                  ] as { id: PreviewMotion; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMotion(m.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border transition-colors ${
                      previewMotion === m.id
                        ? 'bg-[#335fff] border-[#335fff] text-white'
                        : 'bg-[#191b20]/90 border-white/15 text-[#c4cad6] hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtabs */}
            <div className="flex gap-5 border-b border-white/10 px-1 overflow-x-auto">
              {(
                [
                  { id: 'presets', label: 'الشخصيات الجاهزة' },
                  { id: 'accs', label: 'القبعات والإكسسوارات 3D' },
                  { id: 'colors', label: 'الألوان' },
                  { id: 'faces', label: 'الوجوه' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAvatarSubtab(tab.id)}
                  className={`pb-2.5 text-sm font-extrabold border-b-2 whitespace-nowrap transition-colors ${
                    avatarSubtab === tab.id
                      ? 'text-white border-white'
                      : 'text-[#9aa2b2] border-transparent hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Subtab Content */}
            {avatarSubtab === 'presets' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {AVATAR_PRESETS.map((p) => {
                  const selected = avatar.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectPreset(p)}
                      className={`p-3 rounded-2xl border-2 flex flex-col items-center gap-2 transition-colors ${
                        selected
                          ? 'bg-[#00b06f]/15 border-[#00b06f]'
                          : 'bg-[#191b20] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <img
                        src={presetThumbs[p.id]}
                        alt={p.name}
                        className="w-20 h-20 rounded-xl bg-[#23252b] object-contain"
                      />
                      <span className="text-xs font-extrabold text-white">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {avatarSubtab === 'accs' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {SHOP_CATALOG.map((item) => {
                  const owned = ownedItems.has(item.id);
                  const equipped = equippedAcc === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onBuyOrEquipAcc(item.id)}
                      className={`p-3 rounded-2xl border-2 flex flex-col items-center gap-1.5 transition-colors ${
                        equipped
                          ? 'bg-[#00b06f]/15 border-[#00b06f]'
                          : 'bg-[#191b20] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <img
                        src={accThumbs[item.id]}
                        alt={item.name}
                        className="w-20 h-20 rounded-xl bg-[#23252b] object-contain"
                      />
                      <span className="text-xs font-extrabold text-white">{item.name}</span>
                      <span
                        className={`text-[11px] font-bold tabular-nums ${
                          equipped ? 'text-[#00e699]' : owned ? 'text-[#9aa2b2]' : 'text-[#ffd147]'
                        }`}
                      >
                        {equipped ? 'مُجهّز' : owned ? 'مملوك (اضغط للبس)' : `${item.price} Novix`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {avatarSubtab === 'colors' && (
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="bg-[#191b20] border border-white/10 rounded-2xl p-4">
                  <h3 className="text-sm font-extrabold text-white mb-3">لون البشرة (الرأس والذراعين)</h3>
                  <div className="flex flex-wrap gap-2.5">
                    {SKIN_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`اختيار لون البشرة ${c}`}
                        onClick={() => onUpdateAvatarColors({ head: c, arms: c })}
                        style={{ backgroundColor: c }}
                        className={`w-10 h-10 rounded-xl border-2 transition-transform ${
                          avatar.head === c ? 'border-white scale-110' : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="bg-[#191b20] border border-white/10 rounded-2xl p-4">
                  <h3 className="text-sm font-extrabold text-white mb-3">لون القميص (الجذع)</h3>
                  <div className="flex flex-wrap gap-2.5">
                    {TORSO_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`اختيار لون القميص ${c}`}
                        onClick={() => onUpdateAvatarColors({ torso: c })}
                        style={{ backgroundColor: c }}
                        className={`w-10 h-10 rounded-xl border-2 transition-transform ${
                          avatar.torso === c ? 'border-white scale-110' : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {avatarSubtab === 'faces' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {FACE_OPTIONS.map((f) => {
                  const active = avatar.face === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onUpdateAvatarColors({ face: f.id })}
                      className={`p-4 rounded-2xl border-2 flex flex-col items-center gap-2 transition-colors ${
                        active
                          ? 'bg-[#00b06f]/15 border-[#00b06f]'
                          : 'bg-[#191b20] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <span className="text-2xl font-black text-white">{f.id}</span>
                      <span className="text-xs font-bold text-[#c4cad6]">{f.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ROBLOX BOTTOM NAVIGATION BAR */}
      <nav className="fixed bottom-0 inset-x-0 h-15 bg-[#191b20] border-t border-white/10 flex items-center justify-around z-40">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={`flex flex-col items-center gap-0.5 px-6 py-1.5 text-xs font-extrabold transition-colors ${
            activeTab === 'home' ? 'text-white' : 'text-[#9aa2b2] hover:text-white'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>الرئيسية</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('avatar')}
          className={`flex flex-col items-center gap-0.5 px-6 py-1.5 text-xs font-extrabold transition-colors ${
            activeTab === 'avatar' ? 'text-white' : 'text-[#9aa2b2] hover:text-white'
          }`}
        >
          <Sparkles className="w-5 h-5" />
          <span>المتجر والأفاتار</span>
        </button>
      </nav>

      {/* SIDE DRAWER */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex justify-start"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-72 max-w-[82vw] h-full bg-[#191b20] border-l border-white/10 p-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-sm text-[#9aa2b2]">القائمة</span>
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 rounded-full bg-[#23252b] text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[#23252b] border border-white/10 mb-3">
              <img src={myPortraitUrl} alt={username} className="w-11 h-11 rounded-full bg-[#111216] object-cover" />
              <div>
                <div className="font-extrabold text-sm text-white">{username}</div>
                <div className="text-xs font-bold text-[#ffd147] tabular-nums">{novix} Novix</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setActiveTab('home');
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#2c2f37] text-sm font-bold text-white text-right"
            >
              <Home className="w-4 h-4 text-[#9aa2b2]" />
              <span>الصفحة الرئيسية</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setFriendsModalOpen(true);
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#2c2f37] text-sm font-bold text-white text-right"
            >
              <Users className="w-4 h-4 text-[#9aa2b2]" />
              <span>الأصدقاء والطلبات</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setActiveTab('avatar');
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#2c2f37] text-sm font-bold text-white text-right"
            >
              <Sparkles className="w-4 h-4 text-[#9aa2b2]" />
              <span>المتجر والأفاتار 3D</span>
            </button>

            <div className="mt-auto border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-red-500/15 text-sm font-bold text-red-400 text-right"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FRIENDS MODAL */}
      {friendsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFriendsModalOpen(false);
          }}
        >
          <div className="w-full max-w-[440px] max-h-[85vh] overflow-y-auto bg-[#191b20] border border-white/15 rounded-2xl p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-extrabold text-white">الأصدقاء وطلبات الصداقة</h3>
              <button
                type="button"
                aria-label="إغلاق نافذة الأصدقاء"
                onClick={() => setFriendsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[#2c2f37] text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#23252b] border border-white/10 text-xs">
              <span>
                اسمك: <strong className="text-white">{username}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(username).then(() => onToast('تم نسخ اسمك'));
                }}
                className="px-2.5 py-1 rounded-lg bg-[#2c2f37] hover:bg-[#383c47] text-white font-bold flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>نسخ</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!friendInput.trim()) return;
                onSendFriendRequest(friendInput.trim());
                setFriendInput('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={friendInput}
                onChange={(e) => setFriendInput(e.target.value)}
                placeholder="اكتب اسم صديقك لإضافته..."
                className="flex-1 bg-[#111216] border border-white/15 rounded-xl px-3 py-2 text-sm text-white outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#335fff] hover:bg-[#466eff] text-white text-xs font-extrabold"
              >
                إرسال
              </button>
            </form>

            {pendingRequests.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-extrabold text-[#9aa2b2]">طلبات واردة</div>
                {pendingRequests.map((r) => (
                  <div
                    key={r.name}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#23252b]"
                  >
                    <strong className="text-sm text-white">{r.name}</strong>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAcceptFriendRequest(r.name)}
                        className="px-3 py-1 rounded-lg bg-[#00b06f] text-white text-xs font-extrabold"
                      >
                        قبول
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineFriendRequest(r.name)}
                        className="px-3 py-1 rounded-lg bg-[#2c2f37] text-white text-xs font-bold"
                      >
                        رفض
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-extrabold text-[#9aa2b2]">أصدقاؤك</div>
              {friends.length === 0 ? (
                <p className="text-xs text-[#9aa2b2]">لا يوجد أصدقاء بعد.</p>
              ) : (
                friends.map((f) => (
                  <div
                    key={f.name}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#23252b]"
                  >
                    <div>
                      <strong className="text-sm text-[#5effc2]">{f.name}</strong>{' '}
                      <span className="text-[11px] text-[#9aa2b2]">
                        ({f.inGame ? 'في الماب' : f.online ? 'متصل' : 'أوفلاين'})
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      {f.inGame && f.roomId && (
                        <button
                          type="button"
                          onClick={() => {
                            setFriendsModalOpen(false);
                            onPlayNow(f.roomId);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#00b06f] text-white text-xs font-bold"
                        >
                          انضمام
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onInviteFriend(f.name)}
                        className="px-2.5 py-1 rounded-lg bg-[#335fff] text-white text-xs font-bold"
                      >
                        دعوة
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
