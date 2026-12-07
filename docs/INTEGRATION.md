# NAC Bilişim ve CaseMarket entegrasyonu

NAC Bilişim’deki `src/app/OmniFlowAnalytics.jsx` ve CaseMarket frontend’indeki `src/OmniFlowAnalytics.jsx` uygulama girişlerine bağlı. Yerel `.env.local` dosyalarında panel asset adresi, backend takip adresi, public proje anahtarı ve `OMNIFLOW_LOCAL_AUTO=1` bayrağı ilgili framework’ün public prefix’iyle tanımlı. Otomatik başlatma geliştirme modunda doğru yerel adreste çalışır. Adresler sırasıyla `http://localhost:3000` ve `http://localhost:5173`. Bayrağı `0` yaparak yerel otomatik takibi kapatabilirsin.

İki ayrı tarayıcı profili açarak aynı siteyi ziyaret et. **Canlı izleme** ekranında proje kapsamında iki farklı kimlik görünür. Site görüntüsünü oluşturan önizleme oturumu analizden hariçtir. Aşağıdaki örnekler başka sitelerde mevcut analitik tercihine bağlanabilecek SDK kurulumunu gösterir.

CaseMarket ara bir yapılandırma olarak `publicProductPaths: true` kullanır. Bu yalnız herkese açık `/products/<sayısal katalog id>` yolu için geçerlidir. Diğer rotalarda kişisel olabilecek sayısal ve UUID segmentleri genelleştirilir. Canlı izleme, aynı origin’deki izinli bağlantının normalize edilmiş yolunu ve tıklama koordinatını gösterebilir. Sayfa geçişleri ayrı olay olarak kaydedilir.

Repository kökünde SDK dağıtım dosyasını üret.

```bash
npm --prefix frontend ci
npm --prefix frontend run build
```

İzinli geliştirme checkout’larına `frontend/dist/omniflow.js` dosyasını `public/omniflow.js` olarak kopyala. SDK kaynak dosyası `tracker/src/tracker.js` altında. Kaynak değiştiğinde yeniden derle ve public dosyasını yenile.

## Next.js App Router

`app/OmniFlowAnalytics.jsx` dosyasını oluştur. `.env.local` içinde dashboard’dan alınan public değeri `NEXT_PUBLIC_OMNIFLOW_TRACKING_KEY` olarak tanımla.

```jsx
'use client'

import { useEffect, useState } from 'react'
import Script from 'next/script'

export default function OmniFlowAnalytics() {
  const [consent, setConsent] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_OMNIFLOW_TRACKING_KEY
    if (!loaded || !consent || !key) return
    window.OmniFlow.start({
      trackingKey: key,
      endpoint: 'http://localhost:8001/api/track/events',
      consentGranted: true,
      ignorePaths: ['/hesap', '/odeme', '/siparisler', '/iletisim/form'],
    })
    return () => window.OmniFlow.stop()
  }, [loaded, consent])

  return (
    <div data-omniflow-ignore>
      {consent && <Script src="/omniflow.js" strategy="afterInteractive" onReady={() => setLoaded(true)} />}
      <button type="button" onClick={() => setConsent(value => !value)}>
        {consent ? 'Stop analytics' : 'Enable analytics for this local test'}
      </button>
    </div>
  )
}
```

Komponenti `app/layout.jsx` içindeki `<body>` altında bir kez yerleştir. Pages Router kullanılıyorsa komponenti `pages/_app.jsx` içinde bir kez çağır. Buradaki düğme yerel test içindir. Mevcut bir onay mekanizması varsa `consent` değerini o mekanizmaya bağla. Route geçişi, geri/ileri ve yenileme sonrasında Events raporunda `page_view` değerini kontrol et.

## React/Vite

`src/OmniFlowAnalytics.jsx` dosyasını oluştur. `.env.local` içinde public anahtarı `VITE_OMNIFLOW_TRACKING_KEY` olarak tanımla.

