# OmniFlow — Codex geliştirme brifi ve eksik analizi

**Ürün:** OmniFlow | Web Analytics & User Behavior Analytics  
**Hedef ortam:** Ubuntu, yerel geliştirme, Docker Compose  
**Repo:** `~/STAJ/webTracker`  
**Brif tarihi:** 7 Aralık 2026  
**Dil:** Kod, API sözleşmeleri ve UI İngilizce; geliştirici açıklamaları, teknik eğitim notları ve çalışma raporu Türkçe.

## 0. Codex'e görev

Bu repository üzerinde çalışan bir yazılım geliştiricisi gibi hareket et. Sadece öneri veya örnek kod üretme: mevcut kodu incele, eksikleri belirle, dosyaları gerçekten oluştur/güncelle, testleri çalıştır ve sonuçları raporla. Mevcut OmniFlow projesini sıfırdan yazma; çalışan parçaları koruyarak Google Analytics tarzı bir analytics dashboard ile Microsoft Clarity tarzı davranış analizi ve heatmap özelliklerini tek bağımsız uygulamada birleştir.

Bu bir staj/okul projesidir ama ticari SaaS ürününe dönüşebilecek şekilde modüler tasarlansın. İlk hedef yerelde çalışan, gerçek test verileriyle gösterilebilen MVP'dir; Google Analytics/Clarity ile özellik eşitliği veya production-ready hizmet iddiası yoktur. Hız için ilişkili işleri birlikte yap; anlaşılabilirliği, veri tutarlılığını ve testleri feda etme.

- Önce `git status --short`, repository yapısı, README, varsa `AGENTS.md`, compose, dependency dosyaları, model/migration, API, SDK ve frontend dosyalarını incele. Mevcut kullanıcı değişikliklerini koru; geri alma veya overwrite etme. Brifteki isimler ve sözleşmeler öneridir; gerçek kodla karşılaştır ve gerekirse uyumlu biçimde düzelt.
- Kısa bir mevcut durum raporunu `docs/GAP_ANALYSIS.md`, öncelikli görevleri `docs/IMPLEMENTATION_PLAN.md` içine yaz. Ardından yalnızca plan sunup durma; P0 işlerinden başlayarak uygulanabilir olanları sırasıyla tamamla. Her aşama sonunda doğrula, bir sonraki aşamaya geç. P0 kırıkken P1/P2'ye geçme.
- Kullanıcıya gereksiz onay soruları sorma; erişim, izin, veri silme, yeni ücretli servis, harici yayınlama veya repository dışı değişiklik gibi riskli işlemler için izin gereklidir. Gerekirse engeli yaz ve bağımsız işleri sürdür. Terminal ortamında `sudo` veya ağ erişimi mümkün değilse bunu açıkça belirt; komutları kullanıcıya bırak. Şifre isteme veya loglama.
- Mevcut DB verisini koru: `docker compose down -v`, `DROP`, `TRUNCATE`, `git reset --hard`, `git clean -fd`, zorla push ve benzeri veri kaybettiren işlemleri yapma. Migration geçmişini geriye dönük değiştirme; gerektiğinde yeni Alembic revision oluştur. Testleri ayrı DB ya da geri alınabilir izole fixture'larla yap. Seed verisi açıkça sentetik ve opt-in olsun.
- Güncel kaynak kodu ve dosya yolları üzerinde çalış. `main.py`, tracking schema ve service arasında isim tutarlılığını kontrol et. Hataları maskelenmiş 200 cevaplarla çözme. Mock veriyi gerçek analitik gibi gösterme; çalışmayan özellikleri tamamlandı diye işaretleme.
- Kullanıcı eskiden tam dosya içeriğiyle copy-paste yapıyordu. Codex şimdi dosyaları doğrudan düzenlesin; çalışmanın sonunda değişen dosyaların tam göreli yollarını, amaçlarını, testleri ve kalan işleri Türkçe açıklasın. Manuel müdahale gerekiyorsa eksiksiz komut veya tam dosya ver.

## 1. Referans incelemesi ve ürün çıkarımları

### 1.1 Semrush makalesinden alınan gereksinimler

Kaynak: Zach Paruch, *How to Build Your Own Google Analytics Custom Dashboards*, 23 Mart 2026, https://www.semrush.com/blog/google-analytics-dashboard/ (erişim: 7 Aralık 2026).

Makale özet raporlar ile ayrıntılı raporları ayırıyor; özelleştirilebilir ölçütler, filtreler, grafikler, analiz boyutları, gelişmiş keşifler ve rapor dışa aktarma üzerinde duruyor. Örnek rapor konuları: organik arama, trafik edinimi, event'ler, e-ticaret ve açılış sayfaları. Öneriler: iş hedefiyle ilgili metrikleri seçmek, kart kalabalığını azaltmak, ilişkili verileri gruplamak ve dönemleri karşılaştırmak. Son 30 dakikaya ilişkin aktivite, normal raporlardan ayrı bir realtime görünümde ele alınıyor. Search Console'a özgü arama metrikleri ve e-ticaret verileri için ilgili entegrasyonların gerekli olduğu belirtiliyor.

**OmniFlow'a uyarlama kararlarımız (makalenin birebir özellikleri değildir):**

| Referans fikri | OmniFlow özelliği | Öncelik |
|---|---|---|
| Overview vs. detail reports | Overview + ayrı Events, Pages, Acquisition, Devices, Behavior ekranları | P0/P1 |
| Metrics/dimensions/filters | Proje, tarih, sayfa, cihaz, event türü, kaynak filtreleri | P0/P1 |
| Realtime | Son 30 dakika benzersiz ziyaretçi ve dakika bazlı event grafiği | P0 |
| Date comparison | Önceki eşit uzunluktaki dönem, yüzde değişim ve kesikli grafik | P0 |
| Traffic acquisition | Referrer origin + güvenli UTM kanal sınıflandırması | P1 |
| Landing page report | İlk ziyaret edilen sayfa, oturum ve hedef performansı | P1 |
| Ecommerce purchases | CaseMarket'te izinli ve tanımlı conversion event'leri | P1/P2 |
| Export/sharing | Filtreli CSV export; yetkili paylaşım ileride | P1/P2 |
| Custom reporting/explorations | Metrik seçimi; isteğe bağlı kayıtlı raporlar ve boyut seçimi | P2 |
| Organic search report | Search Console entegrasyonu olmadan impression, CTR, arama sırası gösterme | P2 / kapsam dışı |

### 1.2 Görsel ve davranış analizi referansları

- Google Analytics: https://analytics.google.com/ — kullanıcı tarafından verilen ekran görüntüsünün düzeni referans: üst başlık, proje seçici, sol menü, büyük trend grafiği, sağ realtime kartı, alt detay kartları.
- Microsoft Clarity: https://clarity.microsoft.com/ — davranış analizi, click/scroll heatmap ve UX sorunları için ürün referansı. Mouse heatmap, kendi rage click eşiklerimiz ve aşağıdaki teknik sözleşmeler OmniFlow tasarım kararlarıdır; Clarity'nin tescilli algoritmasının birebir kopyası değildir.
- OmniFlow'un kendine ait adı, simgesi, renkleri, kodu ve verisi olsun. Başka markanın logosunu, arayüz kaynak kodunu veya servisini kopyalama. Harici analytics hizmeti bağlamak zorunlu değil.

