# OmniFlow mevcut durum

- FastAPI ve PostgreSQL çalışıyor. `/health/db` bağlantıyı doğruladı. Proje API'sinde ayrı origin'lere sahip aktif NAC Bilisim ve CaseMarket kayıtları var.
- İlk Alembic revision beş takip tablosunu tanımlıyor. Click-first ingest, origin kontrolü, sahiplik ve event kimliği mevcut. Atomik batch ve ilişki regresyonları eksik.
- SDK temel oturum, SPA ve tıklama takibi yapıyor. Açık onay, sınırlı kuyruk, scroll, mouse ve rage ölçümü eksik.
- Click schema regresyon fixture'ı zorunlu ölçüleri göndermediği için başlangıçta hata verdi.
- Dashboard, analitik okuma API'si, heatmap ve geliştirici dokümanları yok.
