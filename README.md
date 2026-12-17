# OmniFlow

Web siteleri için Türkçe analitik ve davranış paneli. Trafik, edinim, etkileşim, cihaz, sayfa, olay, yolculuk, dönüşüm hunisi ve dört ısı haritası raporu PostgreSQL’deki proje verisiyle çalışır.

## Başlatma

Gerekenler Docker Compose, Node.js 20.19+ veya 22.12+ ve npm. Komutları repository kökünden çalıştır.

```bash
test -f .env || cp .env.example .env
docker compose up -d --build
docker compose exec backend alembic upgrade head
(cd backend && python3 -m app.setup_token)
curl -fsS http://127.0.0.1:8001/health/db
npm --prefix frontend ci
npm --prefix frontend run dev
```

Docker soketi için sudo kullanan makinelerde Docker komutlarını `sudo` ile çalıştır. Oluşturduğun `.env` dosyasını ve mevcut PostgreSQL volume’unu koru.

| Servis | Yerel adres |
| --- | --- |
| Dashboard | http://127.0.0.1:5174 |
| FastAPI ve Swagger | http://localhost:8001/docs |
| SDK | http://127.0.0.1:5174/omniflow.js |
| Standalone test sayfası | http://127.0.0.1:5174/demo.html |
| PostgreSQL | 127.0.0.1:5434 (Compose içinde db:5432) |

İlk açılışta [backend/.omniflow-setup](backend/.omniflow-setup) dosyasındaki kodla `admin` hesabını kur ve kendi parolanı belirle. Kurulum kodu üretmek için yerel Python 3 yeterlidir.

**Kullanıcılar** ekranı yalnız yöneticiye görünür. Yönetici proje sahibi hesabı açar, bir veya daha fazla proje atar, erişimi kapatır ya da geçici parola belirler. Proje sahibi ilk girişte parolasını değiştirir. Atandığı projelerin raporlarını, takip kurulumunu ve proje ayarlarını görür. Yönetici bütün projeleri görebilir ve yönetebilir.

Yeni bir siteyi **Projeler** ekranında yerel geliştirme adresiyle ekle (örneğin `http://localhost:3000`). Aynı porttaki `localhost` ve `127.0.0.1` otomatik olarak eşdeğer sayılır. Site başka bir portta da açılıyorsa onu **Ek adresler** alanına yaz. Yerel projelerde ısı haritası ve canlı izleme için sayfa önizlemesi varsayılan olarak açıktır. Proje ayarlarından kapatılabilir.

Ardından **Takip kurulumu** ekranında sitenin yapısını (HTML, Next.js, React/Vite) seç ve gösterilen dosyaları sitenin kaynak koduna ekle. Kurulum tek bir script etiketidir. SDK `data-tracking-key` niteliğini görünce kendiliğinden başlar. Olaylar panelin `/api` proxy’si üzerinden backend’e gider. Aynı ekrandaki **Bağlantı durumu** kartı son olayın ne zaman geldiğini üç saniyede bir gösterir. Veri gelmiyorsa kontrol listesi orada görünür.

NAC Bilişim (`../nacProje`, Next.js) bu yolla bağlıdır: `src/app/OmniFlowAnalytics.jsx` ve `.env.local` içindeki `NEXT_PUBLIC_OMNIFLOW_SDK_URL` ile `NEXT_PUBLIC_OMNIFLOW_TRACKING_KEY`. İki ayrı tarayıcı veya tarayıcı profiliyle siteye girip tıklayın. Dashboard’da ilgili projeyi seçip **Canlı izleme** ve **Isı haritaları** ekranlarına bakın. Önizleme için panelin açtığı sayfalar ziyaretçi veya olay üretmez. Panel ve site geliştirme sunucusu açık olmadan yeni veri ve sayfa önizlemesi gelmez.

Bağımsız demo için **Projeler** ekranında **Yerel demo adresini kullan** seçeneğiyle bir proje aç. Demo sayfasında projeyi seçip **Enable tracking** ile test olaylarını başlat.

Isı haritası açık sekmede üç saniyede bir güncellenir. Otomatik sayfa önizlemesi proje ayarındaki önizleme seçeneğiyle açılır. `OMNIFLOW_PREVIEW_ORIGINS` sunucu tarafında ek bir izin listesi olarak kalır. Önizlemesi kapalı projelerde sayfa görüntüsü yükleyerek haritayı üstüne çizebilirsin. Önizleme için yerel Chrome gerekir. Varsayılan binary yolu `/usr/bin/google-chrome`, farklı kurulumlar için `OMNIFLOW_CHROME_BIN` ayarlanabilir.

**Canlı izleme** otomatik güncellenen etkinlik akışını, gerçek sayfa önizlemesini ve seçilen tıklamanın konum işaretini gösterir. Ziyaretçi kimliğini seçerek bir tarayıcının olaylarını filtrele. Akışta kısaltılmış kimlik gösterilir, seçim yaptığında tam UUID’yi kopyalayabilirsin. CaseMarket açık ürün kataloğu için yeni olaylar `/products/<id>` adresini korur. Daha önce depolanan `/products/:id` kayıtları genelleştirilmiş kalır.