## 2. Mevcut durum ve eksik analizi

Bu bölüm önceki çalışma konuşmasındaki bilgilere dayanır; repository bu brif hazırlanırken doğrudan incelenmedi. Codex ilk aşamada gerçek durumu doğrulamalı ve tabloyu güncellemelidir.

| Bileşen | Bilinen / beklenen mevcut durum | Eksik veya yapılacak |
|---|---|---|
| Docker Compose, FastAPI, PostgreSQL | Yerel altyapı kurulmuş | Sağlık, port ve yeniden başlatma kontrolü |
| SQLAlchemy, Alembic | 5 model ve ilk migration (`23adfba7b2c3`) | Şema ile migration uyumu; yeni alanlar gerekiyorsa ileri migration |
| Project API | Create/list/get/update; iki test projesi oluşturuldu | Origins, yönetim erişimi, proje izolasyonu, entegrasyon kılavuzu |
| Tracking API | `POST /api/track/events`, `page_view` ve `click` | Gerçek accepted/duplicate, conflict ve rollback testlerini doğrula |
| Tracking schema/service | UUID, Pydantic, JSONB, transaction, idempotency | Yeni event türleri, batch, timestamp sınırı, güvenli metadata, hata yönetimi |
| JavaScript SDK | `tracker/src/tracker.js` için temel SDK kodu önerildi; güncel hali/testi doğrulanmadı | Gerçek tarayıcı testleri, SPA, timeout, consent, batch, rage click, scroll/mouse/active |
| Analytics API | Yazıldığına dair doğrulama yok | Aggregate sorgular, filtreleme, metrik tanımları, realtime ve detay raporları |
| Frontend | Başlangıçta boş klasör; güncel hali doğrulanmadı | React/Vite dashboard, responsive UI, gerçek API bağlantısı |
| Heatmap | Tasarım aşaması | Filtreli koordinat agregasyonu, Canvas, screenshot/layout eşleştirme |
| Behavior insights | Tasarım aşaması | Rage Click, scroll, journey, kontrollü dead click ve conversion |
| Test/dokümantasyon | Terminal testleri ve temel README | Otomatik testler, demo kılavuzu, ERD, veri akışı, kararlar, eğitim notları |
| SaaS hazırlığı | Project-level ilişki var; yönetim auth yok | Yerel admin erişimi, güvenlik sınırları; gerçek tenant auth/RBAC ileri aşama |

Önceki hata geçmişi: duplicate router/404, `page_view` yerine `page_view_id` alan uyuşmazlığı/422, `validate_page_path` veya service kaynaklı `page_path=None`/500. Bunların tekrarını önleyen regression testleri yaz. Kullanıcı son düzeltme sonrasında başarılı çıktı aldığını söyledi; click/duplicate/gerçek site testleri henüz kesin olarak doğrulanmış değil.

### 2.1 Mevcut yapı ve portlar (doğrula)

```text
webTracker/
  backend/
    app/
      api/projects.py
      api/tracking.py
      schemas/project.py
      schemas/tracking.py
      services/project_service.py
      services/tracking_service.py
      models/{project,visitor,session,page_view,event}.py
      database.py
      main.py
    alembic/
    tests/
    requirements.txt
    Dockerfile
  frontend/
  tracker/src/tracker.js
  docs/
  compose.yaml
  .env.example
  README.md
```

| Servis | Yerel adres |
|---|---|
| OmniFlow Backend | `http://localhost:8001` (container 8000) |
| OmniFlow Dashboard | `http://localhost:5174` (önerilen, strict port) |
| NAC Bilişim | `http://localhost:3000` (Next.js; doğrula) |
| CaseMarket | `http://localhost:5173` (React/Vite; doğrula) |
| PostgreSQL | Compose `db:5432` içeride; mevcut host portunu doğrula, gereksiz değiştirme |

Mevcut `projects` kayıtlarını `GET /api/projects` veya SQL ile bul. Önceki testlerde NAC Bilisim ve CaseMarket kayıtları vardı. Tracking key'leri gerçek DB'den oku; her başlatmada duplicate proje yaratma. Tracking key tarayıcıya açık bir tanımlayıcıdır, yönetim şifresi değildir. Mevcut `.env` içeriğini rapora/commit'e dahil etme.

## 3. Ürün mimarisi ve teknik tercihler

```mermaid
flowchart TD
  NAC[NAC Bilisim - Next.js] --> SDK[OmniFlow browser SDK]
  CM[CaseMarket - React] --> SDK
  SDK -->|JSON batch / HTTPS in production| ING[FastAPI tracking API]
  ING --> VAL[Validation / origin / ownership / dedup]
  VAL --> DB[(PostgreSQL)]
  DB --> ANA[Analytics query service]
  DB --> HEAT[Heatmap and behavior service]
  ANA --> API[Read and admin API]
  HEAT --> API
  API --> UI[React dashboard]
```

- Backend: mevcut FastAPI, Pydantic v2, SQLAlchemy 2, psycopg, Alembic, PostgreSQL. Mevcut sync session mimarisini gerekçesiz async'a taşıma. Router, schema, service, model ayrımını koru.
- Frontend: React + Vite, Tailwind CSS, React Router, Recharts, Lucide React. Kurulu sürümleri ve Node uyumunu incele; Tailwind v3/v4 kurulum yöntemlerini karıştırma. Lockfile üret/koru; gereksiz major upgrade yapma. Basit fetch veya mevcut data-fetching çözümü; gereksiz state management kütüphanesi yok.
- SDK: framework bağımsız vanilla JavaScript, tek script entegrasyonu, modern tarayıcı/localhost. Ana kaynak tek yerde; dağıtılabilir asset üret. Minify ve versioning mümkünse build ile; build yoksa kontrollü kopya. SDK host sitenin davranışına zarar vermemeli.
- Heatmap: HTML Canvas, gerekirse küçük ve gerekçeli kütüphane. API koordinatları gruplayabilir; browser yoğunluk katmanını çizsin. Screenshot için manuel yüklenen/güvenli yerel fixture ile başla; backend'e rastgele URL screenshot fetch eden SSRF riski yaratma.
- Realtime: ilk sürümde 10–15 saniyelik polling, sayfa görünmüyorsa durdur; WebSocket/Redis/Kafka zorunlu değil. Dashboard için Vite proxy ile same-origin API tercih edilebilir; gerekirse 5174 için sınırlı CORS ekle.
- Tarihler DB'de UTC, UI seçilen timezone (varsayılan Europe/Istanbul veya açık UTC etiketi); sorgularda `from` dahil, `to` hariç. Zaman aralığı/limit doğrula. Tarih filtrelerinin anlamını tüm raporlarda tutarlı yap.

## 4. Veri modeli ve backend

