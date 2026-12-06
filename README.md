# DonanımAvcısı: topluluk forumu

Teknoloji forumu görünümünde, **herkesin konu açabildiği** statik site. Derleme yok; GitHub Pages ile yayınlanır. Veriler Firebase (Auth + Firestore) üzerinde tutulur; yönetim paneli tarayıcıda çalışır.

Kurulum yapılmadan site **demo modunda** çalışır: tüm veriler o tarayıcının localStorage'ında tutulur, böylece her şey denenebilir ama başkaları göremez.

## Özellikler

- Forum: bölümler, konular, yanıtlar; Technopat tarzı mor–siyah tema
- Giriş: e-posta + şifre ile üyelik ya da **misafir** olarak yazma
- Konu açma, yanıtlama, alıntılama, arama
- **Üye profilleri:** avatar (bağlantı), biyografi, konum, web sitesi, imza; herkese açık profil sayfası ve üye dizini
- **Ban sistemi:** yönetici sebep ve süre (1/7/30 gün veya süresiz) ile banlar; banlı üye konu açamaz, yanıt yazamaz; süre dolunca ban kendiliğinden etkisizleşir
- **Roller:** Üye / Moderatör / Yönetici; roller yalnızca yönetim panelindeki **Üyeler** bölümünden verilir
- Markdown içerik; DOMPurify ile XSS koruması
- Yönetim paneli: moderasyon, **üyeler (rol / ban)**, bölüm yönetimi, **sayfalar (Teknoloji)**, site ayarları, eski yazıları içe aktarma
- Yönetici yetkisi: Firestore'daki `admins/{uid}` belgesi; ilk yönetici konsoldan atanır, diğer roller panelden verilir

## Yayına alma (GitHub Pages)

1. GitHub'da **Public** bir depo oluştur (örn. `donanimavcisi`).
2. Klasördeki tüm dosyaları (`.nojekyll` dahil) depoya yükle.
3. **Settings → Pages** → Source: **Deploy from a branch** → branch **main**, klasör **/ (root)**.
4. Site bir iki dakika içinde `https://KULLANICI_ADIN.github.io/donanimavcisi/` adresinde açılır.

### Android uygulaması (PWA / PWABuilder)

Site kurulabilir bir PWA'dır: `manifest.json`, `sw.js` ve `images/icon-*.png` bunu sağlar. Mağaza hesabı açmadan APK üretmek için:

1. Bu dosyaları GitHub'a yükleyip Pages'in yayınlanmasını bekle.
2. `https://www.pwabuilder.com` adresine site adresini gir, **Package for stores → Android** seç.
3. Paket kimliği (örn. `io.github.donanimavcisi.twa`) ve uygulama adını gir; **yeni imza anahtarı** oluştur ve indirilen keystore'u sakla (güncellemelerde aynı anahtar gerekir).
4. Zip içindeki `.apk` doğrudan telefona kurulabilir, `.aab` Play Store içindir.
5. Adres çubuğu olmadan tam ekran için PWABuilder'ın verdiği `assetlinks.json` dosyasını alan adının kökünde yayınla: `https://KULLANICI.github.io/.well-known/assetlinks.json`. Bu adres proje klasörünün altında olmadığı için `KULLANICI.github.io` adlı ayrı bir depo gerekir; o depoya `.nojekyll` eklemeyi unutma.

### İndirme sayfası ve masaüstü sürümleri

`indir.html`, uygulamaları tek sayfada listeler:

| Dosya | Platform | Not |
| --- | --- | --- |
| `downloads/DonanimAvcisi.exe` | Windows 10/11 | Tek dosyalık kurucu; ilk açılışta `%LOCALAPPDATA%\DonanımAvcısı` altına kurar. WebView2 Runtime gerekir. |
| `donanimavcisi.apk` | Android | PWABuilder ile üretilmiş imzalı APK. |
| `downloads/DonanimAvcisi-macOS.tar.gz` | macOS | `DonanimAvcisi.app` başlatıcısı; siteyi Chrome/Edge uygulama penceresinde açar. |
| `downloads/DonanimAvcisi-Linux.tar.gz` | Linux | Başlatıcı + `install.sh`; uygulama menüsüne kısayol ekler. |

