# ⏱️ Giden Evrak Miat Takipçisi (v1.0)

Bu Chrome eklentisi, giden evrakların karşı kişi veya kurum tarafından en son cevaplanma süresine (**Miat**) kaç **gün ve saat** kaldığını kullanıcının bilgisayarında canlı olarak takip etmesini sağlar.

## ✨ Özellikler

1. **Otomatik Liste Tarama:** Açık olan evrak tablosundan evrak no/sayı, konu ve miat tarihini otomatik yakalar.
2. **Canlı Gün ve Saat Geri Sayımı:** Her evrak için kalan süreyi (`X gün Y saat kaldı`, `Z saat kaldı`, `X gün Y saat gecikti`) canlı olarak günceller.
3. **Renk Kodlu Durum Takibi:**
   - 🔴 **Geciken:** Miat süresi dolmuş
   - 🟠 **Kritik (< 24 Saat):** Son gün
   - 🟡 **Yaklaşan (1–3 Gün):** Dikkat gerektirenler
   - 🟢 **Normal (> 3 Gün):** Süresi yeterli
   - ⚫ **Cevaplandı:** Kapatılmış evraklar
4. **Tek Pencerede Sonuçlar:** Araç çubuğundaki kum saati simgesine tıklandığında ilerleme ve Miatı en yakın ilk 5 evrak tek pencerede gösterilir.
5. **Geniş Ekran Yerel Panel (`dashboard.html`):** Arama, filtreleme, elle miat ekleme/güncelleme, "Cevaplandı" işaretleme ve Excel uyumlu **CSV dışa aktarma**.
6. **Masaüstü Bildirimleri & Rozet (Badge):** Kritik ve geciken evrak sayısını simge üzerinde gösterir.

## 🛠️ Kurulum

1. Depoyu **Code → Download ZIP** ile indirip bir klasöre çıkarın.
2. Google Chrome'u açın ve adres çubuğuna `chrome://extensions` yazın.
3. Sağ üstteki **Geliştirici modu** (Developer mode) anahtarını **AÇIK** konuma getirin.
4. **Paketlenmemiş öğe yükle** (Load unpacked) butonuna tıklayıp çıkardığınız klasörü seçin.
5. Sağ üstteki eklentiler menüsünden sabitleyin (Pin).

## 📋 Kullanım

1. Evrak takip sayfanızı açın.
2. Chrome araç çubuğundaki kum saati simgesine tıklayın.
3. **"⚡ Miatı Yaklaşanları Listele"** butonuna basın.
4. Geniş görünüm, arama ve CSV raporlama için **"📊 Yeni Sayfada Listele"** butonunu kullanın.