Mevcut ilişkileri koru:

```mermaid
erDiagram
  PROJECTS ||--o{ VISITORS : has
  VISITORS ||--o{ SESSIONS : starts
  SESSIONS ||--o{ PAGE_VIEWS : contains
  PAGE_VIEWS ||--o{ EVENTS : records
```

- `projects`: UUID, name, website_url, tracking_key, is_active, created_at. Bir origin/proje mevcut yapıyla yeterli; çoklu origin gerekirse ayrı kontrollü yapı, wildcard değil.
- `visitors`: proje kapsamındaki rastgele UUID, first_seen_at, last_seen_at. Gerçek kişi sayısı değildir; bir tarayıcı/depolama kimliğidir.
- `sessions`: visitor_id, started_at, last_activity_at, ended_at, mevcut device_type/browser/referrer alanları. UTM/source/medium gerekiyorsa allowlist edilmiş yeni alanlar veya tanımlı session metadata. Yeni migration ile ekle.
- `page_views`: session_id, page_path, entered_at, exited_at, active_duration_ms, max_scroll_percent. Aktif süre ve scroll değerlerini atomik ve monoton güncelle. Duration birimi ms, scroll 0–100. Exit tahmini olabilir.
- `events`: UUID event_id olarak mevcut `id`, page_view_id, event_type, JSONB event_data, occurred_at, received_at. Event tipiyle uyumlu validation; key/field/payload boyut limitleri.
- İndeksleri mevcut şema ve gerçek sorgulara göre değerlendir: FK, event type/time, session last activity, page path/time erişimleri. Gerekirse EXPLAIN ile kontrol. Her şeyi indisleme. Yeni schema migration'larını test et.
- Her okuma sorgusu project_id'ye göre ilişkisel JOIN ile sınırlandırılmalı; client'ın page_view_id veya visitor_id vermesi tek başına yetki değildir. Tracking key public; bir başkasının verilerini okumaya izin vermemeli.

### 4.1 Event sözleşmesi

Mevcut envelope geriye uyumlu kalsın. `event_id` yeniden gönderimde aynı; `occurred_at` timezone-aware ISO 8601; query/hash içermeyen güvenli `page_path`. Yeni metadata opsiyonel, Pydantic discriminated union ve `extra=forbid` davranışını koru. Beklenmeyen değerler için 422, geçersiz/pasif proje veya yanlış origin için 403, ownership/aynı event_id farklı payload için 409. Sunucu hatası loglanır ama stack trace kullanıcıya dönmez.

```json
{
  "tracking_key": "<project UUID>",
  "visitor_id": "<visitor UUID>",
  "session_id": "<session UUID>",
  "page_view_id": "<page view UUID>",
  "event_id": "<event UUID>",
  "page_path": "/urunler",
  "event_type": "click",
  "occurred_at": "2026-12-07T08:00:00Z",
  "event_data": {
    "page_x": 650,
    "page_y": 920,
    "viewport_width": 1920,
    "viewport_height": 1080,
    "page_width": 1920,
    "page_height": 2800,
    "scroll_x": 0,
    "scroll_y": 500
  }
}
```

| Event | Önerilen payload / işlev | Öncelik |
|---|---|---|
| `page_view` | Mevcut page/viewport dimensions; güvenli başlangıç metadata | P0 |
| `click` | Mevcut page_x/y, scroll_x/y, dimensions | P0 |
| `mouse_move` | Aynı koordinat şeması, örneklenmiş hareket | P0 |
| `scroll` | dimensions, scroll_y, `max_scroll_percent` (tanımlı formül) | P0 |
| `rage_click` | merkez x/y, dimensions, click_count, window_ms, ilişkili click id'leri gerekirse | P0 |
| `engagement` | `active_duration_ms` kümülatif; visibility/heartbeat | P1 |
| `page_exit` | son kümülatif aktif süre ve scroll, best effort | P1 |
| `conversion` | allowlist `goal_name`, opsiyonel güvenli item/value/currency | P1 |
| `dead_click` | sınırlı aday tespiti; güvenilirlik etiketi | P2 |
| `mouse_dwell` | örneklenen pointer duraklama; göz takibi değildir | P2 |

- `POST /api/track/events` tek event'i desteklemeye devam etsin. `POST /api/track/batch` gibi yeni bir endpoint ekle; önerilen limit 50 event ve 128 KiB body (uygulanabilirliği ölç). Bütün batch tek proje/origin. Batch semantiğini açıkça seç ve test et: MVP için tek transaction/atomic batch, accepted/duplicate sonuçları; bir event invalid/conflict ise batch rollback. Service içindeki transaction sahipliğini batch ile uyumlu refactor et, nested `db.begin()` hatası oluşturma. Kalıcı 4xx batch'i sonsuz tekrar etme; gerekiyorsa güvenli tek event fallback veya kontrollü discard.
- Event ID tekrarında aynı içerik `duplicate`; farklı içerik `409`; ID sahipliği kontrol edilmeden duplicate kabul edilmesin. İstemci saati farkı için makul tolerans; örneğin gelecekte 5 dakika ve geçmişte 7 gün sınırı, testlerle sabitle. `received_at` sunucu zamanı. Olayların sıra dışı gelmesini yönet; timestamp'leri geri götürme; click-first davranışı varsa koru ve açıkla.
- Event insert ve özet güncellemeleri aynı transaction. Aynı ziyaretçiden paralel gönderimlerde yarış durumlarını yönet. Var olan PostgreSQL `ON CONFLICT` stratejisini uygun şekilde kullan; transaction rollback ve idempotency regression testleri zorunlu.

## 5. Browser SDK

Önerilen public interface, mevcut `window.OmniFlow.start/stop/trackPage` sözleşmesini koruyarak genişlet:

```js
window.OmniFlow.start({
  trackingKey: "<DB'deki proje key'i>",
  endpoint: "http://localhost:8001/api/track/events",
  debug: true,
  consentGranted: true // yalnızca izinli lokal test; gerçek kullanımda varsayılan false
});
// Opsiyonel ve allowlist edilmiş iş hedefi:
window.OmniFlow.trackConversion("add_to_cart");
// Yeni veri toplamayı durdur; kuyruk ve listener'ları temizle.
window.OmniFlow.stop();
```

Bu API taslağıdır; gerçek implementation ile uyumlu örnekleri README'ye koy.

### 5.1 Tracking yaşam döngüsü

