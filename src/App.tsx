import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { GameViewport } from './components/GameViewport';
import { HubScreen } from './components/HubScreen';
import {
  AVATAR_PRESETS,
  SESSION_KEY,
  SHOP_CATALOG,
  createDefaultAccount,
  getAccountsDB,
  saveAccountsDB,
  type AvatarConfig,
  type FriendRecord,
  type UserAccount,
} from './game/catalog';
import { NovaNetworkManager, type NetworkPacket } from './game/network';

export default function App() {
  const [screen, setScreen] = useState<'auth' | 'hub' | 'game'>('auth');
  const [username, setUsername] = useState('');
  const [novix, setNovix] = useState(900);
  const [avatar, setAvatar] = useState<AvatarConfig>({ ...AVATAR_PRESETS[0] });
  const [ownedItems, setOwnedItems] = useState<Set<string>>(() => new Set());
  const [equippedAcc, setEquippedAcc] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [pendingRequests, setPendingRequests] = useState<
    { name: string; avatar: AvatarConfig; acc: string | null }[]
  >([]);

  const [roomId, setRoomId] = useState('main_s1');
  const [netOnline, setNetOnline] = useState(false);
  const [netLabel, setNetLabel] = useState('جاري الاتصال...');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [invitePrompt, setInvitePrompt] = useState<{ from: string; roomId: string } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const networkRef = useRef<NovaNetworkManager | null>(null);
  if (!networkRef.current) {
    networkRef.current = new NovaNetworkManager();
  }

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2800);
  }, []);

  const persistAccount = useCallback(
    (overrides?: {
      novix?: number;
      avatar?: AvatarConfig;
      ownedItems?: Set<string>;
      equippedAcc?: string | null;
      friends?: FriendRecord[];
    }) => {
      if (!username) return;
      const db = getAccountsDB();
      const key = username.toLowerCase();
      const existing = db[key] || createDefaultAccount(username, '***');
      db[key] = {
        ...existing,
        novix: overrides?.novix ?? novix,
        avatar: overrides?.avatar ?? avatar,
        ownedItems: Array.from(overrides?.ownedItems ?? ownedItems),
        equippedAcc: overrides?.equippedAcc !== undefined ? overrides.equippedAcc : equippedAcc,
        friends: overrides?.friends ?? friends,
      };
      saveAccountsDB(db);
    },
    [username, novix, avatar, ownedItems, equippedAcc, friends]
  );

  const loginWithAccount = useCallback(
    (acc: UserAccount, enterDirect = false) => {
      setUsername(acc.username);
      setNovix(acc.novix ?? 900);
      setAvatar(acc.avatar || { ...AVATAR_PRESETS[0] });
      setOwnedItems(new Set(acc.ownedItems || []));
      setEquippedAcc(acc.equippedAcc || null);
      setFriends(acc.friends || []);
      localStorage.setItem(SESSION_KEY, acc.username);

      const net = networkRef.current!;
      net.onStatusChange = (online, label) => {
        setNetOnline(online);
        setNetLabel(label);
      };
      net.start(acc.username);
      setScreen(enterDirect ? 'game' : 'hub');
    },
    []
  );

  const handleQuickGuest = useCallback(
    (targetRoom?: string, uniquePerSession = false) => {
      let guestName = 'Player1';
      if (uniquePerSession) {
        try {
          const saved = sessionStorage.getItem('novablox_guest_name');
          guestName = saved || `Player_${1000 + Math.floor(Math.random() * 9000)}`;
          sessionStorage.setItem('novablox_guest_name', guestName);
        } catch {
          guestName = `Player_${1000 + Math.floor(Math.random() * 9000)}`;
        }
      }
      if (targetRoom) setRoomId(targetRoom);
      const guestAcc = createDefaultAccount(guestName, 'guest');
      loginWithAccount(guestAcc, true);
    },
    [loginWithAccount]
  );

  // Boot restore or auto-play invite link (?play=1 / ?autostart=1 / ?room=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room') || params.get('join') || '';
    const cleanRoom = rawRoom.replace(/[^a-zA-Z0-9_-]/g, '') || 'main_s1';
    const isAutoPlay =
      params.get('play') === '1' ||
      params.get('autostart') === '1' ||
      params.has('room') ||
      params.has('join');

    let found: UserAccount | undefined;
    try {
      const lastUser = localStorage.getItem(SESSION_KEY);
      const db = getAccountsDB();
      found = lastUser ? db[lastUser.toLowerCase()] : undefined;
    } catch {
      found = undefined;
    }

    if (isAutoPlay) {
      setRoomId(cleanRoom);
      if (found) {
        loginWithAccount(found, true);
      } else {
        handleQuickGuest(cleanRoom, true);
      }
      return;
    }

    if (found) loginWithAccount(found, false);
  }, [handleQuickGuest, loginWithAccount]);

  // Network packet handling for friends & presence
  useEffect(() => {
    const net = networkRef.current;
    if (!net || !username) return;

    net.onPacket = (pkt: NetworkPacket) => {
      if (pkt.type === 'friend_req') {
        setPendingRequests((prev) => {
          if (prev.some((r) => r.name.toLowerCase() === pkt.from.toLowerCase())) return prev;
          showToast(`طلب صداقة جديد من ${pkt.from}`);
          return [...prev, { name: pkt.from, avatar: pkt.avatar, acc: pkt.acc }];
        });
      } else if (pkt.type === 'friend_accept') {
        setFriends((prev) => {
          const exists = prev.find((f) => f.name.toLowerCase() === pkt.from.toLowerCase());
          const updated = exists
            ? prev.map((f) =>
                f.name.toLowerCase() === pkt.from.toLowerCase()
                  ? { ...f, online: true, avatar: pkt.avatar, acc: pkt.acc }
                  : f
              )
            : [...prev, { name: pkt.from, avatar: pkt.avatar, acc: pkt.acc, online: true, inGame: false, lastSeen: Date.now() }];
          persistAccount({ friends: updated });
          return updated;
        });
        showToast(`قبل ${pkt.from} طلب صداقتك`);
      } else if (pkt.type === 'presence') {
        setFriends((prev) =>
          prev.map((f) =>
            f.name.toLowerCase() === pkt.from.toLowerCase()
              ? {
                  ...f,
                  online: true,
                  inGame: pkt.inGame,
                  roomId: pkt.roomId,
                  avatar: pkt.avatar || f.avatar,
                  acc: pkt.acc,
                  lastSeen: Date.now(),
                }
              : f
          )
        );
      } else if (pkt.type === 'game_invite') {
        setInvitePrompt({ from: pkt.from, roomId: pkt.roomId });
      }
    };

    const interval = window.setInterval(() => {
      const now = Date.now();
      friends.forEach((f) => {
        net.sendPacketToUser(f.name, {
          type: 'presence',
          avatar,
          acc: equippedAcc,
          inGame: screen === 'game',
          roomId,
        });
      });
      setFriends((prev) =>
        prev.map((f) => (f.lastSeen && now - f.lastSeen > 15000 ? { ...f, online: false, inGame: false } : f))
      );
    }, 5000);

    return () => window.clearInterval(interval);
  }, [username, friends, avatar, equippedAcc, screen, roomId, persistAccount, showToast]);

  // Fullscreen sync
  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(!!(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen().catch(() => {});
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    } else {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    }
  }, []);

  // Body state attribute for auth/hub
  useEffect(() => {
    if (screen !== 'game') {
      document.body.dataset.state = 'title';
    }
  }, [screen]);

  const friendsSet = useMemo(() => new Set(friends.map((f) => f.name.toLowerCase())), [friends]);

  return (
    <>
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[100] bg-[#14171f]/95 text-white px-5 py-2.5 rounded-full text-xs font-extrabold border border-white/15 shadow-2xl pointer-events-none">
          {toastMsg}
        </div>
      )}

      {screen === 'auth' && (
        <AuthScreen
          onLogin={(acc) => loginWithAccount(acc, false)}
          onQuickGuest={() => handleQuickGuest('main_s1', false)}
          onToast={showToast}
        />
      )}

      {screen === 'hub' && (
        <HubScreen
          username={username}
          novix={novix}
          avatar={avatar}
          ownedItems={ownedItems}
          equippedAcc={equippedAcc}
          friends={friends}
          pendingRequests={pendingRequests}
          netOnline={netOnline}
          netLabel={netLabel}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onPlayNow={(targetRoom) => {
            setRoomId(targetRoom || 'main_s1');
            setScreen('game');
          }}
          onSelectPreset={(preset) => {
            const next = { ...preset };
            setAvatar(next);
            persistAccount({ avatar: next });
          }}
          onUpdateAvatarColors={(partial) => {
            const next = { ...avatar, ...partial };
            setAvatar(next);
            persistAccount({ avatar: next });
          }}
          onBuyOrEquipAcc={(itemId) => {
            const item = SHOP_CATALOG.find((i) => i.id === itemId);
            if (!item) return;
            if (ownedItems.has(itemId)) {
              const nextAcc = equippedAcc === itemId ? null : itemId;
              setEquippedAcc(nextAcc);
              persistAccount({ equippedAcc: nextAcc });
            } else if (novix >= item.price) {
              const nextNovix = novix - item.price;
              const nextOwned = new Set(ownedItems);
              nextOwned.add(itemId);
              setNovix(nextNovix);
              setOwnedItems(nextOwned);
              setEquippedAcc(itemId);
              persistAccount({ novix: nextNovix, ownedItems: nextOwned, equippedAcc: itemId });
              showToast(`تم شراء وتجهيز ${item.name}`);
            } else {
              showToast('رصيد Novix غير كافٍ');
            }
          }}
          onSendFriendRequest={(targetName) => {
            if (targetName.toLowerCase() === username.toLowerCase()) {
              showToast('لا يمكنك إضافة نفسك');
              return;
            }
            networkRef.current?.sendPacketToUser(targetName, {
              type: 'friend_req',
              avatar,
              acc: equippedAcc,
            });
            showToast(`تم إرسال طلب الصداقة إلى ${targetName}`);
          }}
          onAcceptFriendRequest={(name) => {
            const req = pendingRequests.find((r) => r.name === name);
            if (!req) return;
            setPendingRequests((prev) => prev.filter((r) => r.name !== name));
            const nextFriends = [
              ...friends.filter((f) => f.name.toLowerCase() !== name.toLowerCase()),
              { name: req.name, avatar: req.avatar, acc: req.acc, online: true, inGame: false, lastSeen: Date.now() },
            ];
            setFriends(nextFriends);
            persistAccount({ friends: nextFriends });
            networkRef.current?.sendPacketToUser(req.name, {
              type: 'friend_accept',
              avatar,
              acc: equippedAcc,
            });
          }}
          onDeclineFriendRequest={(name) => {
            setPendingRequests((prev) => prev.filter((r) => r.name !== name));
          }}
          onInviteFriend={(friendName) => {
            networkRef.current?.sendPacketToUser(friendName, {
              type: 'game_invite',
              roomId: roomId || 'main_s1',
            });
            showToast(`تمت دعوة ${friendName}`);
          }}
          onLogout={() => {
            localStorage.removeItem(SESSION_KEY);
            setScreen('auth');
          }}
          onToast={showToast}
        />
      )}

      {screen === 'game' && (
        <GameViewport
          username={username || 'Player1'}
          roomId={roomId}
          avatar={avatar}
          equippedAcc={equippedAcc}
          friendsSet={friendsSet}
          network={networkRef.current}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onLeaveGame={() => setScreen('hub')}
          onToast={showToast}
        />
      )}

      {invitePrompt && (
        <div className="fixed inset-0 z-[95] bg-black/70 flex items-center justify-center p-4" dir="rtl">
          <div className="w-full max-w-[360px] bg-[#191b20] border border-white/15 rounded-2xl p-5 text-center flex flex-col gap-3">
            <h3 className="text-base font-extrabold text-white">دعوة للعب معاً</h3>
            <p className="text-xs text-[#9aa2b2]">يدعوك صديقك {invitePrompt.from} للانضمام معه الآن!</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInvitePrompt(null)}
                className="py-2.5 rounded-xl bg-[#2c2f37] text-white text-xs font-bold"
              >
                لاحقاً
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetRoom = invitePrompt.roomId;
                  setInvitePrompt(null);
                  setRoomId(targetRoom);
                  setScreen('game');
                }}
                className="py-2.5 rounded-xl bg-[#00b06f] text-white text-xs font-extrabold"
              >
                دخول الآن
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