macOS/Linux paketleri hafif başlatıcıdır (tarayıcı motorunu kullanır). Gerçek uygulama kurulumu için Chrome/Edge'deki PWA **Uygulamayı yükle** akışı önerilir. Masaüstü sürümleri canlı siteyi gösterdiği için içerik güncellemesi gerektirmez.

## Firebase kurulumu (çok kullanıcılı forum için)

Demo modu yalnızca tek tarayıcıda çalışır. Herkesin paylaşım yapabilmesi için Firebase gerekir (ücretsiz Spark planı yeterlidir).

> **Önemli:** Firebase konsolu 2025–2026'da yenilendi; artık **"Build" menüsü yok**. Firestore **Databases & Storage → Firestore** altında, kimlik doğrulama doğrudan **Authentication** altında. Menü bulmakta zorlanırsan paneldeki **Kurulum** bölümünde proje kimliğine göre hazır konsol bağlantıları çıkar.

1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project** (proje adı: `donanimavcisi` olabilir).
2. **Databases & Storage → Firestore → Create database**:
   - Sihirbazda **Standard edition** seç.
   - Bölge seç (örn. `europe-west1`).
   - **Production mode** → **Create**.
   - Aynı sayfadaki **Rules** sekmesine `firebase-rules.txt` içeriğini yapıştır → **Publish**.
   - **Güncelleme notu:** Profil, ban ve roller `users`, `bans`, `admins` ve `mods` kurallarını gerektirir. Depodan yeni `firebase-rules.txt` çektikten sonra kuralları **tekrar Publish et**; aksi hâlde profil kaydetme, banlama ve rol verme "permission-denied" verir.
3. **Authentication → Get started**:
   - **Sign-in method** sekmesi → **Email/Password** → Enable.
   - **Anonymous** → Enable (misafir yazarlar için).
   - **Settings** sekmesi → **Authorized domains** → GitHub Pages alan adını ekle: `KULLANICI_ADIN.github.io` (klasör yolu gerekmez). `localhost` zaten listede.
4. Sağ üst **⚙ → Project settings → General → Your apps** → **Web (</>)** ile uygulama ekle; çıkan `firebaseConfig` değerlerini depodaki **`firebase-config.json`** dosyasına yaz:
   ```json
   {
     "apiKey": "...",
     "authDomain": "proje.firebaseapp.com",
     "projectId": "proje",
     "storageBucket": "proje.firebasestorage.app",
     "messagingSenderId": "...",
     "appId": "..."
   }
   ```
   (Değerlerin adlarını değiştirme; yalnızca tırnak içlerini doldur.)
5. Değişikliği GitHub'a yükle ve siteyi yenile. Panelde **Kurulum** bölümü "Firebase" gösteriyorsa bağlantı tamamdır. "Demo modu" kalıyorsa **Kurulum → Bağlantıyı test et** düğmesi hatayı yazar.

> Web config anahtarı herkese açıktır, gizli değildir. Güvenliği Firestore kuralları sağlar.

### Sık karşılaşılan hatalar

| Belirti | Çözüm |
| --- | --- |
| Site hâlâ "Demo modu" | `firebase-config.json` içinde `apiKey`, `projectId`, `appId` üçü de dolu mu? Dosya GitHub'a yüklendi mi? Tarayıcıda Ctrl+F5. |
| `unauthorized-domain` | Authentication → Settings → **Authorized domains**'e `KULLANICI.github.io` ekle. |
| `Missing or insufficient permissions` | Firestore → **Rules** sekmesinde `firebase-rules.txt` yayınlanmamış. Publish et. |
| `auth/operation-not-allowed` | Authentication → Sign-in method'ta Email/Password veya Anonymous kapalı. |
| `auth/api-key-not-valid` | `apiKey` yanlış kopyalanmış; konsoldaki web app config'i yeniden al. |

### Yönetici yetkisi

1. Siteden (ya da panelden) **e-posta + şifre ile kayıt ol**.
2. Panelde giriş yap; yetkisiz ekran sana **UID** gösterir → **Kopyala**.
3. Firebase Console → **Databases & Storage → Firestore → Data** → **admins** koleksiyonu oluştur → yeni belge, Document ID = UID (alan eklemene gerek yok).
4. Paneli yenile; yönetim ekranı açılır.