- Onay verilmeden önce storage yazma ve event gönderme. Onay geri alındığında listener, timer, queue temizle; mümkünse devam eden fetch'leri iptal et, iletilmiş verileri geri alamayacağını dokümante et. İsteğe bağlı kimlik temizleme işlevi ekle.
- Projeye özel localStorage visitor UUID; sessionStorage oturum UUID; 30 dakika inactivity timeout. Sekme bazlı session tanımı ve cross-tab sınırlaması README'de. Storage kapalıysa in-memory fallback; geçersiz UUID/bozuk storage recovery.
- Sayfa ID her yeni path/navigasyon veya yenilenmiş oturumda değişir; aynı path'te duplicate page_view oluşmasın. Next.js ve React SPA route geçişleri, popstate, pushState, replaceState, full reload ve mümkünse bfcache pageshow testleri. Framework history patch'lerini gereksiz ezme; cleanup sadece kendi wrapper'ını kaldırmalı. StrictMode'da çift init önle.
- Click için trusted pointer event, CSS pixel page coordinates, scroll, viewport/page size. Form, input, textarea, contenteditable, hassas sayfa ve `[data-omniflow-ignore]` alanlarını hariç tut. DOM metni, input value, HTML, selector içinde kullanıcı bilgisi, klavye kayıtları yok.
- Mouse sampling 250 ms (4 Hz üst sınır); görünmeyen sekmede ve hareket yokken gönderme; dokunmatik cihazlarda mouse verisi uydurma. Scroll throttling ve anlamlı değişim eşiği. Debounce ile son değeri yakala.
- Scroll depth tanımı: `min(100, max(0, 100 * (scrollY + viewportHeight) / pageHeight))` (görülmüş sayfa derinliği). Sayfa tamamen ekrandaysa 100; bu, scroll mesafesi yüzdesi değildir. Per page_view maksimum derinliği sakla. Gerekirse her layout değişiminde güncel dimensions kullan.
- Active time: `visibilityState === 'visible'`, son gerçek kullanıcı aktivitesi belirli süre (örn. 30 sn), süre ölçümünde `performance.now()` gibi monoton saat. Kümülatif süreyi gönder; duplicate/out-of-order event için DB'de max uygula, aynı süreyi tekrar toplama. Heartbeat tek başına oturumu sonsuza dek aktif tutmasın. Unload son ölçümü best effort; garanti verme.
- Queue: örneğin 10 event veya 2–5 saniye içinde flush; bounded queue (örn. 200), payload boyut sınırı, 429/5xx/ağ hataları için bounded exponential backoff+jitter; aynı event_id ve occurred_at koru. 4xx sonsuz retry yok. Navigation sırasında küçük keepalive fetch; `sendBeacon` ancak CORS ve content-type sözleşmesiyle doğrulanmışsa. Hatalar host siteyi kırmasın. Kalıcı offline storage şimdilik şart değil, sınırlı queue nedeniyle veri kaybı olabileceğini yaz.
- Referrer yalnız origin/hostname (URL path, query, fragment yok); UTM yalnızca onaylı alanlar (`utm_source`, `utm_medium`, `utm_campaign`) uzunluk/safe-character limitli, PII gibi görünen değerleri at. Kullanıcının IP'sini/fingerprint'ini saklama; cihaz tipi viewport sınıflandırması gibi açıkça tanımlanmış kaba yaklaşım; browser family opsiyonel, tam UA saklama yok. Hassas URL path'leri (hesap, ödeme, token, kişisel ID) normalize/allowlist veya tamamen ignore et; örnek `/products/:id` gibi route şablonu, gerçek id'yi saklama zorunlu değil.

### 5.2 Rage Click algoritması (OmniFlow MVP tanımı)

1. Her `page_view_id` için kısa click geçmişi sakla. Zaman farkı en fazla 1000 ms, en az 3 click, ilk click'e en fazla 30 CSS px Öklid mesafesi. Aynı page_view ve uyumlu viewport/layout olmalı.
2. Üçüncü uygun click'te bir `rage_click` episode event'i üret. Aynı burst'te dördüncü/beşinci click için tekrar üretme; burst sona erdiğinde (1 saniye sessizlik veya alan dışına hareket) resetle. Episode koordinatı ilk üç uygun click'in merkezi veya ilk nokta; seçimini dokümante et. Reset'i navigation/stop/resize'da uygula.
3. Normal click kayıtları ayrı kalır; rage episode sayısı click sayısı değildir. Dashboard rage rate = rage episode yaşayan oturum / dönem içindeki oturum sayısı; tanımı göster. Episode count ve affected sessions ayrı metrikler.
4. Örnek: `(650,920)` @0ms, `(655,922)` @250ms, `(648,925)` @500ms => 1 rage episode; 1200ms aralık, uzak koordinat veya farklı page_view => 0. 5 yakın hızlı click => 1 episode. Bu bir olası UX problemi göstergesidir, kesin hata değil.
5. Algoritmayı DOM'dan bağımsız saf fonksiyon/state machine olarak ayır; unit test yaz. Client sinyalleri güvenilmez olabilir; production için server-side doğrulama/anti-abuse ileri aşama.

### 5.3 Dead Click ve dönüşüm

- Dead Click P2: yalnız açıkça interaktif izinli elementlerde, belirli bekleme süresinde navigation veya gözlemlenebilir değişiklik olmamasını aday say. UI her zaman değişiklik göstermek zorunda değildir; false positive riski yüksek. DOM metni/içeriği kaydetme. İlk sürümde güvenilir değilse menüde `Planned` olarak bırak; tüm click'leri dead click sayma.
- CaseMarket dönüşümleri: `view_product`, `add_to_cart`, `begin_checkout`, `purchase` gibi explicit goal'ler; başarılı işlem gerçekten gerçekleşince host kodundan çağrı. Form veya ödeme bilgisi, sipariş kimliği, kullanıcı adı/e-posta yok. Gerçek purchase sinyali yoksa revenue/transaction sayılarını gösterme. Test purchase açıkça sentetik ve ayrı işaretli olsun.
- NAC için `contact_cta_click` veya doğrulanmış `contact_success` gibi hedefler; tıklama ile tamamlanmış dönüşümü karıştırma.

## 6. Analytics API ve metrik sözleşmesi

Önerilen endpoint taslağı; mevcut API konvansiyonuna uyarlayabilirsin. Okuma API'leri tracking key ile yetkilendirilmez. MVP localhost-only; yönetim erişimi için Bölüm 10'a bak.

| Endpoint | İçerik | Öncelik |
|---|---|---|
| `GET /api/projects` | Proje seçici | P0 |
| `GET /api/analytics/{project_id}/overview` | KPI + günlük seri + önceki dönem | P0 |
| `GET /api/analytics/{project_id}/realtime` | Son 30 dk benzersiz ziyaretçi, dakika serisi, sayfalar | P0 |
| `GET /api/analytics/{project_id}/pages` | Path bazında views/clicks, engagement, rage | P0/P1 |
| `GET /api/analytics/{project_id}/events` | Event type/path count ve filtreli event listesi (pagination) | P0 |
| `GET /api/analytics/{project_id}/devices` | Kaba device/browser dağılımı, unknown ayrı | P1 |
| `GET /api/analytics/{project_id}/acquisition` | Source/medium, sessions, goals | P1 |
| `GET /api/analytics/{project_id}/landing-pages` | Session'ın ilk page_view'ı ve sonuçları | P1 |
| `GET /api/analytics/{project_id}/behavior` | Rage episodes, affected sessions, top paths | P0/P1 |
| `GET /api/analytics/{project_id}/journeys` | Sıralı sayfa geçişleri / top transitions | P1 |
| `GET /api/analytics/{project_id}/funnels` | Tanımlı sıralı adımlar ve drop-off | P1 |
| `GET /api/heatmaps/{project_id}/pages` | Page/layout/device seçenekleri | P0 |
| `GET /api/heatmaps/{project_id}/data` | Click/mouse/scroll/rage heatmap agregasyonu | P0 |
| `GET /api/analytics/{project_id}/export` | Filtreli ve limitli CSV | P1 |

