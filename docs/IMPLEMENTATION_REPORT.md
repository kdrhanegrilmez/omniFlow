# OmniFlow uygulama raporu

## Genel site kurulumu

- Yönetici yeni bir projeye site adresini eklediğinde tarayıcı ön kontrolü etkin proje kaydından doğrulanır. Her olay ayrıca kendi projesinin adresi ve anahtarıyla eşleştirilir. Uygulama belirli müşteri adlarına veya test portlarına bağlı değildir.
- `frontend/test/acceptance.test.js` bağımsız siteleri geçici portlarda açarak gerçek SDK, proje izolasyonu ve tarayıcı raporlarını test eder. NAC Bilişim ve CaseMarket testleri `frontend/test/local-sites.test.js` altında isteğe bağlı çalışır.
- Önizleme siteleri operatör yapılandırmasında tanımlanır. Ölçüm ve heatmap koordinatları her kayıtlı projeye açıktır. Ticari yayın için çalışma alanı abonelikleri, plan limitleri, ödeme ve dağıtım işleri sonraki aşamadır.

## Ziyaretçi bazlı canlı izleme

- `frontend/src/Monitoring.jsx` olay akışını 2,5 saniyede bir günceller. Proje kapsamındaki tam tarayıcı kimliğiyle filtreleme, olay önizlemesi ve belge koordinatından çizilen işaret içerir.
- `backend/app/services/monitoring_service.py` mevcut event, visitor ve session tablolarını kullanır. Tıklamadan sonraki üç saniye içinde aynı oturumda farklı bir sayfa açılmışsa takip eden adresi gösterir. Ayrı bir şema değişikliği gerekmedi.
- CaseMarket SDK ayarı, açık katalogdaki yeni `/products/<id>` yollarını korur. Eski `/products/:id` kayıtlarının yolu genelleştirilmiş kalır.
- Dört schema testi, sekiz PostgreSQL/Chromium kabul testi ve frontend üretim derlemesi geçti. Chromium, gerçek CaseMarket ürün tıklamasının sonraki sayfa olarak görünmesini, ziyaretçi filtresini, site önizlemesini ve işaretin çizilmesini doğruladı.

## Canlı ısı haritası ve sayfa önizlemesi

- `frontend/src/Heatmaps.jsx` sayfa ve ölçüm verilerini görünür sekmede üç saniyede bir günceller. İlk etkileşim geldiğinde boş durum yerini ısı katmanına bırakır.
- `frontend/page-preview.js` kullanıcı için proje erişimini doğrular ve izinli yerel adresin ilgili sayfasını yalıtılmış Chromium bağlamında yakalar. Önizleme yalnız açık site içeriğini gösterir. Görüntü eşleşmediğinde ızgara veya manuel görüntü kullanılabilir.
- Chromium kabul testi NAC Bilişim ve CaseMarket sitelerinin görüntüsünü panelde doğruladı. İki sitede de yeni tıklama, dashboard sayfası yenilenmeden haritanın olay sayısını üçten dörde çıkardı.

## Türkçe panel ve çalışma alanı hesapları

- Yönetici ilk kurulum koduyla `admin` hesabının parolasını kendisi belirler. Proje sahibi hesaplarını yönetici oluşturur ve birden fazla proje atayabilir. Hesabı kapatma veya parola sıfırlama mevcut oturumları sonlandırır.
- `backend/app/api/accounts.py`, `backend/app/api/admin_access.py`, `backend/app/services/account_service.py`, `backend/app/models/account.py` ve `backend/app/schemas/account.py` giriş ve yetki akışını sağlar. `backend/alembic/versions/7b14c2b314a0_add_workspace_accounts.py` mevcut tablolara dokunmadan hesap, oturum ve proje üyeliği tablolarını ekler.
- `frontend/src/Account.jsx` giriş, ilk kurulum, parola değiştirme ve yönetim arayüzünü sağlar. Proje listesi ve tüm raporlar oturuma göre filtrelenir. CSV ve ısı haritası uçları aynı yetki kontrolünden geçer.
- Yerel NAC ve CaseMarket projelerine SDK bileşenleri eklendi. Bu iki geliştirme adresinde site açıldığında analitik kendiliğinden başlar. Otomatik başlatma bayrağı, endpoint ve public proje anahtarları her sitenin sürüm kontrolü dışındaki `.env.local` dosyasındadır.

## Teslim ve kararlar

Mevcut FastAPI ve PostgreSQL üzerinde çalışıldı. İlk migration geçmişi ve mevcut NAC Bilisim ile CaseMarket kayıtları korundu. Dashboard başta boştu. Kayıtlı iki proje ve veritabanı sağlığı okuma çağrılarıyla doğrulandı.

