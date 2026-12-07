# OmniFlow teknik rehberi

## Amaç ve araçlar

OmniFlow, hangi sayfaların kullanıldığını ve sayfada hangi bölgelerin etkileşim aldığını ölçer. Ziyaretçi, sayfa ve trafik raporlarını aynı çalışma alanında davranış sinyalleriyle gösterir.

FastAPI ve Pydantic, HTTP sözleşmesini ve event türüne bağlı doğrulamayı birlikte sağlar. SQLAlchemy’nin senkron session’ı transaction’ı görünür tutar. PostgreSQL’in ilişkisel anahtarları sahipliği temsil eder, JSONB ise farklı event türlerinin farklı alanlar taşımasını sağlar. JSONB sorgularında ölçü ve tip kontrolü önemlidir. Alembic şema geçmişini tutar. Docker Compose aynı yerel portlarla tekrar çalıştırmayı kolaylaştırır. React filtre ve ekran durumunu yönetir, Recharts zaman serilerini, Canvas ise çok sayıda ısı haritası noktasını çizer.

## Model

```mermaid
erDiagram
  PROJECTS ||--o{ VISITORS : scopes
  VISITORS ||--o{ SESSIONS : starts
  SESSIONS ||--o{ PAGE_VIEWS : contains
  PAGE_VIEWS ||--o{ EVENTS : records
```

Her UUID bir kaydı tanımlar. `projects.tracking_key` ayrıca benzersizdir. Ziyaretçi kimliği proje başına tarayıcı depolamasındadır, oturum kimliği sekmenin sessionStorage alanındadır. Sekmeler oturumları ayrı tutar. Depolama engellenirse SDK belleğe düşer. Olay yer değiştirse bile client aynı event ID ve timestamp’i retry eder.

`tracking_service.py` proje satırını kilitleyerek aynı proje içindeki yazımları sıraya koyar. `insert_if_missing` PostgreSQL `ON CONFLICT DO NOTHING` kullanır. Aynı event ID, aynı sahiplik ve payload ile duplicate, farklı payload ile 409 döner. `collect_batch` tek transaction’dır. Son olay çatışırsa daha önceki olaylar ve ilişkili özet güncellemeleri geri alınır.

## Bir tıklamanın tarayıcıdan Canvas’a yolu

1. `tracker/src/tracker.js` içindeki `handleClick` izinli, trusted pointer tıklamasını alır. `capturePosition` scroll ve sayfa boyutlarıyla document-space CSS px koordinatını hesaplar. `sendEvent` UUID ve UTC timestamp içeren zarfı kuyruğa koyar.
2. `flush`, en fazla 10 olayı `POST /api/track/batch` yoluna JSON olarak yollar. İlk gönderim yaklaşık iki saniyede veya kuyruk dolunca oluşur. Geçici hata olursa aynı UUID’ler en fazla dört denemeyle gönderilir. Çatışan/geçersiz batch için tek olay yolu sınırlı geri dönüş sağlar.
3. `tracking_boundary.py` origin, hız ve gövde boyutunu sınırlar. `api/tracking.py` ve `schemas/tracking.py` zarfı doğrular. `store_event` UUID ilişkilerini doğrular ve JSONB olayı yazar.
4. `heatmap_service.py`, `/fixture` yolunda 900 × 1200 CSS px belgeye kaydedilen `(180, 600)` tıklamasını yalnız eşleşen proje, tarih ve layout içinde sayar. 50 × 50 grid, koordinatı yaklaşık `(0.21, 0.51)` hücre merkezine dönüştürür. Bilinen koordinat API kabul testinde ölçülür.
5. `frontend/src/Heatmaps.jsx`, hücre merkezini Canvas genişliği/yüksekliğiyle çarpar. Karekök ağırlığıyla radial alpha ekler ve rengi mavi, yeşil, sarı, kırmızı ölçeğine çevirir. Uyumlu screenshot varsa katman üzerinde çizilir. Aynı boyuttaki iki farklı sayfa düzenini otomatik ayırt etmek mümkün olmayabilir.

## SDK ve ölçümler