Örnek query: `?from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00Z&timezone=Europe%2FIstanbul&page_path=%2Furunler&device=desktop`.

Filtreler gerçekten SQL sorgularına yansısın; desteklenmeyen filtreyi sessizce ignore etme. Limit/pagination, sıralama allowlist, parameterized SQLAlchemy, bounded date range (örn. 90 gün MVP) ve invalid UUID/path validation. Eksik proje 404. No data → doğru boş seri veya null; sayı uydurma. Tarih aralığına gün sayısı kadar zero-filled time series; timezone/DST ve gün sınırlarını test et. Kullanıcının seçtiği tarih filtresinden bağımsız Realtime son 30 dakikayı göstersin ve bunu açıkça etiketlesin.

| Metrik | OmniFlow tanımı |
|---|---|
| Visitors | Dönemde en az bir uygun event'i olan distinct visitor_id |
| New visitors | Dönemde first_seen_at bulunan ve uygun filtreyi karşılayan distinct visitor_id |
| Sessions | Dönemde en az bir uygun event'i olan distinct session_id (started sessions ayrı tanım gerekirse) |
| Page views | Dönemdeki distinct page_view kimlikleri, `entered_at` ve geçerli page_view kaydı; click-first kayıtlarla ilgili tercihi açıkla, tüm event sayısına eşitleme |
| Clicks | `event_type=click` kayıt sayısı |
| Average active time | Aktif süre ölçümü bulunan uygun page_view'ların toplam aktif ms / ölçülmüş view sayısı; ölçüm yoksa null; lifetime vs. dönem attribution kuralını belgele |
| Avg scroll depth | Ölçüm bulunan uygun page_view'ların max_scroll_percent ortalaması; hiç ölçülmemiş 0 ile karıştırılmasın |
| Rage clicks | `rage_click` episode count ve affected sessions |
| Realtime users | Son 30 dk içinde event'i sunucuya ulaşmış distinct visitor; kesin eşzamanlı online kullanıcı değildir |
| Conversion rate | Seçili goal'ü tamamlayan distinct sessions / uygun sessions |
| Period change | (current - previous) / previous * 100; önceki 0 ise null / `—` |
| Device distribution | Tanımlı session device bucket + unknown; hangi payda olduğu açık |

Örnek response şekli (değerler sadece sözleşme örneğidir):

```json
{
  "project_id": "<uuid>",
  "range": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-08T00:00:00Z", "timezone": "Europe/Istanbul"},
  "metrics": {"visitors": 0, "sessions": 0, "page_views": 0, "clicks": 0, "rage_clicks": 0, "avg_active_duration_ms": null},
  "previous_metrics": {"visitors": 0, "sessions": 0},
  "series": [],
  "data_status": "no_data"
}
```

- Aggregate sorguları DB'de çalıştır. N+1 sorgular ve tüm events tablosunu Python belleğine çekme yok. Cross JOIN ile sayıları şişirme; distinct/subquery gerekirse kullan.
- Aktif süre/scroll gibi kümülatif page_view değerleri tarih filtresinde tüm lifetime değeri içerebilir. İlk sürümde page_view başlangıç tarihine attribution yapılıyorsa bunu UI/docs'ta tanımla; gerçek zaman dilimi attribution gerektiğinde ayrı interval event'leri ile geliştirilir.
- Acquisition sınıflandırması deterministik: güvenli UTM varsa kullan, yoksa referrer origin'i search/social/referral olarak sınıflandır, referrer yoksa direct/unknown. Bunlar GA4'ün tüm attribution kurallarını birebir karşılamaz. Referrer policy nedeniyle kaynak bilinmeyebilir.
- Funnel: aynı session içinde kronolojik adımlar (örn. product view → add_to_cart → begin_checkout); ileri adım atlama ve tekrarları tanımla, distinct session count, drop-off. Journey: sıralı page_view geçişleri, aynı sayfanın tekrarlarını nasıl ele aldığını belge.
- CSV export yalnız ilgili filtreli proje, bounded row limit, formula injection koruması, kişisel alan yok. PDF/share link/custom exploration P2.

## 7. Dashboard UX — uygulanacak tasarım

Kullanıcının örnek verdiği Google Analytics ekranındaki bilgi mimarisini benimse. Masaüstünde temiz, sıkı, açık renk analitik arayüz. Fazla büyük hero, landing page, neon, her karta gradient veya sahte canlı veri kullanma.

```text
+--------------------------------------------------------------------------+
| OmniFlow  [Project: NAC Bilisim v]     [Search (optional)]  [Date range] |
+------------------+-------------------------------------------------------+
| Overview         | Overview               [Compare] [Filters] [Export] |
| Realtime         | +-------------------------------+ +-----------------+ |
| ANALYTICS        | | Visitors Sessions Views Time  | | Last 30 min     | |
| Audience         | | KPI tabs + trend / prior ---- | | active users    | |
| Acquisition      | |                               | | minute bars     | |
| Engagement       | +-------------------------------+ | active pages    | |
| Pages / Events   |                                   +-----------------+ |
| Devices          | +----------------------+ +--------------------------+ |
| BEHAVIOR         | | Top pages            | | Traffic sources           | |
| Heatmaps         | +----------------------+ +--------------------------+ |
| Rage clicks      | +----------------------+ +--------------------------+ |
| User journey     | | Behavior insights    | | Device breakdown          | |
| Funnels          | +----------------------+ +--------------------------+ |
| SETTINGS         |                                                       |
| Projects / SDK   |                                                       |
+------------------+-------------------------------------------------------+
```

