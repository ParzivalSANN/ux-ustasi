/**
 * Ödeme sağlayıcısı sözleşmesi.
 *
 * Kart bilgisi hiçbir zaman bizim formumuzdan geçmez ve bizde saklanmaz: ödeme, sağlayıcının barındırılan
 * sayfasında (iyzico Checkout Form / PayTR iFrame API) yapılır. Biz yalnızca oturum açar, sonucu sunucu tarafında
 * sağlayıcıdan doğrularız. Şimdilik `MockPaymentProvider` (gerçek tahsilat yok); gerçek sağlayıcı geldiğinde
 * aynı arayüzü uygulayan `IyzicoPaymentProvider` / `PaytrPaymentProvider` Cloudflare Worker'ında çalışır.
 */
import type { ApiResult } from '@/lib/patili/service';

export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'cancelled' | 'refunded';

export interface CheckoutInput {
  reservationId: string;
  amount: number;
  /** Sağlayıcının sayfasında görünecek açıklama (ör. "Pati Yuva Barınağı adına bağış") */
  description: string;
}

export interface CheckoutSession {
  id: string;
  /** Sağlayıcının barındırılan ödeme sayfası (iframe'de açılır) */
  hostedUrl: string;
}

export interface PaymentResult {
  checkoutId: string;
  reservationId: string;
  amount: number;
  status: PaymentStatus;
  failureReason?: string;
}

export interface PaymentProvider {
  createCheckout(input: CheckoutInput): Promise<ApiResult<CheckoutSession>>;
  /** Sunucu tarafı doğrulama: istemcinin "ödedim" demesine değil, sağlayıcının kaydına bakılır. */
  getResult(checkoutId: string): Promise<ApiResult<PaymentResult>>;
  /** Ödeme alındı ama arsa verilemediyse (rezervasyon süresi doldu) iade. */
  refund(checkoutId: string): Promise<ApiResult<PaymentResult>>;
}

/** Barındırılan sayfa, iş bitince üst pencereye bu mesajı gönderir (iyzico/PayTR'deki geri dönüş adresinin karşılığı). */
export const PAYMENT_RETURN_MESSAGE = 'patili-payment-return';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = (id: string) => `patili-arsalar:mock-pay:${id}`;

interface MockSession extends PaymentResult {
  description: string;
}

const notFound = <T,>(): ApiResult<T> => ({ ok: false, error: { code: 'INVALID', message: 'Ödeme oturumu bulunamadı.' } });

/** Sahte sağlayıcının "sunucusu": oturumlar paylaşılan depoda (tarayıcıda localStorage) tutulur ki iframe'deki sayfa da görsün. */
export function readMockSession(storage: KeyValueStorage, id: string): MockSession | null {
  try {
    const raw = storage.getItem(KEY(id));
    return raw ? (JSON.parse(raw) as MockSession) : null;
  } catch {
    return null;
  }
}

/** Barındırılan sahte sayfanın düğmeleri bunu çağırır. Yalnızca bekleyen oturum sonuçlanabilir. */
export function resolveMockSession(storage: KeyValueStorage, id: string, outcome: 'succeeded' | 'failed' | 'cancelled', failureReason?: string): boolean {
  const s = readMockSession(storage, id);
  if (!s || s.status !== 'pending') return false;
  storage.setItem(KEY(id), JSON.stringify({ ...s, status: outcome, ...(failureReason ? { failureReason } : {}) }));
  return true;
}

export class MockPaymentProvider implements PaymentProvider {
  private n = 0;
  constructor(
    private readonly storage: KeyValueStorage,
    private readonly hostedPath = '/patili-arsalar/odeme',
  ) {}

  async createCheckout({ reservationId, amount, description }: CheckoutInput): Promise<ApiResult<CheckoutSession>> {
    if (!(amount > 0)) return { ok: false, error: { code: 'INVALID', message: 'Geçersiz tutar.' } };
    const id = `pay_${Date.now().toString(36)}_${(this.n += 1)}`;
    const session: MockSession = { checkoutId: id, reservationId, amount, status: 'pending', description };
    this.storage.setItem(KEY(id), JSON.stringify(session));
    return { ok: true, data: { id, hostedUrl: `${this.hostedPath}?oturum=${encodeURIComponent(id)}` } };
  }

  async getResult(checkoutId: string): Promise<ApiResult<PaymentResult>> {
    const s = readMockSession(this.storage, checkoutId);
    if (!s) return notFound();
    const { description: _d, ...result } = s;
    return { ok: true, data: result };
  }

  async refund(checkoutId: string): Promise<ApiResult<PaymentResult>> {
    const s = readMockSession(this.storage, checkoutId);
    if (!s) return notFound();
    if (s.status !== 'succeeded') return { ok: false, error: { code: 'INVALID', message: 'Yalnızca alınmış ödeme iade edilebilir.' } };
    const next = { ...s, status: 'refunded' as const };
    this.storage.setItem(KEY(checkoutId), JSON.stringify(next));
    const { description: _d, ...result } = next;
    return { ok: true, data: result };
  }
}