| Faz | Uygulanan |
| --- | --- |
| A | Tek olay ve atomik batch, origin/ownership/timestamp kontrolleri, duplicate/rollback, SDK onayı, oturum/SPA, mouse/scroll/rage ve güvenli kuyruk. |
| B | React/Vite paneli, proje yönetimi ve SDK kurulum akışı, tarih/cihaz filtreleri, Overview, Realtime ve Pages & events. |
| C | Click, Mouse, Scroll ve Rage heatmap’leri, viewport ve sayfa boyutu eşleştirmesi, tarayıcı içi PNG/JPEG/WebP katmanı, standalone demo ve rage raporu. |
| D | Aktif süre ve scroll raporu, Audience, Devices, Acquisition, Landing pages, Journey, iki tanımlı funnel, explicit conversion ve 1.000 satırla sınırlı filtreli event CSV’si. |
| E | Dead clicks menüde Planned. Özel raporlar, paylaşımlar, SEO entegrasyonu, replay ve production kimlik/yetki yönetimi kapsam dışında. |

Heatmap layout filtresi viewport ve sayfa boyutlarını birebir eşler. 50 × 50 normalize grid, en fazla 2.500 nokta döndürür. Scroll için eşiklerin paydası ölçülmüş benzersiz sayfa görünümleridir. Screenshot tarayıcı sekmesinde tutulur ve dosya boyutu, dosya türü ve sayfa oranı doğrulanır. Aynı boyutlardaki farklı tasarım sürümleri için ayrı snapshot kaydı bulunmuyor.

İlk sayfa referrer ve izinli kampanya alanları mevcut JSONB event payload’ında tanımlandı. Cihaz, sayfa boyutundan tahmin edilen oturum kovasıdır. Realtime 12 saniyede yenilenir ve gizli sekmede durur. Ingest hız sınırı process başına, yapılandırılmış origin başına 120 burst ve saniyede 10 yenilenen token kullanır.

## Dosyalar

| Repository yolu | Görevi |
| --- | --- |
| `backend/app/main.py` | Router, validation hata yanıtı ve tracking middleware kaydı. |
| `backend/app/api/tracking.py` | Tek olay ve batch HTTP sözleşmesi. |
| `backend/app/api/tracking_boundary.py` | Tracking’e özgü CORS, body ve hız sınırı. |
| `backend/app/api/admin_access.py` | İsteğe bağlı yerel yönetim header doğrulaması. |
| `backend/app/api/analytics.py` | Analitik sorgu filtreleri, rapor rotaları ve CSV. |
| `backend/app/api/heatmaps.py` | Heatmap filtreleri ve HTTP uçları. |
| `backend/app/schemas/tracking.py` | Geriye uyumlu zarf, tipe göre payload ve batch doğrulaması. |
| `backend/app/services/tracking_service.py` | Transaction, sahiplik ve monoton özet güncellemeleri. |
| `backend/app/services/analytics_service.py` | Temel raporlar, karşılaştırma, realtime ve cihaz agregasyonları. |
| `backend/app/services/advanced_analytics.py` | Acquisition, landing, engagement, journey ve funnel agregasyonları. |
| `backend/app/services/heatmap_service.py` | Boş sonuç, layout, yoğunluk grid’i ve scroll eşikleri. |
| `backend/tests/test_tracking_schema.py` | Page path, payload ve batch regresyonları. |
| `tracker/src/tracker.js` | Kaynak browser SDK. |
| `frontend/package.json`, `frontend/package-lock.json` | Frontend bağımlılık, build ve test komutları. |
| `frontend/vite.config.js` | Loopback server, API proxy, asset dağıtımı ve sayfa girişleri. |
| `frontend/index.html`, `frontend/src/main.jsx` | Dashboard başlangıcı. |
| `frontend/src/App.jsx`, `frontend/src/index.css` | Navigasyon, proje ve tarih seçimi, responsive görsel sistem. |
| `frontend/src/api.js`, `frontend/src/format.js`, `frontend/src/components.jsx` | Fetch/polling, tarih/sayı biçimi ve ortak bileşenler. |
| `frontend/src/Overview.jsx` | KPI, geçmiş dönem trendi ve realtime. |
| `frontend/src/Reports.jsx` | Ayrıntılı analitik tabloları ve CSV bağlantısı. |
| `frontend/src/Heatmaps.jsx` | Layout seçimi, Canvas ve screenshot. |
| `frontend/src/Projects.jsx` | Proje yönetimi ve SDK kurulumu. |
| `frontend/demo.html`, `frontend/src/demo.js` | Onaylı yerel trafik ve hedef fixture’ı. |
| `frontend/test/acceptance.test.js` | Geçici DB ve Chrome kabul testleri. |
| `.env.example`, `.gitignore` | İsteğe bağlı yerel yapılandırma ve build çıktılarını dışlama. |
| `README.md`, `docs/GAP_ANALYSIS.md`, `docs/IMPLEMENTATION_PLAN.md` | Başlatma, mevcut durum ve geliştirme sırası. |
| `docs/INTEGRATION.md`, `docs/TECHNICAL_GUIDE_TR.md`, `docs/DEMO_SCRIPT_TR.md`, `docs/IMPLEMENTATION_REPORT.md` | Entegrasyon, teknik eğitim, canlı sunum ve doğrulama kaydı. |