- Header ve sidebar desktop'ta sabit/sticky; sidebar ~220–250 px, responsive collapse/drawer. İçerik geniş ekranda iki kolon (trend yaklaşık 2/3, realtime 1/3); dar ekranda tek kolon. Tutarlı spacing, max-width yerine analitik çalışma alanını kullan. Klavye navigasyonu, odak göstergesi, erişilebilir renk kontrastı, aria label.
- Renk taslağı: background `#F5F7FA`, surface `#FFFFFF`, primary `#245DDC`, text `#172B4D`, secondary `#64748B`, borders `#E2E8F0`; olumlu/olumsuz durumu yalnız renkle anlatma. Kendi OmniFlow logotype/simgesi (basit SVG).
- Overview: 4 ana KPI (Visitors, Sessions, Page views, Avg active time); KPI seçimine göre line/area chart; current vs previous dotted line; tarih filtreleri Today/7d/30d/custom; gerçek gün/tarih. Realtime card: son 30 dk users, users/events per minute tanımına uygun bar, top active pages; ülke verisi toplanmıyorsa ülke listesi yok.
- Alt kartlar: Top pages, acquisition (varsa), device breakdown (varsa), click/rage/scroll insights. Bir ekranda 6–8 odaklı kart yeterli. Her karttan detay ekrana navigasyon ve aynı filtrelerin korunması.
- Menü: Overview, Realtime, Audience, Acquisition, Engagement, Pages & Events, Devices, Heatmaps, Rage Clicks, User Journey, Funnels, Projects, Tracking SDK, Settings. Dead Clicks/Custom Reports yalnız implement edildiğinde aktif; değilse `Planned` ve gerçek durum. Search yalnız işlevi varsa görünür. Disabled/placeholder özellikleri açıkça etiketle; ölü buton bırakma.
- API state: loading skeleton, empty state (SDK kurulumuna link), error/retry, unknown metrics `—`, last updated time. Proje değişiminde stale response/cross-project data flash engelle (AbortController veya query key), tarih ve filtreler route/state ile tutarlı. Realtime polling hidden tab'da durur.
- Proje sayfası mevcut create/list/update işlemlerine bağlı olsun; tracking snippet kopyalama çalışsın. Aktif/pasif durumu gerçek. Demo'da 2 proje seçilebilir; boş projede diğer projenin grafiği görünmez.
- Grafik ve tablolarda gerçek API kullan. Sadece explicit `demo`/fixture modu varsa sentetik veri ve ayrı etiket. Dashboard testlerinde mock olabilir, ürün ekranında gerçek gibi kullanılmaz.

Önerilen frontend ayrımı (mevcut yapıya uyarlayın):

```text
frontend/src/
  components/{layout,charts,common,heatmaps}/
  pages/{Overview,Realtime,Audience,Acquisition,Engagement,Pages,Events,Devices,Heatmaps,RageClicks,UserJourney,Funnels,Projects,TrackingSDK,Settings}.jsx
  services/api.js
  hooks/
  utils/
  App.jsx
  main.jsx
  index.css
```

## 8. Heatmap Engine — P0 öncelikli özellik

### 8.1 Veri ve çizim

- Dört tab: Click, Mouse, Scroll, Rage. Filtreler: project, page path, date range, device, layout/viewport bucket. Özet: sample size (event ve distinct page_view), yoğunluk ölçeği, screenshot bilgisi, no-data state.
- Koordinat CSS pixel document-space `page_x/page_y`; viewport-coordinate değildir. `client_x = page_x - scroll_x`, `client_y = page_y - scroll_y` sadece gerektiğinde. Page width/height ve viewport width/height her event'te mevcut olmalı.
- Layout uyumu: en az desktop/tablet/mobile ve viewport/page dimensions bucket'ları; breakpoint veya screenshot viewport ile uyumlu seç. Örneğin `<768`, `768–1023`, `>=1024` viewport width sadece kaba device bucket; 1024 ile 1920 otomatik aynı layout demek değildir. Screen layout değişmişse ayrı versiyon/manuel snapshot eşleştirme. İlgili screenshot ile uyumlu olmayan kayıtları dışla veya açık uyarı göster.
- API bounded grid/point aggregates (örn. 20 CSS px grid veya normalize grid, seçimi belgele); `count` gerçek yoğunluk ağırlığı. Nokta sayısını sınırla, sample/aggregation bilgisini döndür. Normalize yalnız layout uyumluysa `x = page_x / page_width`, `y = page_y / page_height`; target canvas position = normalized * screenshot CSS display dimensions. Responsive veya dinamik DOM için kusursuz eşleşme iddia etme.
- Canvas radial kernel + renk paleti (blue/green/yellow/red), yoğunluk normalizasyonu ve alpha compositing; opacity/radius ayarı, legend, zoom mümkünse. Device pixel ratio ile net çizim; canvas üzerinde kullanıcı koordinatlarına göre ölçekleme; screenshot üstüne doğru hizalama. Mouse heatmap örneklenmiş hareket yoğunluğu; dikkat/gaze ölçümü değildir.
- Scroll heatmap: her page_view'ın maksimum görülmüş yüzdesinden 0..100 bin'lerde survival curve hesapla (`max_scroll_percent >= threshold` / ölçüm bulunan page_views). Gözlem sayısını göster, ölçülmeyenleri denominator'a dahil etme. Event sayısından scroll yüzdesi uydurma. Page görüntüleme metrikleriyle karıştırma.
- Rage heatmap yalnız rage episode merkezleri; normal click'i tekrar rage olarak sayma. Tooltip/table en yoğun sayfa/bölge ve count.

### 8.2 Screenshot / layout

MVP: kullanıcı tarafından hazırlanmış, izinli, hassas bilgi içermeyen tam sayfa screenshot dosyaları. En az bir NAC ve bir CaseMarket sayfası için sample snapshot. Asset metadata: project_id, normalized page path, viewport_width/height, page_width/height, capture time, layout label/version. Dosya türü ve byte limit; güvenli generated filename, path traversal engeli, SVG/script/HTML upload kabul etme; raw private storage veya kontrollü serve. Screenshot yoksa grid üzerinde heatmap göster ve `No screenshot` uyarısı ver. Third-party siteyi iframe'e almaya güvenme (CSP/X-Frame-Options); otomatik Playwright capture gerekiyorsa yalnız izinli localhost allowlist, network/URL sınırları ve explicit user approval. Oturum replay/DOM snapshot değildir.

## 9. Gerçek test senaryoları — NAC Bilişim ve CaseMarket

Repository dışındaki proje yolları bilinmiyor. Önce izinli konumları belirle; otomatik dış repo taraması/üzerine yazma yapma. Kaynaklarına erişim yoksa `docs/INTEGRATION.md` içinde her iki framework için eksiksiz, kopyalanabilir entegrasyon ver. Gerçek site değişiklikleri kullanıcı izniyle. Önce OmniFlow repo içinde küçük standalone test site oluştur; aynı origin testleri için ayrı açıkça tanımlı demo project veya mevcut test origin'i, port çakışmasını kontrol et. Sonra gerçek siteler.

**NAC Bilişim (Next.js):** public asset veya `next/script` ile SDK; app router/pages router hangisi kullanılıyor doğrula. `start` yalnız client ve izinli testte, duplicate init yok. Ürün sayfası, sayfa geçişi, CTA, scroll ve rage click senaryosu. Full refresh ve SPA testleri.

**CaseMarket (React/Vite + FastAPI):** public SDK ve React lifecycle uyumlu entegrasyon; StrictMode çift init testi. Ürün görüntüleme, cart, checkout geçişleri; checkout/kişisel alanlarda otomatik coordinate tracking kapalı. Explicit safe conversion goal varsa test. Mevcut ödeme/iş mantığına dokunma. CaseMarket gerçek backend portunu kontrol et, OmniFlow 8001/5174 ile çakıştırma.

**Demo senaryosu:**