Kayıtlı sayfa artık açılmıyorsa önizleme site ana sayfasını gösterir. Bu durumda eski tıklamanın konumu olay ayrıntısında ve ısı haritası ölçüm tablosunda kalır.

`npm --prefix frontend run build` dashboard’u, demo sayfasını ve `frontend/dist/omniflow.js` dağıtım dosyasını üretir. `npm --prefix frontend run preview` ile aynı yerel proxy üzerinden derlenmiş sürümü açabilirsin.

## API

| Yöntem ve yol | İçerik |
| --- | --- |
| `GET /health`, `GET /health/db` | Uygulama ve DB sağlığı |
| `/api/auth/{setup,login,logout,me,password}` | İlk yönetici kurulumu, giriş, çıkış, profil ve parola |
| `GET/POST /api/accounts`, `PATCH /api/accounts/{account_id}` | Yöneticiye özel proje sahibi ve erişim yönetimi |
| `GET/POST /api/projects`, `GET/PATCH /api/projects/{project_id}` | Proje listesi, oluşturma ve güncelleme (ek adresler, önizleme izni) |
| `GET /api/projects/{project_id}/status` | Bağlantı durumu: son olay ve son 5 dakikadaki olay/ziyaretçi sayısı |
| `POST /api/track/events`, `POST /api/track/batch` | Tek olay ve atomik batch |
| `GET /api/analytics/{project_id}/{report}` | overview, realtime, pages, events, behavior, audience, devices, engagement, acquisition, landing-pages, journeys, funnels, monitoring |
| `GET /api/analytics/{project_id}/monitoring/visitors` | Proje ve tarih kapsamındaki anonim tarayıcı kimlikleri |
| `GET /api/analytics/{project_id}/export` | Tarih, proje, path, cihaz ve event türü filtreli event CSV’si, en fazla 1.000 satır |
| `GET /api/heatmaps/{project_id}/pages`, `GET /api/heatmaps/{project_id}/data` | Sayfa/layout seçenekleri ve filtreli heatmap |

Tarihli raporlar timezone-aware ISO 8601 `from` ve `to` alır. `from` dahil, `to` hariçtir. İsteğe bağlı `timezone`, `page_path` ve `device` filtreleri rapor sorgusuna uygulanır. Realtime, tarih filtresinden bağımsız olarak son 30 dakikayı ölçer.

## Testler

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
(cd backend && ../.venv/bin/python -m unittest discover -s tests)
node --check tracker/src/tracker.js
npm --prefix frontend run build
```

Gerçek PostgreSQL ve Chrome kabul testleri için [izole test komutlarına](docs/IMPLEMENTATION_REPORT.md) bak. `OMNIFLOW_TEST_ORIGIN` değişkeni test projelerinin ekleneceği geçici dashboard adresini belirtir.

`frontend/test/acceptance.test.js` ürünün genel kabul testlerini ve kendi başlattığı bağımsız örnek siteleri içerir. `frontend/test/local-sites.test.js` NAC Bilişim ve CaseMarket’in isteğe bağlı entegrasyon testidir.

## Ücretli hizmete geçiş

Yerel sürümde müşteri erişimi proje atamayla, site kurulumu proje anahtarıyla çalışır. Ticari yayın öncesinde müşteri çalışma alanı ve abonelik ilişkisini, plan limitlerini, ödeme yönetimini ve ödeme durumuna göre sunucu tarafındaki yetkileri eklemek gerekir. Ardından ortak HTTPS panel ve SDK adresleri, yedekleme, izleme ve ölçülmüş trafik kapasitesiyle pilot yayına geçilir.

## Yerel erişim ve veri

Compose portları loopback’e bağlı. Parolalar ayrı salt ile scrypt kullanılarak saklanır. Oturum anahtarı HttpOnly çerezde, özeti PostgreSQL’de tutulur. Rapor rotaları proje üyeliğini sunucuda kontrol eder. Tracking key yalnız olay gönderiminde kullanılır. HTTPS ortamında `OMNIFLOW_DASHBOARD_ORIGIN` değerini panel adresiyle eşleştir ve `OMNIFLOW_SECURE_COOKIES=1` ayarla. Yönetim değişikliği denetim kaydı, e-posta ile parola kurtarma ve production dağıtımı ayrı işlerdir.

SDK, açık onaydan sonra proje başına rastgele tarayıcı ve oturum kimlikleri yazar. URL query/hash, form değerleri, DOM metni ve tuş girişlerini toplamaz. Görünürlüğe ve son kullanıcı etkileşimine göre aktif süre tahmin eder. Kuyruk bellektedir ve kapanıştaki iletim best effort’tur. `stop()` yeni takibi durdurur ve bekleyen kuyruğu temizler. Önceden alınmış olaylar DB’de kalır.

- [Next.js ve React entegrasyonu](docs/INTEGRATION.md)
- [Teknik rehber ve ERD](docs/TECHNICAL_GUIDE_TR.md)
- [Canlı sunum planı](docs/DEMO_SCRIPT_TR.md)
- [Test sonuçları ve değişen dosyalar](docs/IMPLEMENTATION_REPORT.md)