```jsx
import { useEffect, useState } from 'react'

let loading
function loadSdk() {
  if (window.OmniFlow) return Promise.resolve(window.OmniFlow)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = '/omniflow.js'
      script.onload = () => resolve(window.OmniFlow)
      script.onerror = () => {
        script.remove()
        loading = undefined
        reject(new Error('Analytics script could not be loaded'))
      }
      document.head.append(script)
    })
  }
  return loading
}

export default function OmniFlowAnalytics() {
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const key = import.meta.env.VITE_OMNIFLOW_TRACKING_KEY
    if (!consent || !key) return
    let cancelled = false
    let sdk
    loadSdk().then(instance => {
      if (cancelled) return
      sdk = instance
      sdk.start({
        trackingKey: key,
        endpoint: 'http://localhost:8001/api/track/events',
        consentGranted: true,
        ignorePaths: ['/cart/checkout', '/odeme', '/hesabim', '/siparislerim'],
      })
    }).catch(failure => {
      if (!cancelled) setError(failure.message)
    })
    return () => {
      cancelled = true
      sdk?.stop()
    }
  }, [consent])

  return (
    <div data-omniflow-ignore>
      <button type="button" onClick={() => { setError(''); setConsent(value => !value) }}>
        {consent ? 'Stop analytics' : 'Enable analytics for this local test'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
```

Komponenti `src/App.jsx` içinde route’ları saran bir seviyede bir kez yerleştir. StrictMode’da cleanup, önceki yüklemenin sonradan takip başlatmasını engeller. Gerçek checkout ve hesap yollarını doğrulayıp gerekirse `ignorePaths` listesine ekle. Ödeme kodu ve gönderilen form değerleri entegrasyon kapsamı dışındadır.

## Dönüşümler ve kampanyalar

OmniFlow onaylı ve görünür sayfada çalışıyorsa host kodu iş adımı tamamlandığında explicit dönüşüm gönderebilir. Örneğin CaseMarket ürün vitrini için `view_product`, sepet isteği başarıya ulaştığında `add_to_cart`, checkout navigasyonundan önce `begin_checkout` uygundur. Gerçek işlem onayı mevcutsa `purchase` sinyalini takip izni olan bir başarı sayfasında çağır. NAC için izinli bir CTA ve doğrulanmış iletişim başarısı sırasıyla `contact_cta_click` ve `contact_success` olabilir.

```js
// Call after the existing host operation succeeds.
window.OmniFlow?.trackConversion('add_to_cart')
```

SDK yalnız adı sabit listede yer alan hedefleri gönderir. Form değeri, e-posta, sipariş numarası veya ücret alanı yoktur. Demo sayfası iki açık test hedefi içerir. Gerçek satın alma kaydı yalnız gerçek iş akışından gelmelidir.

Kampanyalar için izinli `utm_source`, `utm_medium` ve `utm_campaign` değerleri en fazla 64 güvenli karakter kullanır. Örnek `utm_source=newsletter&utm_medium=email&utm_campaign=winter_demo`. Kampanya alanlarında kişisel bilgi kullanma. URL’nin tamamı ve referrer path/query gönderilmez.

## Sorun giderme ve kaldırma

- DevTools Network’te `/api/track/batch` isteğini ara. 403 için proje durumunu, kayıtlı site adresini ve anahtarı kontrol et. Tarayıcı ön kontrolü etkin site kaydını kullanır. 422 için event türü, zorunlu boyutlar ve istemci saatini kontrol et.
- Dönüşümleri **Pages & events** ve **Funnels** ekranlarından, ilk sayfadaki kampanya bilgisini **Acquisition** ekranından doğrula.
- Onay geri alındığında `stop()` çalışır. Entegrasyonu tamamen kaldırmak için komponenti, public dosyasını ve proje anahtarı değişkenini kaldır. Tarayıcı kimliği anahtarları `omniflow:<tracking_key>:visitor` ve `omniflow:<tracking_key>:session` adlarıyla saklanır.
- Heatmap screenshot için test sayfasını, rapordaki viewport boyutunda tam sayfa yakala. Hassas bilgi içermeyen PNG/JPEG/WebP dosyasını ilgili layout’ta seç. Dosya sekme içinde kalır ve yeniden yükleme sonrası tekrar seçilir.