1. NAC'da izinli test başlat, 2 sayfa gez, normal click, scroll, pointer hareketi ve aynı alana 3 hızlı click yap. Dashboard'da sadece NAC kayıtlarının artmasını göster.
2. CaseMarket'te ayrı SDK key ile aynı hareketleri yap. Proje değiştirince farklı verileri göster. Açıkça işaretlenmiş conversion testini varsa çalıştır.
3. Heatmap'te sayfa + cihaz/layout seç, click/mouse/scroll/rage türleri arasında geçiş yap; screenshot ve bilinen tıklama konumu ile overlay doğrula.
4. Realtime son 30 dakika kartını ve dönem karşılaştırmasını göster. Boş aralıkta sıfır/empty state gör.
5. Aynı event_id aynı body ile tekrar gönder; duplicate. Aynı ID farklı veri → 409. Yanlış origin/key → 403. Projeler arası visitor/session/page_view ID denemesi → 409 veya tanımlı güvenli hata, veri değişmemeli.

## 10. Güvenlik, gizlilik ve SaaS sınırları

- Sadece izinli yerel test trafiği; gerçek kullanıcılara onaysız izleme veya production deploy yok. SDK consent opt-in, stop/opt-out, sensitive page exclusions. Kullanıcının KVKK/GDPR yükümlülüklerine ilişkin hukuki uyumluluk iddia etme; production öncesi ayrı değerlendirme gerekli.
- Şifre, form değerleri, tuş kayıtları, sayfa DOM içeriği, chat metni, tam URL query/hash, kişisel kimlikler, IP saklama, fingerprinting yok. Reverse proxy/access logs'un IP ve header davranışını incele; geliştirici loglarında PII ve secrets olmamalı. Screenshot yalnız güvenli test sayfası.
- Tracking key public, Origin kontrolü ve CORS kimlik doğrulama değildir. Ingestion için origin+key+ownership+payload validation ve makul rate/size limits. Admin ve analytics API'leri tracking key ile authorize etme. Yerel MVP dış dünyaya açılmasın: host bind 127.0.0.1; Vite localhost; DB public expose etme.
- Yerel admin API auth kapsamı: mümkünse env ile ayarlanabilen ayrı dev-only admin token veya mevcut auth mekanizması; token'ı frontend source/bundle'a koyma. Vite proxy server-side ekleme ya da explicit admin session gibi güvenli yaklaşımı seç; localhost sınırını koru. Auth eksikse `local-only / no multi-tenant authentication` uyarısını README'ye yaz ve SaaS-ready diye pazarlama. Project-level filtering gerçek tenant auth yerine geçmez.
- Production P2+: gerçek authentication/RBAC, tenant ownership enforcement, audit, retention/deletion, HTTPS, shared rate limiting, monitoring, backup/restore, consent compliance, CSP ve deployment. Ödeme, billing, kullanıcı hesabı, Session Replay ve AI şart değil.
- Yeni retention işi gerekiyorsa destructive default job oluşturma; önce policy ve dry-run, kullanıcı onayı. Test fixture cleanup yalnız kendi test verisi/izole DB.

## 11. Uygulama sırası ve teslim kapıları

Takvimden çok çalışan dikey özelliklere göre ilerle. Mevcut 15 iş günlük hedefi gözet, kalan zaman doğrulanmadığı için bitiş tarihi uydurma. P0 bitmeden P2'ye geçme.

### Faz A — P0: Audit, regression ve SDK (çekirdek veri akışı)

- [ ] Repo audit, health, migration, mevcut iki project kaydı; gap ve plan dosyaları.
- [ ] Tek event page_view/click + duplicate, origin/key, ownership, rollback regression testleri.
- [ ] Schema/service: mouse_move, scroll, rage_click; gerekirse yeni migration; batch ingest.
- [ ] SDK: consent, visitor/session, SPA, click/mouse/scroll/rage, bounded batch queue.
- [ ] Standalone demo sayfası + tarayıcı/SDK testleri; doğru DB kayıtları.

### Faz B — P0: Read API ve GA tarzı dashboard

- [ ] Overview, realtime, pages/events, behavior, heatmap read API; date/project filters, SQL aggregation.
- [ ] React/Vite 5174; header, sidebar, overview, KPI trend/period comparison, realtime, pages/events, project selector, Projects/SDK views.
- [ ] Veri yok/hata/loading; yalnız gerçek API verileri; responsiveness ve accessibility.

### Faz C — P0: Heatmaps ve Rage Click demo

- [ ] Page/layout/viewport filter + click/mouse/scroll/rage aggregate.
- [ ] Canvas rendering ve screenshot uyumu; fixture/manuel yükleme güvenliği.
- [ ] Rage count, affected sessions, top paths; 2 proje demo/izolasyon testleri.
- [ ] P0 uçtan uca kabul testi ve çalıştırma kılavuzu. Bu noktada gösterilebilir MVP.

### Faz D — P1: Gelişmiş analytics

- [ ] Engagement/active time ve device, acquisition/referrer/UTM, landing page report.
- [ ] User Journey, explicit conversion goals, Funnel; CaseMarket/NAC uyumlu.
- [ ] CSV export, date/filter parity, rapor doğruluğu ve performans testleri.
- [ ] Gerçek projelerde izinli entegrasyon (erişim yoksa rehber ve bağımsız demo).

### Faz E — P2 / zaman kalırsa

- [ ] Dead Click candidate ve pointer dwell; güvenilir değilse plan olarak bırak.
- [ ] Custom report preferences / explorations, saved reports, controlled sharing.
- [ ] Search Console/SEO entegrasyonu, gerçek revenue, Session Replay, production auth/RBAC ve SaaS deployment ayrı plan. P0/P1 için bunlara bağımlılık yaratma.

## 12. Testler ve kabul kriterleri

Otomatik testleri mümkün olduğunca repository içinde tut. Mevcut test framework'ü kullan; yoksa pytest ve SDK için Node test runner veya uygun mevcut JS test framework'ü. Test DB ayrı; mevcut NAC/CaseMarket kayıtlarını silme. E2E için Playwright mevcutsa kullan; yoksa kurulum gereksinimini belge ve manuel browser senaryosunu çalıştır/raporla. Test çalışmadıysa `not run` ve gerekçe.

