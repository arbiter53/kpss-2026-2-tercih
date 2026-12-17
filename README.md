# KPSS-2026/2 Merkezi Atama Tercih Sistemi

ÖSYM KPSS-2026/2 tercih kılavuzu (Ortaöğretim Tablo-1, Ön Lisans Tablo-2, Lisans Tablo-3), nitelik kodları, başvurma özel şartları ve geçmiş merkezi atamaların (2026/1, 2025/2, 2025/1) en küçük/en büyük puanlarını bir araya getiren statik web uygulaması.

## Özellikler
- **Aday Profili & Otomatik Uygunluk:** Öğrenim düzeyi, mezuniyet programı/alan-dal, KPSS puanı, cinsiyet, sürücü belgesi eşdeğerliği, YDS seviyesi, sertifikalar ve yaş şartlarına göre filtreleme.
- **Nitelik & Özel Koşul Açıklamaları:** 2xxx, 3xxx, 4xxx, 6xxx ve 7xxx kodlarının tamamı ve kılavuzdaki 2.1–2.24 özel şart metinleri.
- **Geçmiş Taban Puan Karşılaştırması:** KPSS-2026/1, 2025/2 ve 2025/1 yerleştirme puanları ile puan farkı analizi.
- **30 Tercihlik Liste Yönetimi:** Sıralama, risk dağılımı, ÖSYM AİS kod kopyalama ve CSV dışa aktarma (`localStorage` kayıtlı).

## Yerelde Çalıştırma
```bash
./start.sh
```
veya:
```bash
python3 -m http.server 8765
```
Ardından tarayıcıda `http://localhost:8765/` adresini açın.

## GitHub Pages ile Yayınlama
1. Depoyu GitHub'a yükleyin (`main` dalı).
2. GitHub depo ayarlarından **Settings → Pages → Build and deployment** bölümünde **Source: Deploy from a branch**, **Branch: main / (root)** seçin.