## Yönetim paneli

`admin.html` (ya da anasayfadaki **Yönetim** bağlantısı). Bölümler:

- **Genel bakış:** konu/mesaj/üye/ban/bölüm/sayfa sayıları, UID, "Varsayılan içeriği oluştur" (bölümler + hoş geldin konusu + Teknoloji sayfası).
- **Moderasyon:** konuları listele, konuya git, konuyu ve yanıtlarını sil.
- **Üyeler:** üye arama, profile gitme, **rol menüsü (Üye / Moderatör / Yönetici)**, **sebep + süre ile banlama**, ban kaldırma. Kendi rolünü değiştiremezsin; misafir hesaplara rol verilemez.
- **Kategoriler:** bölüm ekle, ad/açıklama/sıra düzenle, sil (konusu olan bölüm silinmez).
- **Sayfalar:** **Teknoloji** sayfasını ve diğer statik sayfaları Markdown ile düzenle, önizle, yeni sayfa ekle.
- **Site ayarları:** site adı ve açıklaması.
- **İçe aktar:** depodaki `posts/posts.json` + Markdown yazılarını foruma konu olarak taşır (aynı başlık atlanır).
- **Kurulum:** Firebase adımları ve güvenlik notları.

## Veri modeli (Firestore)

| Koleksiyon | İçerik |
| --- | --- |
| `categories` | Forum bölümleri |
| `topics` | Konular; her konunun altında `replies` alt koleksiyonu |
| `pages` | Statik sayfalar (Teknoloji) |
| `users` | Profil: ad, avatar bağlantısı, biyografi, konum, web sitesi, imza, konu/mesaj sayacı |
| `bans` | Ban kaydı: `reason`, `until` (boş = süresiz), `byUid`, `byName` |
| `config/site` | Site adı ve açıklaması |
| `admins` | Yönetici UID'leri |
| `mods` | Moderatör UID'leri (panelden atanır) |

Profiller herkese açıktır; kişi yalnızca kendi profilini düzenler. Ban kayıtlarını yalnızca yönetici okur/yazar; ban kontrolü güvenlik kurallarında yapılır, bu yüzden tarayıcı tarafı atlatılsa bile banlı kullanıcı yazamaz.

### Roller

- **Yönetici:** panel erişimi, rol verme, banlama, bölüm/sayfa/ayar yönetimi ve içerik silme.
- **Moderatör:** yalnızca forumda konu/yanıt silme; panele, rol vermeye ve banlamaya erişemez.
- **Üye:** konu açar ve yanıt yazar.
- Roller panelde **Üyeler → rol menüsü** ile verilir. İlk yönetici `admins/{uid}` belgesiyle konsoldan atanır; sonraki tüm roller panelden dağıtılır.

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
manifest.json       PWA/Android uygulama tanımı
sw.js               service worker (önbelleksiz, ağdan taze yükleme)
images/             logo, favicon ve uygulama ikonları
posts/              eski yazılar (içe aktarma kaynağı)
.nojekyll           GitHub Pages'in Jekyll'i atlaması için
```

## Güvenlik notları

- Tüm kullanıcı içeriği (imza dahil) `marked` + `DOMPurify` ile temizlenir.
- Firestore kuralları: herkes okur; konu/yanıt yalnızca giriş yapmış ve **banlı olmayan** kullanıcı tarafından, kendi adına yazılır; içerik silme yönetici ve moderatöre, ban/rol/yönetim işlemleri yalnızca yöneticiye açıktır.
- Ban, sunucu tarafında `bans/{uid}` belgesiyle uygulanır; süreli banların bitişi kurallarda `request.time` ile karşılaştırılır, süre dolunca yazma kendiliğinden açılır.
- Profil avatarı ve yazı görselleri bağlantı (URL) iledir; dosya yükleme yoktur (Firebase Storage ücretli plan gerektirir).
- Panele hiçbir gizli anahtar gömülmez; yönetici yetkisi `admins`, moderatör yetkisi `mods` koleksiyonundan gelir. Kullanıcılar kendi rollerini değiştiremez.