- SPA yön değişiklikleri history wrapper ve popstate ile gözlenir. Yeni route veya 30 dakikalık etkinlik kesintisi yeni page view oluşturur. Onay yoksa network ve depolama çalışmaz. `stop()` listener, timer ve kuyruğu kapatır, devam eden fetch’i iptal etmeyi dener.
- Mouse en çok 4 Hz örneklenir. Scroll, `(scrollY + viewportHeight) / pageHeight × 100` değerini 0–100 aralığına sınırlar. Hareket sırasında anlamlı değişim ve son konum kaydedilir. Her seçili layout’ta önce page view başına en büyük ölçüm alınır, sonra eşiğe ulaşan sayfa görünümleri ölçülenler içindeki pay olarak hesaplanır.
- Rage için üç yakın tıklama bir saniye içinde ve ilk noktaya en fazla 30 CSS px mesafede olmalıdır. Örneğin 0, 250 ve 500 ms’de (650,920), (655,922), (648,925) bir episode üretir. Merkez bu üç noktanın ortalamasıdır. Aynı burst’te dördüncü ve beşinci tıklamalar yeni episode üretmez. Boşluk, uzak tıklama, viewport değişimi veya navigasyon seriyi sıfırlar. Sinyal, olası sürtünmeye işaret eder.
- Aktif zaman görünür sekme ve son pointer/scroll etkileşiminden sonraki 30 saniyelik pencereyle sınırlıdır. `performance.now()` kullanılır, gönderilen süre kümülatiftir. DB maksimumu korur. Ortalama yalnız engagement veya exit ölçümü bulunan view’ları içerir ve ölçülen lifetime süresini view başlangıcına yazar.
- Visitors ve Sessions, dönem içinde uygun event’i bulunan benzersiz kimliklerdir. Page views, `page_view` olayı olan ve başlangıcı dönem içinde kalan benzersiz view’ları sayar. Click-first satırları explicit page view ulaşana kadar view sayısına girmez. Realtime, `received_at` ile son 30 dakikada alınan benzersiz ziyaretçileri ve olay/dakikayı sayar.
- Dönem farkı `(current - previous) / previous × 100`. Önceki değer sıfırsa fark boş kalır. Günlük çizgi rapor timezone’una göre bölünür ve yok günleri sıfır doldurur. Rage oranı, episode içeren oturumların dönem oturumlarına oranıdır. Conversion oranı tanımlı bir hedefi tamamlayan uygun oturumların payıdır.
- `advanced_analytics.py`, dönem içinde uygun olan oturumun ilk explicit page view kaydından landing ve acquisition türetir. Giriş olayı tarih filtresinin öncesinde olabilir. Kaynak ve medium için önce güvenli UTM kullanılır, sonra referrer hostname’i sınıflandırılır. Tarih içindeki herhangi bir açık hedef, acquisition/landing tablosunda oturumu converted sayar.
- Journey dönem içindeki view’ları timestamp ve view UUID ile sıralar, reload ile aynı path’e dönüşü korur. Funnel önceki adımdan kesin olarak daha geç gerçekleşen ilk uygun event’i alır. Tekrarlar oturum sayısını şişirmez. Eşzamanlı timestamp’ler bir sonraki adım sayılmaz. CSV en fazla 1.000 filtreli event ve formül başlangıçlarına karşı kaçış içerir.

## Erişim sınırları

REST endpoint’i proje, olay ve rapor işlemlerini HTTP üzerinden sunar. Origin kontrolü kayıtlı web adresini doğrular. CORS tarayıcının hangi cross-origin yanıtlara erişebileceğini belirler. Tracking key tarayıcıya dağıtılan takip tanımlayıcısıdır.

Panel oturumunda scrypt parola özeti, HttpOnly cookie ve PostgreSQL’de özetlenmiş oturum anahtarı kullanılır. Yönetici tüm projeleri görür. Proje sahibi yalnız atanmış projelerde yetkili olur. Router, rapor sorgusundan önce bu üyeliği kontrol eder. Okuma sorgusu daha sonra `Event → PageView → Session → Visitor` ilişkisi ve `project_id` üzerinden sınırlandırılır. Production dağıtımında HTTPS, oturum izlemesi, erişim denetim kaydı ve retention süreçleri ayrıca yapılandırılmalı.

## Doğrulama ve çalışma soruları

- 404 araştırılırken Swagger rota kaydı ve proxy yolu, 422 araştırılırken `page_view_id` ve event boyutları, 500 araştırılırken validator dönüş değeri ve DB transaction’ı kontrol edildi. Başlangıçtaki click fixture’ına eksik boyutlar eklendi.
- `frontend/test/acceptance.test.js` gerçek veritabanında duplicate, rollback, origin, proje izolasyonu, bilinen heatmap noktası ve Chromium akışını doğrular. [Uygulama raporu](IMPLEMENTATION_REPORT.md)
- Neden iki tıklama aynı event ID’yi kullanırsa tek kayıt sayılır?
- Realtime kullanıcı sayısı ile ziyaretçi kimlikleri neden farklı zaman kolonlarıyla sorgulanır?
- Scroll heatmap’te payda neden tüm event’ler yerine ölçüm bulunan view’lardan oluşur?
- Aynı viewport ve sayfa boyutu neden screenshot eşleşmesinde tek başına yeterli olmayabilir?
