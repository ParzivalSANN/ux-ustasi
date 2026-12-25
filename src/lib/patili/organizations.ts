/**
 * Bağışların yönlendirildiği kurumlar. Şimdilik uydurma örnek kurumlar (gerçek kuruluşlar değildir);
 * ileride admin panelinden yönetilecek ve CloudflareOrganizationsApi (Workers + D1) aynı arayüzü uygulayacak.
 */
import { PLOT_COMPONENTS, type ComponentId } from '@/lib/patili/config';
import type { MockDb } from '@/lib/patili/mock-db';
import type { ApiResult } from '@/lib/patili/service';

export const ORG_TYPES = ['barinak', 'kediEvi', 'yabanHayati', 'veteriner'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export interface Organization {
  id: string;
  name: string;
  city: string;
  type: OrgType;
  description: string;
  /** Dış görsel yerine baş harf + renk (admin panelinde gerçek logo yüklenebilecek) */
  logo: { initials: string; color: string };
  verified: boolean;
  /** Kurumun ihtiyaç listesi: yalnızca bu bileşenler bu kuruma bağışla alınabilir */
  needs: ComponentId[];
}

export const SAMPLE_ORGANIZATIONS: Organization[] = [
  { id: 'org-patiyuva', name: 'Pati Yuva Barınağı', city: 'İstanbul', type: 'barinak', description: 'Sokaktan kurtarılan köpekler için kulübe, mama ve aşı desteği.', logo: { initials: 'PY', color: '#c0622b' }, verified: true, needs: ['kulube', 'mama', 'su', 'asi'] },
  { id: 'org-kuyrukdostu', name: 'Kuyruk Dostu Derneği', city: 'Ankara', type: 'barinak', description: 'Barınaktaki yaşlı köpeklerin bakımı ve sahiplendirilmesi.', logo: { initials: 'KD', color: '#7a5233' }, verified: true, needs: ['kulube', 'mama', 'su'] },
  { id: 'org-mirmir', name: 'Mırmır Kedi Evi', city: 'İzmir', type: 'kediEvi', description: 'Sokak kedileri için kışlık kedi evleri ve düzenli mama noktaları.', logo: { initials: 'MK', color: '#3aa6a6' }, verified: true, needs: ['kedievi', 'mama', 'su'] },
  { id: 'org-sokakkedileri', name: 'Mahalle Kedileri Gönüllüleri', city: 'Samsun', type: 'kediEvi', description: 'Mahalle mahalle kedi evi kurulumu ve kısırlaştırma yönlendirmesi.', logo: { initials: 'MG', color: '#8a5aa8' }, verified: false, needs: ['kedievi', 'mama', 'su', 'asi'] },
  { id: 'org-kanatlar', name: 'Kanatlar ve Kökler', city: 'Bursa', type: 'yabanHayati', description: 'Kentte kuşlar ve arılar için yemlik, fidan ve çiçek tarhları.', logo: { initials: 'KK', color: '#3f9c4a' }, verified: true, needs: ['yemlik', 'agac', 'cicek', 'su'] },
  { id: 'org-yesilkoridor', name: 'Yeşil Koridor Kooperatifi', city: 'İstanbul', type: 'yabanHayati', description: 'Yaban hayatı için kent içinde yeşil geçiş alanları.', logo: { initials: 'YK', color: '#56b360' }, verified: true, needs: ['agac', 'cicek', 'yemlik'] },
  { id: 'org-sifapati', name: 'Şifa Pati Veteriner Ağı', city: 'Ankara', type: 'veteriner', description: 'Sahipsiz hayvanlar için gönüllü veterinerlerle aşı ve tedavi.', logo: { initials: 'ŞP', color: '#d9534f' }, verified: true, needs: ['asi', 'mama', 'su'] },
  { id: 'org-karadenizvet', name: 'Karadeniz Sahipsizler Kliniği', city: 'Samsun', type: 'veteriner', description: 'Kış aylarında acil tedavi ve aşı kampanyaları.', logo: { initials: 'KS', color: '#4a90e2' }, verified: false, needs: ['asi', 'mama'] },
];

export const citiesOf = (orgs: readonly Organization[]) => [...new Set(orgs.map((o) => o.city))].sort((a, b) => a.localeCompare(b, 'tr'));

export type OrganizationInput = Omit<Organization, 'id' | 'verified'>;

/** Panelden eklenen/düzenlenen kurumun denetimi; sorun listesi (boş = geçerli). */
export function validateOrganization(o: OrganizationInput): string[] {
  const p: string[] = [];
  const name = o.name.trim();
  if (name.length < 2 || name.length > 60) p.push('Ad 2–60 karakter olmalı.');
  if (o.city.trim().length < 2 || o.city.trim().length > 30) p.push('Şehir 2–30 karakter olmalı.');
  if (!(ORG_TYPES as readonly string[]).includes(o.type)) p.push('Tür geçersiz.');
  if (o.description.trim().length < 10 || o.description.length > 160) p.push('Açıklama 10–160 karakter olmalı.');
  if (!/^[\p{L}]{1,3}$/u.test(o.logo.initials)) p.push('Logo harfleri 1–3 harf olmalı.');
  if (!/^#[0-9a-f]{6}$/i.test(o.logo.color)) p.push('Logo rengi #rrggbb biçiminde olmalı.');
  const known = new Set<string>(PLOT_COMPONENTS.map((c) => c.id));
  if (o.needs.length === 0) p.push('İhtiyaç listesinde en az bir bileşen olmalı.');
  if (o.needs.some((c) => !known.has(c))) p.push('İhtiyaç listesinde bilinmeyen bileşen var.');
  return p;
}

export interface OrgFilter {
  city?: string | null;
  type?: OrgType | null;
}

/** Şehir ve türe göre süzer; doğrulanmış kurumlar önce. */
export function filterOrganizations(orgs: readonly Organization[], f: OrgFilter = {}): Organization[] {
  return orgs
    .filter((o) => (!f.city || o.city === f.city) && (!f.type || o.type === f.type))
    .sort((a, b) => Number(b.verified) - Number(a.verified) || a.name.localeCompare(b.name, 'tr'));
}

export function orgNeeds(org: Organization | undefined, component: ComponentId): boolean {
  return Boolean(org?.needs.includes(component));
}

export interface OrganizationsApi {
  list(filter?: OrgFilter): Promise<ApiResult<Organization[]>>;
}

/** Liste, yönetimden düzenlenmişse mock veritabanından, yoksa örneklerden gelir (yazma işlemleri AdminApi'de). */
export class MockOrganizationsApi implements OrganizationsApi {
  constructor(private readonly db: MockDb | null = null) {}

  async list(filter: OrgFilter = {}): Promise<ApiResult<Organization[]>> {
    const orgs = this.db?.data.orgs ?? SAMPLE_ORGANIZATIONS;
    return { ok: true, data: filterOrganizations(orgs, filter).map((o) => ({ ...o, needs: [...o.needs] })) };
  }
}