## Doğrulama

- Mevcut backend `/health` ve `/health/db` başarılı. NAC Bilisim Overview çağrısında mevcut DB’den 1 ziyaretçi, 1 oturum, 1 page view ve 1 click döndü.
- Ayrı PostgreSQL 16 örneğinde `alembic upgrade head`, `alembic current` ve `alembic check` başarılı. Revision `23adfba7b2c3` head ve model farkı yok.
- `python -m unittest discover -s tests` dört schema testi, `node --check tracker/src/tracker.js` ve `npm run build` başarılı.
- `npm test` dört kabul testi geçti. PostgreSQL testleri atomik rollback, eşzamanlı duplicate, proje ayrımı, DST gün sınırı, heatmap hücresi, dönüşüm sırası ve CSV filtrelerini doğruladı. Chromium testleri onay, SPA, dört heatmap, mobil menü, retry kimliği, hassas alanlar ve oturum yenilemeyi doğruladı.
- Üretim derlemesi ayrıca 769 px genişlikte Chromium’da mevcut NAC Bilisim ve CaseMarket proje listesiyle açıldı. KPI seçimi, SDK kurulum ekranı, SDK asset yanıtı ve yatay taşma kontrolü geçti.
- Chromium testinde ilk denemeler heatmap seçicisinin erişilebilir adı ve boş layout’un URL oluşturması nedeniyle hata verdi. İkisi düzeltildi. Browser testi dört heatmap türünü, gerçek demo ekran görüntüsü katmanını ve ikinci projedeki boş sonucu doğruladı.
- Compose süreç içi kontrolleri Docker soketi erişimi ve `sudo -n` parola isteği nedeniyle çalıştırılamadı. Şema ve ingest testleri yerel geçici PostgreSQL ile tamamlandı.
- Kullanıcı yönetimi migration’ı `7b14c2b314a0` hem yerel DB’ye hem izole PostgreSQL örneğine başarıyla uygulandı. Son `alembic check` model farkı göstermedi.
- Hesap ve yerel site testleriyle birlikte 7 kabul testi geçti. Chromium, iki sitenin kendi izin düğmesini kullanarak gerçek tıklama ve öfkeli tıklama üretti. Test olayları izole DB’ye yönlendirildi. CaseMarket ürün kataloğu için ayrı PostgreSQL servisi gerekir.

## İzole kabul testini tekrar çalıştırma

Ubuntu’da PostgreSQL 16 server binary’leri ve Chrome kurulu olmalı. Komutlar ayrı bir geçici cluster açar. Portlar doluysa ilgili komutlarda beraber değiştir.

```bash
OMNIFLOW_TEST_DIR="$(mktemp -d /tmp/omniflow-db.XXXXXX)"
OMNIFLOW_PG_BIN=/usr/lib/postgresql/16/bin
"$OMNIFLOW_PG_BIN/initdb" -D "$OMNIFLOW_TEST_DIR" -A trust --no-locale -E UTF8
"$OMNIFLOW_PG_BIN/pg_ctl" -D "$OMNIFLOW_TEST_DIR" -l "$OMNIFLOW_TEST_DIR/postgres.log" \
  -o "-p 55444 -h 127.0.0.1 -k $OMNIFLOW_TEST_DIR" -w start
```

Birinci terminalde repository kökünden:

```bash
cd backend
export POSTGRES_USER="$(id -un)" POSTGRES_PASSWORD='' POSTGRES_DB=postgres
export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=55444
export OMNIFLOW_SETUP_TOKEN=isolated-test-setup-not-live
../.venv/bin/alembic upgrade head
../.venv/bin/alembic check
../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8101
```

İkinci terminalde repository kökünden:

```bash
OMNIFLOW_API_URL=http://127.0.0.1:8101 npm --prefix frontend run dev -- --port 5184
```

Üçüncü terminalde:

```bash
OMNIFLOW_TEST_ORIGIN=http://127.0.0.1:5184 OMNIFLOW_TEST_SETUP_CODE=isolated-test-setup-not-live npm --prefix frontend test
```

`CHROME_BIN` ile Chrome binary’sini değiştirebilirsin. `OMNIFLOW_TEST_SCREENSHOT` ile isteğe bağlı bir dashboard görüntüsü kaydedebilirsin. Bitince test sunucularını kapat ve ilk terminalde `"$OMNIFLOW_PG_BIN/pg_ctl" -D "$OMNIFLOW_TEST_DIR" -w stop` çalıştır.

Yerel NAC ve CaseMarket entegrasyon testini de çalıştırmak için iki siteyi başlat ve test komutuna `OMNIFLOW_TEST_LOCAL_SITES=1` ekle. Otomatik önizleme için kök `.env` dosyasında `OMNIFLOW_PREVIEW_ORIGINS=http://localhost:3000,http://localhost:5173` ve `OMNIFLOW_PREVIEW_RESOURCES='http://localhost:5173|http://127.0.0.1:8000/api/catalog/'` ayarlarını kullan.
