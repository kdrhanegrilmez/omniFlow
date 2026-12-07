# 6–7 dakikalık OmniFlow sunumu

Hazırlıkta backend ve dashboard’u aç. NAC ve CaseMarket kaynaklarına erişimin ve entegrasyon iznin varsa iki sitede de Tracking SDK’yı kur. Standalone seçenek için dashboard origin’iyle eşleşen **Demo A** ve **Demo B** projelerini oluştur. Demo A’ya etkileşim üret, Demo B’yi karşılaştırma için boş bırak veya ayrı bir rota kullan. Ekran görüntüsü kullanacaksan demo sayfasının seçili viewport’taki tam sayfa PNG’sini hazırla.

| Süre | Ekranda göster |
| --- | --- |
| 0:00–0:45 | Yaşayan site trafiği ve sayfa içi davranışın aynı proje seçici üzerinden raporlanabildiğini anlat. |
| 0:45–1:30 | Teknik rehberdeki ERD’yi aç. SDK → FastAPI → PostgreSQL → React/Canvas yolunu göster. |
| 1:30–2:45 | Demo A’yı seç, açık onay ver, pointer’ı hareket ettir, kaydır ve hedefe üç kez hızlı tıkla. SPA route değiştirip geri dön. |
| 2:45–3:40 | Realtime, dönem karşılaştırması, Top pages ve Pages & events raporlarını göster. Realtime’ın 30 dakikayı ölçtüğünü belirt. |
| 3:40–4:50 | Heatmaps içinde layout seç, Click, Mouse, Scroll ve Rage arasında geç. Varsa PNG’yi seç ve bilinen tıklama konumunu göster. |
| 4:50–5:40 | Rage clicks raporunda episode ve affected sessions arasındaki farkı anlat. Demo B’ye geçip diğer projenin olaylarının karışmadığını göster. |
| 5:40–6:30 | Aşağıdaki read-only sorguyla satırları ve ilişkiyi doğrula. Testte aynı UUID’nin duplicate, çatışmanın rollback olduğunu göster. |

```bash
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
SELECT p.name, e.event_type, count(*)
FROM projects p
JOIN visitors v ON v.project_id = p.id
JOIN sessions s ON s.visitor_id = v.id
JOIN page_views pv ON pv.session_id = s.id
JOIN events e ON e.page_view_id = pv.id
WHERE e.received_at >= NOW() - INTERVAL '30 minutes'
GROUP BY p.name, e.event_type
ORDER BY p.name, e.event_type;
```

Sunumda standalone demo olaylarını test trafiği olarak tanıt. Gerçek sitelerde güncel olay yoksa demo projelerini kullan.