| Alan | Kabul kriteri |
|---|---|
| API startup | Health ve DB health 200; OpenAPI'de router bir kez, duplicate operation warning yok |
| Migration | `alembic current` head, uygun `alembic check`; upgrade test DB'de başarılı |
| Schema | `page_path` validator doğru string döndürür; `page_view_id` tutarlı; bozuk body 422 |
| Ingest | Page view + click + yeni event tipleri DB'de doğru ilişkiyle; transaction atomic |
| Duplicate | Aynı body/event ID 200 duplicate, DB count artmaz; değişmiş payload 409 |
| Isolation | Wrong origin/key/inactive 403; cross-project IDs reddedilir; analytics başka proje verisi göstermez |
| SDK consent | Onay öncesi network/storage tracking yok; stop sonrası yeni event yok |
| SDK session | Reload ve SPA, 30 dk idle, duplicate init, storage fallback testleri |
| Rage | 3 yakın hızlı click 1 episode; uzak/yavaş 0; 5 click tek episode; navigation reset |
| Queue | Batch limit, retry aynı IDs, invalid payload bounded handling, no infinite retry |
| Analytics | Bilinen fixture ile visitor/session/page/event sayıları elle hesaplanabilir ve doğru; previous=0 null; empty range, timezone, filters |
| Realtime | 30 dk sınırı, distinct visitor count, polling/cleanup; stale response yok |
| Heatmap | Bilinen x/y doğru konum; viewport/layout filtreleri; scroll survival ve sample size doğru; screenshot yokken fallback |
| Dashboard | npm build başarılı; gerçek API verisi; proje değişimi, date filter, chart, navigation, boş/hata/loader state |
| Privacy | İzinli test dışında network yok; form/input/ignored route içeriği ve query/hash kaydedilmez |
| Performance | SDK mouse sample ≤4 Hz; bounded queue/response; analytics N+1 yok; gerçek ölçüm varsa raporla, uydurma throughput yok |
| Docs | Yeni geliştirici README ile ayağa kaldırabilir; entegrasyon, ERD, algoritmalar, sınırlamalar ve demo planı güncel |

Örnek yerel doğrulama komutları (gerçek repo'ya göre ayarla; kullanıcının Docker için sudo ihtiyacı vardı):

```bash
cd ~/STAJ/webTracker
sudo docker compose ps
curl -i http://localhost:8001/health
curl -i http://localhost:8001/health/db
sudo docker compose exec backend alembic current
sudo docker compose exec backend alembic check
# pytest ve test DB kurulumu tamamlandıktan sonra:
# sudo docker compose exec backend pytest -q
node --check tracker/src/tracker.js
cd frontend
npm run build
# npm run test (script varsa)
# npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Terminal komutlarının çıktısını özetle. Import testi tek başına DB veya browser entegrasyonu kanıtı değildir. Testlerin önceki kayıtları kirletmediğinden emin ol. Dış repo/test ortamı erişimi yoksa bunu final raporda açıkça belirt.

## 13. Okul sunumu ve öğrenme çıktıları (zorunlu)

`docs/TECHNICAL_GUIDE_TR.md` oluştur. Öğrencinin kodu ve mimariyi anlayıp hocasına anlatabileceği düzeyde, gerçek implementation'a uygun Türkçe açıklamalar içersin. Şunları mutlaka kapsa:

1. Problem ve amaç: sayfa ziyaretlerini ve davranışlarını ölçerek UX/iş kararlarını desteklemek; GA/Clarity alternatifi MVP, birebir klon değil.
2. Neden FastAPI, SQLAlchemy, PostgreSQL/JSONB, Alembic, React, Canvas, Docker seçildi? Artıları ve trade-off'lar.
3. Browser event → SDK queue → HTTP/JSON → Pydantic → service transaction → DB → SQL aggregate → React grafik akışı. Bir gerçek test click'ini payload'dan heatmap noktasına kadar adım adım izle. Dosya/fonksiyon referansları ver.
4. ER diagram, UUID ve visitor/session/page_view/event cardinality, project filtering, unique constraints, transaction/rollback, idempotency ve concurrency.
5. REST, CORS/Origin ve auth arasındaki fark; tracking key neden secret değil; local-only sınırı.
6. SPA navigation, localStorage/sessionStorage, 30 dk inactivity, batching, throttling, retry, consent ve gizlilik kararları.
7. Rage Click algoritması: zaman/mesafe hesabı, episode mantığı, örnekler ve false positive; scroll survival; Canvas koordinat ölçeği ve layout sınırlaması.
8. Analytics formülleri: distinct visitors/sessions, page views, active time, realtime, conversion, dönem karşılaştırması, sample/no-data. GA4 ile birebir aynı metrik tanımı iddia etme.
9. Test senaryoları ve hata geçmişi (404/422/500), nasıl debug edildi; hangi test gerçekten çalıştı.
10. Uygulanmış özellikler, eksikler, gelecekte production/SaaS için gerekenler; proje sırasında Codex yardımıyla yapılan geliştirmeler açık ve doğru anlatılabilir olsun. Öğrenciye kodu inceleyip anlatabilmesi için kısa çalışma soruları ver.

`docs/DEMO_SCRIPT_TR.md`: 5–8 dakikalık canlı sunum planı. Problem/mimari, iki proje seçimi, browser hareketleri, realtime, heatmap, rage click ve SQL/terminal doğrulaması. Gerçek siteler erişilemiyorsa standalone demo alternatifi; sahte veri gerçek diye sunulmasın.

`docs/INTEGRATION.md`: Next.js ve React için tam kopyalanabilir entegrasyon örnekleri, dosya yolları (bilinen/varsayılan ayrımı), start/stop/consent, project key edinme, portlar, debugging, uninstall. Kaynak kod güncellendiğinde dağıtılan SDK'nın nasıl güncelleneceği.

`README.md`: tek giriş noktası; prerequisites, `.env.example`, compose, migrations, frontend ve tracker build/start, demo/test komutları, API route özeti, security/local-only sınırı. `docs/IMPLEMENTATION_REPORT.md`: her faz için changed files, commands/tests/pass/fail/not run, ölçüm ve kalan işler. Bu brif ile çelişen teknik kararlar gerekçeli kaydedilsin.

## 14. Codex final yanıtında istenen format

Türkçe ve gerçek değişiklikleri referans alarak raporla:

- Mevcut durum tespiti ve başlangıçta bulunan eksikler.
- Tamamlanan özellikler (P0/P1/P2) ve kanıtları.
- Değiştirilen/oluşturulan dosyaların tam repository yolları ve her birinin görevi.
- Çalıştırılan komutlar, test sonuçları, başarısız/çalıştırılamayan testler, nedenleri.
- Uygulamayı nasıl başlatacağım: OmniFlow backend, dashboard, demo site, NAC/CaseMarket entegrasyonu için net komutlar.
- Hocama anlatacağım 5–10 temel teknik nokta ve güncel docs yolları.
- Kalan işler, riskler, kapsam dışı özellikler, gerçek site erişim eksikleri, yapılan varsayımlar. İşlev yoksa tamamlandı diye yazma.

**Definition of Done (P0):** yerelde açılan gerçek OmniFlow dashboard, çalışan veri toplama SDK'sı, iki proje arasında doğru veri ayrımı, gerçek page_view/click/mouse/scroll/rage kayıtları, filtreli analytics, realtime ve dört heatmap türü, DB ve browser testleri, kurulum/teknik eğitim dokümanları. NAC/CaseMarket gerçek repo erişimi yoksa testin eksik kaldığını açıkça işaretle; standalone fixture ile core akışı doğrula.

**Şimdi başla:** Önce repository audit ve mevcut testleri çalıştır; ardından Faz A, B, C'yi sırasıyla uygula. Çalışan çekirdek MVP'yi doğruladıktan sonra zaman ve ortam uygunsa Faz D'ye geç. Yeni bir plan verip bekleme; güvenli ve doğrulanabilir kod değişiklikleri yap. Mevcut çalışan backend'i ve test verilerini koru.
