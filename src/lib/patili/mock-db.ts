/**
 * Mock "sunucu veritabanı": yönetim işlemlerinin kalıcı kısmı (tarayıcıda localStorage).
 * Tohumlu örnek harita her açılışta yeniden üretilir; bu kayıt onun üstüne uygulanan değişikliklerdir.
 * Cloudflare D1'de karşılıkları: organizations, catalog, donor_patches, plot_locks, revocations, audit_log tabloları.
 */
import type { Role } from '@/lib/patili/auth';
import type { CatalogState } from '@/lib/patili/config';
import type { TimelineEntry } from '@/lib/patili/donation';
import type { Rect } from '@/lib/patili/layout';
import type { Organization } from '@/lib/patili/organizations';

export interface DonorPatch {
  timeline?: TimelineEntry[];
  /** Moderasyon: ad herkese "gizlendi" olarak görünür */
  nameHidden?: boolean;
  /** Moderatör şüpheli adı uygun buldu (kuyruktan çıkar) */
  nameApproved?: boolean;
}

/** Sahibinden geri alınan bahçe ve iade süreci */
export interface Revocation extends Rect {
  donorId: string;
  name: string;
  organizationId: string;
  amount: number;
  reason: string;
  at: string;
  refund: 'pending' | 'refunded';
  refundedAt?: string;
  /** Geri alınan bahçe bu tarayıcıdaki kullanıcınındı (Mock: sahibine bildirim için) */
  wasMine: boolean;
}

export type AuditAction =
  | 'auth.signIn'
  | 'auth.signOut'
  | 'auth.denied'
  | 'donation.advance'
  | 'org.create'
  | 'org.update'
  | 'org.verify'
  | 'org.unverify'
  | 'catalog.update'
  | 'plot.lock'
  | 'plot.unlock'
  | 'garden.hideName'
  | 'garden.showName'
  | 'garden.revoke'
  | 'refund.complete'
  | 'moderation.approve'
  | 'moderation.hide';

export interface AuditEntry {
  id: string;
  at: string;
  actor: { id: string; name: string; role: Role };
  action: AuditAction;
  /** Etkilenen kayıt: bahçe/kurum/arsa kimliği ya da "katalog" */
  target: string;
  detail: string;
}

export interface DbData {
  version: 1;
  orgs: Organization[] | null;
  catalog: CatalogState | null;
  donors: Record<string, DonorPatch>;
  locked: number[];
  revoked: Revocation[];
  audit: AuditEntry[];
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;
export const DB_KEY = 'patili-arsalar:db:v1';
const empty = (): DbData => ({ version: 1, orgs: null, catalog: null, donors: {}, locked: [], revoked: [], audit: [] });

/** Denetim kaydında tutulan en fazla satır (eskiler düşer). ponytail: D1'de sınırsız, sayfalı okunur. */
const AUDIT_LIMIT = 500;

export class MockDb {
  data: DbData;
  constructor(private readonly storage: KeyValueStorage | null = null) {
    this.data = empty();
    try {
      const raw = storage?.getItem(DB_KEY);
      if (raw) this.data = { ...empty(), ...(JSON.parse(raw) as Partial<DbData>) };
    } catch {
      // bozuk kayıt: boş başla
    }
  }

  save() {
    if (this.data.audit.length > AUDIT_LIMIT) this.data.audit = this.data.audit.slice(-AUDIT_LIMIT);
    try {
      this.storage?.setItem(DB_KEY, JSON.stringify(this.data));
    } catch {
      // kota dolduysa (büyük kanıt görselleri) kalıcılık olmadan devam
    }
  }

  patchDonor(id: string, patch: DonorPatch) {
    this.data.donors[id] = { ...this.data.donors[id], ...patch };
  }
}
