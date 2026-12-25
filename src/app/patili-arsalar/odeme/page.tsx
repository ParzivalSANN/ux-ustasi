import type { Metadata } from 'next';

import { MockHostedCheckout } from '@/components/patili/MockHostedCheckout';

export const metadata: Metadata = {
  title: 'Sahte Ödeme Sağlayıcısı (test)',
  robots: { index: false, follow: false },
};

/** MockPaymentProvider'ın "barındırılan ödeme sayfası". Gerçekte iyzico/PayTR'nin kendi alan adında açılır. */
export default function MockHostedCheckoutPage() {
  return <MockHostedCheckout />;
}
