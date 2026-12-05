# DonanımAvcısı: topluluk forumu

Teknoloji forumu görünümünde, **herkesin konu açabildiği** statik site. Derleme yok; GitHub Pages ile yayınlanır. Veriler Firebase (Auth + Firestore) üzerinde tutulur; yönetim paneli tarayıcıda çalışır.

Kurulum yapılmadan site **demo modunda** çalışır: tüm veriler o tarayıcının localStorage'ında tutulur, böylece her şey denenebilir ama başkaları göremez.

## Özellikler

- Forum: bölümler, konular, yanıtlar; Technopat tarzı mor–siyah tema
- Giriş: e-posta + şifre ile üyelik ya da **misafir** olarak yazma
- Konu açma, yanıtlama, alıntılama, arama
- Markdown içerik; DOMPurify ile XSS koruması
- Yönetim paneli: moderasyon, bölüm yönetimi, **sayfalar (Teknoloji)**, site ayarları, eski yazıları içe aktarma
- Yönetici yetkisi: Firestore'daki `admins/{uid}` belgesi

## Yayına alma (GitHub Pages)

1. GitHub'da **Public** bir depo oluştur (örn. `donanimavcisi`).
2. Klasördeki tüm dosyaları (`.nojekyll` dahil) depoya yükle.
3. **Settings → Pages** → Source: **Deploy from a branch** → branch **main**, klasör **/ (root)**.
4. Site bir iki dakika içinde `https://KULLANICI_ADIN.github.io/donanimavcisi/` adresinde açılır.

## Firebase kurulumu (çok kullanıcılı forum için)

Demo modu yalnızca tek tarayıcıda çalışır. Herkesin paylaşım yapabilmesi için Firebase gerekir (ücretsiz Spark planı yeterlidir):

1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project**.
2. **Build → Authentication → Get started**.
   - **Sign-in method → Email/Password** → Enable.
   - **Sign-in method → Anonymous** → Enable (misafir yazarlar için).
3. **Build → Firestore Database → Create database** → Production mode → bölge seç.
4. **Rules** sekmesine `firebase-rules.txt` dosyasının içeriğini yapıştır → **Publish**.
5. Proje ayarları → **Your apps → Web (</>)** → uygulama ekle; çıkan `firebaseConfig` değerlerini depodaki **`firebase-config.json`** dosyasına yaz:
   ```json
   {
     "apiKey": "...",
     "authDomain": "proje.firebaseapp.com",
     "projectId": "proje",
     "storageBucket": "proje.appspot.com",
     "messagingSenderId": "...",
     "appId": "..."
   }
   ```
6. Siteyi yenile. Panelde **Kurulum** bölümü "Firebase" gösteriyorsa bağlantı tamamdır.

> Web config anahtarı herkese açıktır, gizli değildir. Güvenliği Firestore kuralları sağlar.

### Yönetici yetkisi

1. Siteden (ya da panelden) **e-posta + şifre ile kayıt ol**.
2. Panelde giriş yap; yetkisiz ekran sana **UID** gösterir → **Kopyala**.
3. Firebase Console → Firestore → **admins** koleksiyonu oluştur → yeni belge, Document ID = UID (alan eklemene gerek yok).
4. Paneli yenile; yönetim ekranı açılır.

## Yönetim paneli

`admin.html` (ya da anasayfadaki **Yönetim** bağlantısı). Bölümler:

- **Genel bakış:** konu/mesaj/bölüm/sayfa sayıları, UID, "Varsayılan içeriği oluştur" (bölümler + hoş geldin konusu + Teknoloji sayfası).
- **Moderasyon:** konuları listele, konuya git, konuyu ve yanıtlarını sil.
- **Kategoriler:** bölüm ekle, ad/açıklama/sıra düzenle, sil (konusu olan bölüm silinmez).
- **Sayfalar:** **Teknoloji** sayfasını ve diğer statik sayfaları Markdown ile düzenle, önizle, yeni sayfa ekle.
- **Site ayarları:** site adı ve açıklaması.
- **İçe aktar:** depodaki `posts/posts.json` + Markdown yazılarını foruma konu olarak taşır (aynı başlık atlanır).
- **Kurulum:** Firebase adımları ve güvenlik notları.

## Yerelde deneme

`file://` ile açmak çalışmaz (fetch engellenir). Klasörde basit bir sunucu çalıştır:

```bash
python -m http.server 8000
```

Sonra `http://localhost:8000` ve `http://localhost:8000/admin.html`.

## Dosya yapısı

```
index.html          forum iskeleti
app.js              forum mantığı (yönlendirme, konular, yanıtlar, giriş)
backend.js          veri katmanı (Firebase veya demo) + ortak yardımcılar
style.css           tema (mor–siyah)
admin.html          yönetim paneli iskeleti
admin.js            panel mantığı
admin.css           panel stilleri
firebase-config.json  Firebase web config (boşsa demo modu)
firebase-rules.txt    Firestore güvenlik kuralları
images/             logo.png ve favicon.png
posts/              eski yazılar (içe aktarma kaynağı)
.nojekyll           GitHub Pages'in Jekyll'i atlaması için
```

## Güvenlik notları

- Tüm kullanıcı içeriği `marked` + `DOMPurify` ile temizlenir.
- Firestore kuralları: herkes okur; konu/yanıt yalnızca giriş yapmış kullanıcı tarafından, kendi adına yazılır; silme ve yönetim işlemleri yalnızca yöneticiye açıktır.
- Yazı içine görsel eklemek için Markdown bağlantısı kullan (dosya yükleme yok; Firebase Storage ücretli plan gerektirir).
- Panele hiçbir gizli anahtar gömülmez; yönetici yetkisi yalnızca `admins` koleksiyonundan gelir.
