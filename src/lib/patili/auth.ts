/**
 * Kimlik ve yetki. UI yalnızca `AuthProvider` arayüzünü bilir; şimdilik `MockAuthProvider` (şifresiz demo girişi).
 * Gerçek sağlayıcı (ör. Cloudflare Access ya da e-posta bağlantısıyla giriş) aynı arayüzü uygular; yetki kararı
 * yine `can()` ile, sunucu tarafında verilir.
 */
import type { ApiResult } from '@/lib/patili/service';

export const ROLES = ['admin', 'moderator', 'org'] as const;
export type Role = (typeof ROLES)[number];

export interface Session {
  userId: string;
  name: string;
  role: Role;
  /** Kurum yetkilisinin bağlı olduğu kurum */
  organizationId?: string;
}

export type AdminAction =
  | 'dashboard.view'
  | 'donations.view'
  | 'donations.advance'
  | 'orgs.edit'
  | 'orgs.verify'
  | 'catalog.edit'
  | 'map.lock'
  | 'garden.hideName'
  | 'garden.revoke'
  | 'refund.complete'
  | 'moderation.decide'
  | 'audit.view';

/** Rol → izinler (tek tablo; testte doğrulanır). */
export const PERMISSIONS: Record<AdminAction, readonly Role[]> = {
  'dashboard.view': ['admin', 'moderator', 'org'],
  'donations.view': ['admin', 'moderator', 'org'],
  'donations.advance': ['admin', 'org'],
  'orgs.edit': ['admin'],
  'orgs.verify': ['admin'],
  'catalog.edit': ['admin'],
  'map.lock': ['admin', 'moderator'],
  'garden.hideName': ['admin', 'moderator'],
  'garden.revoke': ['admin'],
  'refund.complete': ['admin'],
  'moderation.decide': ['admin', 'moderator'],
  'audit.view': ['admin'],
};

/** Kurum yetkilisi yalnızca kendi kurumunun bağışlarında işlem yapabilir. */
export function can(session: Session | null, action: AdminAction, target?: { organizationId?: string }): boolean {
  if (!session || !PERMISSIONS[action].includes(session.role)) return false;
  if (session.role === 'org' && target?.organizationId !== undefined) return target.organizationId === session.organizationId;
  return true;
}

export interface AuthProvider {
  getSession(): Promise<Session | null>;
  /** Demo: kullanıcı listeden seçilir. Gerçek sağlayıcıda kimlik doğrulaması sağlayıcının sayfasında yapılır. */
  signIn(userId: string): Promise<ApiResult<Session>>;
  signOut(): Promise<void>;
}

export const DEMO_USERS: readonly Session[] = [
  { userId: 'u-admin', name: 'Deniz (Yönetici)', role: 'admin' },
  { userId: 'u-mod', name: 'Ece (Moderatör)', role: 'moderator' },
  { userId: 'u-org', name: 'Can (Pati Yuva yetkilisi)', role: 'org', organizationId: 'org-patiyuva' },
];

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEY = 'patili-arsalar:session';

export class MockAuthProvider implements AuthProvider {
  constructor(private readonly storage: KeyValueStorage | null) {}

  async getSession(): Promise<Session | null> {
    try {
      const id = this.storage?.getItem(KEY);
      return DEMO_USERS.find((u) => u.userId === id) ?? null;
    } catch {
      return null;
    }
  }

  async signIn(userId: string): Promise<ApiResult<Session>> {
    const user = DEMO_USERS.find((u) => u.userId === userId);
    if (!user) return { ok: false, error: { code: 'INVALID', message: 'Kullanıcı bulunamadı.' } };
    try {
      this.storage?.setItem(KEY, user.userId);
    } catch {
      // oturum yalnızca bu sayfa açıkken sürer
    }
    return { ok: true, data: user };
  }

  async signOut(): Promise<void> {
    try {
      this.storage?.removeItem(KEY);
    } catch {
      // yok sayılır
    }
  }
}
