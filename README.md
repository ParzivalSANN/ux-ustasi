# UX Ustası: Niyetle Bileşen Seçen MVP

MYAZ381 Deneyim Mühendisliği, Ödev 8. Berkay Aşıkoğlu (241478108).

Kullanıcı ne istediğini düz cümleyle yazar ("ürünümü tanıtan bir giriş bölümü"). Sistem bu niyeti, sabit bir katalogdaki (`src/catalog/components.ts`) bileşenlerden birine ya da birkaçına eşler. Uygun bileşen yoksa uydurmak yerine "eksik" der. Model yalnızca katalogdaki kimliklerden seçim yapabilir. Çıktı doğrulayıcıdan (`src/orch/validators.ts`) ve kural denetçisinden (`src/rules/critic.ts`) geçer.

- **Canlı:** (Vercel linki yayından sonra eklenecek)
- **Demo videosu:** EKSİK

## Ne var

- `/`: niyet yazma ve bileşen seçme tezgâhı (workbench)
- `/api/generate`: karar hattı. Gemini çağrısı sunucuda yapılır. Anahtar tanımlı değilse yapılandırma hatası döner.
- `/api/probe-url`, `/api/site-html`: bir sitenin HTML'ini sunucu üzerinden çeker. SSRF koruması vardır.
- `/patili-arsalar`: katalogla kurulmuş örnek bir uygulama. **Veriler uydurmadır, gerçek ödeme alınmaz.**
- API rotalarında IP başına dakikalık istek sınırı ve girdi uzunluğu sınırı vardır.

## Ölçüm (dürüst hâli)

`npm run eval:benchmark` komutu, 30 niyetlik kendi veri setimde (`src/eval/intents-dataset.json`) üç yöntemi karşılaştırır. Komut sonucu yerelde `reports/benchmark-results.json` dosyasına yazar. Bu klasör repoya eklenmedi; aşağıdaki sayılar benim son çalıştırmamdan.

| Yöntem | Tam eşleşme | Kabul edilebilir küme |
|---|---|---|
| Anahtar kelime kuralı | 30/30 | 30/30 |
| Embedding benzerliği | %73,3 | %76,7 |
| Gemini karar hattı | çalıştırılmadı (ölçüm sırasında anahtar yoktu) | — |

Kural yönteminin %100 çıkması başarı göstergesi değildir. Veri setini ve kuralları aynı kişi yazdı, yani bu sonuç büyük olasılıkla ezber. Bağımsız bir veri seti henüz yok.

## Çalıştırma

```bash
npm ci
cp .env.example .env.local   # GEMINI_NEON_API_KEY değerini gir (isteğe bağlı)
npm run dev                  # http://localhost:3000
npm run validate:all         # tip kontrolü + katalog + testler
```

## Yapay zekâ kullanımı

Kodun büyük kısmı Claude (Anthropic) ile birlikte yazıldı. Bu README'yi, istek sınırı eklemesini ve derleme düzeltmesini de Claude Code yaptı. Tasarım kararlarını, katalog içeriğini ve sonuçların yorumunu ben gözden geçirdim. Uygulamanın kendisi çalışırken Gemini API'sini kullanır.

## Sınırlar

- İstek sınırı bellek içindedir. Her Vercel örneği kendi sayacını tutar, bu yüzden kaba bir korumadır.
- Gerçek kullanıcı testi yapılmadı.
