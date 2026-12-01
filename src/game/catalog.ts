export interface AvatarConfig {
  id: string;
  name: string;
  head: string;
  torso: string;
  arms: string;
  legs: string;
  face: string;
}

export interface ShopItem {
  id: string;
  name: string;
  shape: 'cap' | 'crown' | 'halo' | 'tophat' | 'horns' | 'headphones' | 'valk';
  color: string;
  price: number;
}

export interface FriendRecord {
  name: string;
  avatar: AvatarConfig;
  acc: string | null;
  online: boolean;
  inGame: boolean;
  roomId?: string;
  lastSeen?: number;
}

export interface UserAccount {
  username: string;
  password: string;
  createdAt: string;
  novix: number;
  avatar: AvatarConfig;
  ownedItems: string[];
  equippedAcc: string | null;
  friends: FriendRecord[];
}

export type EmoteId = 'wave' | 'dance' | 'dance2' | 'cheer' | 'laugh' | 'point' | 'sit';

export interface EmoteDef {
  id: EmoteId;
  label: string;
  command: string;
  duration: number;
}

export const AVATAR_PRESETS: AvatarConfig[] = [
  { id: 'classic_noob', name: 'كلاسيك نوب', head: '#f5c614', torso: '#0e66f5', arms: '#f5c614', legs: '#359642', face: ':)' },
  { id: 'blue_guest', name: 'جست كلاسيك', head: '#f2f3f5', torso: '#1254d4', arms: '#f2f3f5', legs: '#181b22', face: ':)' },
  { id: 'bacon_style', name: 'ستايل بيكون', head: '#ffd9b0', torso: '#282d38', arms: '#ffd9b0', legs: '#182026', face: ':D' },
  { id: 'red_team', name: 'الفريق الأحمر', head: '#f5c614', torso: '#d92626', arms: '#f5c614', legs: '#252830', face: ':D' },
  { id: 'green_team', name: 'الفريق الأخضر', head: '#ffd9b0', torso: '#00a868', arms: '#ffd9b0', legs: '#20242c', face: 'B)' },
  { id: 'builderman', name: 'بنّاء الساحة', head: '#f5c614', torso: '#f56e00', arms: '#f5c614', legs: '#333b4a', face: 'XD' },
];

export const SKIN_COLORS: string[] = [
  '#f5cd30',
  '#ffe0bd',
  '#f1c27d',
  '#c68642',
  '#8d5524',
  '#f2f3f5',
  '#a5b1c2',
  '#7bed9f',
];

export const TORSO_COLORS: string[] = [
  '#1769ff',
  '#d93030',
  '#00b06f',
  '#ff7b00',
  '#7158e2',
  '#1e272e',
  '#f5f6fa',
  '#e84393',
];

export const FACE_OPTIONS: { id: string; label: string }[] = [
  { id: ':)', label: 'ابتسامة كلاسيكية' },
  { id: ':D', label: 'فرحان' },
  { id: 'XD', label: 'ضحك' },
  { id: 'B)', label: 'كول بنظارة' },
  { id: ':O', label: 'مندهش' },
];

export const SHOP_CATALOG: ShopItem[] = [
  { id: 'cap', name: 'قبعة روبلوكس زرقاء', shape: 'cap', color: '#2554e3', price: 100 },
  { id: 'crown', name: 'التاج الملكي الذهبي', shape: 'crown', color: '#ffd147', price: 200 },
  { id: 'headphones', name: 'سماعات ستوديو', shape: 'headphones', color: '#1b1d24', price: 150 },
  { id: 'halo', name: 'هالة النور', shape: 'halo', color: '#ffe46b', price: 300 },
  { id: 'tophat', name: 'قبعة الساحر', shape: 'tophat', color: '#1b1d24', price: 250 },
  { id: 'horns', name: 'قرون القوة', shape: 'horns', color: '#e63946', price: 350 },
  { id: 'valk', name: 'خوذة الفارس المجنحة', shape: 'valk', color: '#8c9eff', price: 450 },
];

export const EMOTES_LIST: EmoteDef[] = [
  { id: 'wave', label: 'تحية', command: '/e wave', duration: 2.8 },
  { id: 'dance', label: 'رقصة R6', command: '/e dance', duration: 4.5 },
  { id: 'dance2', label: 'رقصة ثانية', command: '/e dance2', duration: 4.5 },
  { id: 'cheer', label: 'احتفال', command: '/e cheer', duration: 3.2 },
  { id: 'laugh', label: 'ضحك', command: '/e laugh', duration: 2.8 },
  { id: 'point', label: 'إشارة', command: '/e point', duration: 2.4 },
  { id: 'sit', label: 'جلوس', command: '/e sit', duration: 9999 },
];

export const ACCOUNTS_DB_KEY = 'novablox_accounts_db_v4';
export const SESSION_KEY = 'novablox_active_user_v4';

export function getAccountsDB(): Record<string, UserAccount> {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_DB_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveAccountsDB(db: Record<string, UserAccount>): void {
  try {
    localStorage.setItem(ACCOUNTS_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore quota error
  }
}

export function createDefaultAccount(username: string, password: string): UserAccount {
  return {
    username,
    password,
    createdAt: new Date().toLocaleString('ar-EG'),
    novix: 900,
    avatar: { ...AVATAR_PRESETS[0] },
    ownedItems: [],
    equippedAcc: null,
    friends: [],
  };
}
