import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, Play, Shield, User } from 'lucide-react';
import {
  createDefaultAccount,
  getAccountsDB,
  saveAccountsDB,
  type UserAccount,
} from '../game/catalog';

interface AuthScreenProps {
  onLogin: (account: UserAccount) => void;
  onQuickGuest: () => void;
  onToast: (msg: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onLogin,
  onQuickGuest,
  onToast,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminPin, setAdminPin] = useState('');
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const blocks = Array.from({ length: 18 }, (_, i) => ({
      x: (i * 0.17) % 1,
      y: (i * 0.23) % 1,
      size: 28 + (i % 5) * 14,
      speed: 0.00018 + (i % 4) * 0.00008,
      rot: i * 0.5,
      color: i % 3 === 0 ? 'rgba(51, 95, 255, 0.18)' : i % 3 === 1 ? 'rgba(0, 176, 111, 0.14)' : 'rgba(255, 255, 255, 0.06)',
    }));

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0f131d');
      grad.addColorStop(0.55, '#172033');
      grad.addColorStop(1, '#0d1017');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle Roblox stud grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.03)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      for (const b of blocks) {
        b.y -= b.speed;
        b.rot += 0.004;
        if (b.y < -0.15) b.y = 1.15;
        ctx.save();
        ctx.translate(b.x * w, b.y * h);
        ctx.rotate(b.rot);
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.size / 2, -b.size / 2, b.size, b.size);
        ctx.restore();
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = username.trim().slice(0, 18);
    if (!cleanName || !password) {
      onToast('أدخل اسم المستخدم وكلمة المرور');
      return;
    }

    const db = getAccountsDB();
    const key = cleanName.toLowerCase();

    if (mode === 'signup') {
      if (db[key]) {
        onToast('هذا الاسم مسجل مسبقاً، اختر تسجيل الدخول');
        return;
      }
      const acc = createDefaultAccount(cleanName, password);
      db[key] = acc;
      saveAccountsDB(db);
      onLogin(acc);
    } else {
      if (db[key]) {
        if (db[key].password !== password) {
          onToast('كلمة المرور غير صحيحة');
          return;
        }
        onLogin(db[key]);
      } else {
        const acc = createDefaultAccount(cleanName, password);
        db[key] = acc;
        saveAccountsDB(db);
        onLogin(acc);
      }
    }
  };

  const accounts = Object.values(getAccountsDB());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto" dir="rtl">
      <canvas ref={bgCanvasRef} className="fixed inset-0 w-full h-full z-0 pointer-events-none" />

      <div className="relative z-10 w-full max-w-[420px] bg-[#191b20]/95 border border-white/15 rounded-2xl p-6 shadow-2xl flex flex-col gap-4">
        <div className="flex flex-col items-center gap-1.5 pb-1">
          <div className="flex items-center gap-3 text-[26px] font-black tracking-wide text-white">
            <span className="rbx-tilt-logo w-7 h-7 border-[5px] border-white" />
            <span>NOVABLOX</span>
          </div>
          <p className="text-xs text-[#9aa2b2] font-semibold">
            منصة الألعاب ثلاثية الأبعاد · أنيميشن R6 الكلاسيكي
          </p>
        </div>

        <div className="grid grid-cols-2 bg-[#111216] p-1 rounded-xl border border-white/10 gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => setMode('login')}
            className={`py-2.5 rounded-lg text-sm font-extrabold transition-colors ${
              mode === 'login' ? 'bg-[#335fff] text-white' : 'text-[#9aa2b2] hover:text-white'
            }`}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => setMode('signup')}
            className={`py-2.5 rounded-lg text-sm font-extrabold transition-colors ${
              mode === 'signup' ? 'bg-[#335fff] text-white' : 'text-[#9aa2b2] hover:text-white'
            }`}
          >
            حساب جديد
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-username" className="text-xs font-bold text-[#c4cad6]">
              اسم المستخدم
            </label>
            <div className="flex items-center gap-2.5 bg-[#111216] border border-white/15 focus-within:border-[#335fff] rounded-xl px-3">
              <User className="w-4 h-4 text-[#9aa2b2] shrink-0" />
              <input
                id="auth-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="اكتب اسمك في اللعبة..."
                maxLength={18}
                autoComplete="username"
                className="w-full bg-transparent border-none outline-none text-sm text-white py-2.5"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-password" className="text-xs font-bold text-[#c4cad6]">
              كلمة المرور
            </label>
            <div className="flex items-center gap-2.5 bg-[#111216] border border-white/15 focus-within:border-[#335fff] rounded-xl px-3">
              <Lock className="w-4 h-4 text-[#9aa2b2] shrink-0" />
              <input
                id="auth-password"
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="أدخل كلمة المرور..."
                autoComplete="current-password"
                className="w-full bg-transparent border-none outline-none text-sm text-white py-2.5"
              />
              <button
                type="button"
                aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                onClick={() => setShowPass((v) => !v)}
                className="text-[#9aa2b2] hover:text-white p-1"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 mt-1 rounded-xl bg-[#00b06f] hover:bg-[#00c87e] active:scale-[0.98] text-white font-extrabold text-sm transition-all shadow-lg shadow-[#00b06f]/25"
          >
            {mode === 'login' ? 'دخول إلى NovaBlox' : 'إنشاء الحساب والدخول'}
          </button>
        </form>

        <div className="flex items-center gap-2 pt-1 border-t border-white/10">
          <button
            type="button"
            data-start="true"
            onClick={onQuickGuest}
            className="flex-1 py-2.5 px-3 rounded-xl bg-[#2c2f37] hover:bg-[#363a45] text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current text-[#00e699]" />
            <span>دخول سريع كضيف (لعب فوري)</span>
          </button>
          <button
            type="button"
            aria-label="إدارة بيانات الشركة"
            onClick={() => {
              setAdminUnlocked(false);
              setAdminPin('');
              setAdminOpen(true);
            }}
            className="py-2.5 px-3 rounded-xl bg-[#23252b] hover:bg-[#2c2f37] text-[#9aa2b2] hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>الإدارة</span>
          </button>
        </div>
      </div>

      {adminOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdminOpen(false);
          }}
        >
          <div className="w-full max-w-[460px] bg-[#191b20] border border-white/15 rounded-2xl p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-extrabold text-base text-white">لوحة بيانات الحسابات</h3>
              <button
                type="button"
                aria-label="إغلاق لوحة الإدارة"
                onClick={() => setAdminOpen(false)}
                className="w-8 h-8 rounded-full bg-[#2c2f37] text-white font-bold"
              >
                ✕
              </button>
            </div>

            {!adminUnlocked ? (
              <div className="flex gap-2">
                <input
                  type="password"
                  value={adminPin}
                  onChange={(e) => setAdminPin(e.target.value)}
                  placeholder="رمز المالك (1234)..."
                  className="flex-1 bg-[#111216] border border-white/15 rounded-xl px-3 py-2 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (adminPin === '1234') setAdminUnlocked(true);
                    else onToast('رمز المالك غير صحيح');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#335fff] text-white text-sm font-bold"
                >
                  دخول
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5">
                  {accounts.length === 0 ? (
                    <p className="text-xs text-[#9aa2b2]">لا توجد حسابات مسجلة بعد.</p>
                  ) : (
                    accounts.map((u) => (
                      <div
                        key={u.username}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#23252b] text-xs"
                      >
                        <span className="font-bold text-white">{u.username}</span>
                        <span className="text-[#ffd147] tabular-nums font-bold">{u.novix} Novix</span>
                      </div>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(getAccountsDB(), null, 2)], { type: 'application/json' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = 'novablox_users.json';
                    a.click();
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#00b06f] text-white text-sm font-extrabold"
                >
                  تصدير البيانات (JSON)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
