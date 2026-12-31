# ⏱️ Tarım Bakanlığı EBYS Giden Evrak Miat Takipçisi (v1.0)

`ebys-toplu-indirici` eklentisinden esinlenerek geliştirilen bu Chrome eklentisi; EBYS / Belgenet (`https://e-belge.tarim.gov.tr/*`) üzerinde gönderilen (giden) evrakların karşı kişi veya kurum tarafından en son cevaplanma süresine (**Miat**) kaç **gün ve saat** kaldığını kullanıcının bilgisayarında canlı olarak takip etmesini sağlar.

## ✨ Özellikler

1. **Otomatik Liste Tarama (PrimeFaces/Belgenet):** Açık olan EBYS tablosundan evrak no/sayı, konu, gönderilen kişi/kurum ve miat tarihini otomatik yakalar.
2. **Canlı Gün ve Saat Geri Sayımı:** Her evrak için kalan süreyi (`X gün Y saat kaldı`, `Z saat kaldı`, `X gün Y saat gecikti`) dakika başı günceller.
3. **Renk Kodlu Durum Takibi:**
   - 🔴 **Geciken:** Miat süresi dolmuş
   - 🟠 **Kritik (< 24 Saat):** Son gün
   - 🟡 **Yaklaşan (1–3 Gün):** Dikkat gerektirenler
   - 🟢 **Normal (> 3 Gün):** Süresi yeterli
   - ⚫ **Cevaplandı:** Kapatılmış evraklar
4. **Sürüklenebilir Sayfa İçi HUD & Satır İçi Rozetler:** EBYS ekranından çıkmadan takip ve tablo satırlarında anlık rozet gösterimi.
5. **Tam Ekran Yerel Kontrol Paneli (`dashboard.html`):** Arama, filtreleme, elle miat ekleme/güncelleme, "Cevaplandı" işaretleme ve Excel uyumlu **CSV dışa aktarma**.
6. **Masaüstü Bildirimleri & Rozet (Badge):** Kritik ve geciken evrak sayısını Chrome simgesinde gösterir ve 15 dakikada bir kontrol eder.

## 🛠️ Kurulum

1. Google Chrome'u açın ve adres çubuğuna `chrome://extensions` yazın.
2. Sağ üstteki **Geliştirici modu** (Developer mode) anahtarını **AÇIK** konuma getirin.
3. **Paketlenmemiş öğe yükle** (Load unpacked) butonuna tıklayın.
4. `ebys-miat-takip` klasörünü seçin.
5. Sağ üstteki eklentiler menüsünden sabitleyin (Pin).

## 📋 Kullanım

1. `https://e-belge.tarim.gov.tr/*` adresine giriş yapıp giden evrak listenizi açın.
2. Chrome araç çubuğundaki eklenti simgesine tıklayın ve **"Sayfada Paneli Aç"** butonuna basın.
3. **"Açık Listeyi Tara"** ile evrakları yakalayın veya **"+ Ekle"** ile evrak ve miat tarihini manuel kaydedin.
4. Geniş görünüm, arama ve CSV raporlama için **"Tüm Liste"** butonunu kullanın.
