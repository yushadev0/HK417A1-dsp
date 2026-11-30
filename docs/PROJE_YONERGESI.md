# HK417A1 Sökme/Takma Optimizasyonu — Proje Yönergesi

Nov 30, 2026 · @Yuşa Güverdik

## Amaç ve kapsam

Proje, HK417A1'in sahada sökme ve takma sırasını bir öncelik grafı üzerinde optimize eder ve sonucu gerçek bir 3D model üzerinde canlı olarak gösterir. Hedef, ders sunumunda algoritmanın neyi neden seçtiğini izleyiciye görsel olarak anlatabilmektir.

Sunumda gösterilecekler:

- Öncelik grafı ve parçaların 3D modelde karşılığı
- Farklı algoritmaların (brute-force, genetik algoritma, karınca kolonisi, açgözlü) aynı problemde yarışması
- Bulunan en iyi sıranın 3D modelde adım adım sökülüp takılması
- Yakınsama grafiği ve algoritmaların süre/kalite karşılaştırması

GA iki sürümde incelenir: elitizmli ve elitizmsiz. Ayrıca bir deney modunda öncelik grafı kapatılır ve kural dışı sıraların (örn. şarjörden önce namlu) neye benzediği izlenir.

Kapsam dışı: detaylı (usta seviyesi) sökme, fizik simülasyonu, çarpışma tespiti, mobil uyumluluk ve kullanıcı hesapları.

Varsayım: HK417A1'in resmi sahada sökme sırası açık kaynakta yok. Model AR tipi gövde ve kısa stroklu piston mimarisinden türetilmiştir. Sunumda bu açıkça belirtilecek.

## Mimari genel bakış

Hesaplama tamamen backend'de, gösterim tamamen frontend'de yapılır. İkisi yalnızca HTTP/WebSocket üzerinden konuşur, bu yüzden backend tek başına CLI veya testlerle de çalıştırılabilir.

&#91;embedded content: mimari · iki katman, tek veri kaynağı\]

Frontend bir çalışma başlatır, backend her iterasyonun en iyi sırasını geri akıtır. Backend kapalıysa frontend hazır senaryo dosyalarıyla çalışmaya devam eder.

## Parça ve öncelik modeli

Model 13 sökme işleminden oluşur ve üç bağımsız dala ayrılır: alt gövde (A), kapama (B) ve gaz (C). Tek doğruluk kaynağı `backend/data/hk417a1.yaml` dosyasıdır. Hem backend hem frontend parça kimliklerini buradan alır.

| ID | Parça | Dal | Önce çıkması gereken |
| --- | --- | --- | --- |
| `sarjor` | Şarjör | — | — |
| `arka_pim` | Arka sökme pimi | — | `sarjor` |
| `tampon` | Tampon | A | `arka_pim` |
| `tampon_yayi` | Tampon yayı | A | `tampon` |
| `kapak_tasiyici` | Kapak taşıyıcı | B | `arka_pim` |
| `kurma_kolu` | Kurma kolu | B | `kapak_tasiyici` |
| `igne_pimi` | İğne tutma pimi | B | `kapak_tasiyici` |
| `igne` | Ateşleme iğnesi | B | `igne_pimi` |
| `kam_pimi` | Kam pimi | B | `kapak_tasiyici` |
| `kapak` | Kapak (bolt) | B | `kam_pimi` |
| `on_pim` | Ön pim | — | `arka_pim` |
| `el_kundagi` | El kundağı | C | `on_pim` |
| `piston` | Piston ve piston yayı | C | `el_kundagi` |

Takma grafı ayrı yazılmaz. Sökme grafının kenarları ters çevrilerek üretilir.

Maliyet modeli (her işlem için YAML'da parametre):

- **Temel süre:** parçayı çıkarma/takma süresi (saniye)
- **Alet:** gereken alet (el, pim itici, yok). Alet değişimi ceza süresi ekler.
- **Yön:** silahın tutulma yönü (yan, ters, dik). Yön değişimi ceza süresi ekler.
- **Dal geçişi:** bir daldan diğerine atlamak küçük bir ceza ekler.

Amaç fonksiyonu: toplam süre = Σ temel süre + Σ alet cezası + Σ yön cezası + Σ dal geçiş cezası (sökme + takma). Süre değerleri ilk etapta tahminidir. Mümkünse gerçek bir sökme videosundan kronometreyle ölçülerek güncellenir.

## Backend

Backend, arayüzü olmayan bir Python 3.11+ paketidir. FastAPI üzerinden parametre alır, sonuçları JSON olarak döner. Algoritma çekirdeği API'den bağımsızdır; CLI'dan ve testlerden de doğrudan çağrılabilir.

Modüller:

- `core/graph.py` — YAML'dan öncelik grafını kurar, döngü kontrolü yapar, takma grafını türetir.
- `core/cost.py` — bir sıranın geçerliliğini ve toplam maliyetini hesaplar. Tüm algoritmalar bu tek fonksiyonu kullanır.
- `algorithms/` — her algoritma aynı arayüzü uygular: `run(problem, params, seed) -> Iterator[Progress]`. Her iterasyonda o ana kadarki en iyi sırayı ve maliyeti yield eder; böylece frontend yakınsamayı canlı çizebilir.
- `api/` — FastAPI uygulaması, Pydantic şemaları, iş (job) yönetimi.
- `cli.py` — sunum öncesi hazır sonuç üretmek için komut satırı girişi.

Algoritmalar:

| Algoritma | Rolü | Ana parametreler |
| --- | --- | --- |
| Brute-force (tüm topolojik sıralar) | Kesin optimum; diğerleri buna göre ölçülür | yok |
| Açgözlü (greedy) | Taban çizgi; her adımda en ucuz geçerli işlem | başlangıç kuralı |
| GA — elitizmsiz | Popülasyon tabanlı arama; her nesil tamamen yenilenir | popülasyon, nesil, çaprazlama ve mutasyon oranı |
| GA — elitizmli | Aynı GA; her nesilde en iyi bireyler değişmeden aktarılır. Elitizmin etkisi elitizmsiz sürümle karşılaştırılır | GA parametreleri + elite\_count (varsayılan 3, aralık 1–10) |
| Karınca kolonisi (ACO) | Feromon tabanlı yapıcı arama | karınca sayısı, α, β, buharlaşma oranı |

Kurallar:

- Kısıtlı modda GA ve ACO yalnızca geçerli sıralar üretir (öncelik korumalı çaprazlama ve mutasyon). Geçersiz sıraya ceza vermek yerine hiç oluşturulmaz.
- Her çalıştırma bir `seed` alır. Aynı seed aynı sonucu verir; sunumda tekrarlanabilirlik bunun üzerine kurulur.
- Brute-force, geçerli sıra sayısı bir eşiği aşarsa çalışmayı reddeder ve bunu açıkça bildirir.

Elitizmli ve elitizmsiz GA aynı kodla çalışır; tek fark `elite_count` değeridir (0 = elitizmsiz). Adil karşılaştırma için ikisi aynı seed, popülasyon ve nesil sayısıyla koşturulur ve yakınsama eğrileri aynı grafikte çizilir.

### Deney modu: kısıtsız

`constraints: "none"` ile öncelik grafı devre dışı kalır ve her permutasyon geçerli sayılır. Amaç gerçekçilik değil; şarjör takılıyken namlunun çıkması gibi fiziksel olarak imkânsız sıraları izlemek.

- **İhlal sayımı:** graf yalnızca ölçmek için tutulur. Her sıra için kuralı çiğneyen adım sayısı (`violations`) hesaplanır ve raporlanır.
- **`violation_penalty`:** her ihlale eklenen ceza süresi. 0 = tamamen serbest. Değer artırıldıkça algoritmaların kendiliğinden kurallara yaklaşması izlenebilir.
- **Gövde ve namlu:** `include_body: true` ile `govde` de sökülebilir parça olarak sıraya katılır. "Önce namlu" gibi sıralar ancak böyle oluşur.
- **Brute-force kapalı:** 13 parçada 13! ≈ 6,2 milyar sıra var; bu modda istek reddedilir.
- **Operatörler:** GA, öncelik korumalı operatörler yerine standart permutasyon operatörlerine (OX çaprazlama, swap/insert mutasyon) geçer. Açgözlü ve ACO tüm kalan parçalar arasından seçer.

## API sözleşmesi

REST ile iş başlatılır, ilerleme WebSocket üzerinden canlı akar. Şemalar Pydantic'te tanımlanır; frontend tipleri FastAPI'nin OpenAPI çıktısından otomatik üretilir (`openapi-typescript`).

| Yöntem | Yol | İşlev |
| --- | --- | --- |
| GET | `/health` | Backend ayakta mı |
| GET | `/model` | Parçalar, öncelik grafı, maliyet parametreleri |
| GET | `/algorithms` | Algoritma listesi ve parametre şemaları (varsayılan, min, max) |
| POST | `/runs` | Bir veya birden çok algoritmayı başlatır, `run_id` döner |
| GET | `/runs/{run_id}` | Son durum ve sonuç |
| DELETE | `/runs/{run_id}` | Çalışmayı durdurur |
| WS | `/runs/{run_id}/stream` | İterasyon akışı |
| POST | `/evaluate` | Elle verilen bir sıranın geçerliliği ve maliyeti |

`POST /runs` isteği:

```json
{
  "algorithms": [
    {"name": "ga", "label": "ga_elitizmsiz", "params": {"population": 60, "generations": 200, "elite_count": 0}},
    {"name": "ga", "label": "ga_elitizmli",  "params": {"population": 60, "generations": 200, "elite_count": 3}},
    {"name": "aco", "label": "aco", "params": {"ants": 30, "iterations": 150}}
  ],
  "mode": "disassembly+assembly",
  "constraints": "precedence",
  "violation_penalty": 0,
  "include_body": false,
  "cost_overrides": {},
  "seed": 42
}
```

Akış mesajı (her iterasyonda, algoritma başına):

```json
{"type": "progress", "label": "ga_elitizmli", "algorithm": "ga", "iteration": 37,
 "best_cost": 184.5, "violations": 0, "best_sequence": ["sarjor", "arka_pim", "..."]}
```

Son mesaj `{"type": "done", ...}` ve tam sonuçtur: sıra, adım adım maliyet dökümü, çalışma süresi. Hata durumunda `{"type": "error", "message": ...}` gelir. Mesaj sıklığı saniyede en fazla \~20 ile sınırlanır, böylece arayüz boğulmaz.

## Frontend

Frontend React + Vite + TypeScript ile yazılır. 3D sahne React Three Fiber (three.js) ve drei ile kurulur. Ekran tek sayfalık bir "kontrol odası" düzenindedir: ortada 3D model, yanlarda paneller.

Teknoloji seçimleri:

- **3D:** `@react-three/fiber`, `@react-three/drei` (OrbitControls, Environment, Html etiketler), `@react-three/postprocessing` (bloom, outline)
- **Animasyon:** GSAP timeline veya `@react-spring/three` — parça hareketleri tek bir zaman çizelgesinde
- **Durum:** Zustand (seçili algoritma, aktif adım, oynatma durumu)
- **Sunucu verisi:** TanStack Query (REST), yerel bir hook (WebSocket)
- **Grafikler:** Recharts veya visx (yakınsama eğrisi, karşılaştırma çubukları)
- **Graf görünümü:** React Flow (öncelik grafı, aktif düğüm vurgulu)
- **Stil:** Tailwind CSS, koyu tema (projektörde okunaklı)

Ekran bölgeleri:

1. **3D sahne (merkez):** model, kamera kontrolü, parça üzerine gelince adı ve ID'si. Aktif parça vurgulanır; sökülen parçalar patlatılmış görünümde kenara dizilir.
2. **Parametre paneli (sol):** algoritma seçimi, parametre kaydırıcıları (`/algorithms` şemasından otomatik üretilir), seed, Çalıştır/Durdur.
3. **Canlı analiz (sağ):** yakınsama eğrisi (her algoritma bir çizgi, brute-force optimumu kesikli referans), öncelik grafı.
4. **Zaman çizelgesi (alt):** bulunan sıranın adımları; oynat, duraklat, ileri/geri, hız (0.5×–4×). Bir adıma tıklayınca model o ana atlar.

Animasyon kuralları:

- Her parçanın sökme hareketi, YAML'daki yön vektörü ve mesafeyle tanımlanır; takma aynı hareketin tersidir.
- Bir sıra oynatılırken süreler maliyet modelindeki sürelerle orantılıdır; ceza adımları (alet/yön değişimi) ekranda kısa bir etiketle gösterilir.
- "Karşılaştırma" modunda iki sıra yan yana iki modelde eş zamanlı oynatılır (örn. açgözlü ve GA).

Kısıtsız modda kuralı çiğneyen adımlar zaman çizelgesinde kırmızı işaretlenir. 3D'de parça, önündeki parçaların içinden yarı saydam bir "hayalet" olarak geçer ve ekranda bir ihlal sayacı görünür. Parametre panelinde kısıtlı/kısıtsız anahtarı, `violation_penalty` kaydırıcısı ve `include_body` seçeneği bulunur.

## 3D model hattı

Projenin en riskli parçası modeldir: algoritma görüntüye ancak her parça ayrı bir mesh olduğunda bağlanabilir. Bu yüzden model ilk hafta netleştirilmelidir.

Kaynak seçenekleri (tercih sırasıyla):

1. Sketchfab, CGTrader veya TurboSquid'de HK417A1 benzeri, parçalara ayrılmış, lisansı eğitim kullanımına uygun bir model
2. Tek parça bir modeli Blender'da elle bölmek
3. Basitleştirilmiş, düşük poligonlu bir modeli Blender'da sıfırdan modellemek (gerçekçilikten taviz, ama tam kontrol)

Teslim formatı ve kurallar:

- Tek bir `hk417a1.glb` dosyası, Draco sıkıştırmalı, hedef boyut < 15 MB
- Her sökülebilir parça ayrı bir node'dur ve **node adı YAML'daki ID ile birebir aynıdır** (`kapak_tasiyici`, `kam_pimi` ...). Kod eşleştirmeyi yalnızca isimle yapar.
- Her parçanın pivot noktası kendi merkezindedir; birim metre, Y ekseni yukarı.
- Gövde ve namlu tek bir sabit node'dur (`govde`).
- Sökme yönü (birim vektör) ve mesafe YAML'da parça başına tutulur; Blender'da değil.

Uygulama açılışta bir doğrulama yapar: YAML'daki her ID'nin GLB'de bir node'u olmalı. Eksik varsa konsola ve ekrana uyarı basar, eksik parçayı yer tutucu bir kutuyla gösterir. Böylece model gelmeden de geliştirme ilerleyebilir.

## Sunum modu ve olmazsa olmazlar

Sunumun sınıfta internet, backend veya projektör sorunu yüzünden çökmemesi, algoritmanın kendisi kadar önemlidir. Bu maddeler kapsamın zorunlu parçasıdır.

- [ ] **Çevrimdışı çalışma:** her şey (model, fontlar, kütüphaneler) yerelde; CDN yok.
- [ ] **Hazır senaryolar:** `cli.py` ile önceden üretilmiş 3–4 sonuç JSON'u (`frontend/public/scenarios/`). Backend kapalıysa uygulama otomatik olarak bunlarla "kayıt oynatma" moduna geçer.
- [ ] **Tek komutla başlatma:** kök dizinde `make dev` veya `npm run dev:all` hem backend'i hem frontend'i açar.
- [ ] **Sunum modu:** tam ekran, büyük yazı, panelleri gizleme (`P` tuşu), klavye kısayolları (boşluk = oynat/duraklat, ←/→ = adım).
- [ ] **Tekrarlanabilirlik:** sunumdaki her canlı çalıştırma sabit seed ile; sonuç provadakiyle aynı çıkar.
- [ ] **Doğrulama:** her algoritmanın sonucu brute-force optimumuyla karşılaştırılır ve aradaki fark (%) ekranda görünür.
- [ ] **Testler:** `pytest` ile graf döngüsüzlüğü, maliyet fonksiyonu, "kısıtlı modda tüm algoritmalar yalnızca geçerli sıra üretir" ve seed tekrarlanabilirliği testleri.
- [ ] **Performans:** 3D sahne sunum bilgisayarında en az 60 FPS; düşükse gölge ve post-processing kapatılabilir.
- [ ] **Varsayım notu:** arayüzde ve sunumda modelin resmi sıra değil, türetilmiş bir varsayım olduğu yazılır.
- [ ] **README:** kurulum, çalıştırma, senaryo üretme ve mimari özeti.

## Klasör yapısı ve teknoloji yığını

Tek bir monorepo, iki ana klasör. Parça verisi backend'de tutulur, frontend onu API'den (çevrimdışı modda kopyadan) okur.

```
hk417a1-dsp/
├─ backend/
│  ├─ data/hk417a1.yaml        # parçalar, öncelikler, maliyetler, sökme vektörleri
│  ├─ dsp/
│  │  ├─ core/graph.py, cost.py
│  │  ├─ algorithms/brute.py, greedy.py, ga.py, aco.py
│  │  ├─ api/main.py, schemas.py, jobs.py
│  │  └─ cli.py
│  ├─ tests/
│  └─ pyproject.toml
├─ frontend/
│  ├─ public/models/hk417a1.glb
│  ├─ public/scenarios/*.json
│  ├─ src/scene/              # R3F sahnesi, parça animasyonları
│  ├─ src/panels/             # parametre, analiz, zaman çizelgesi
│  ├─ src/api/                # üretilmiş tipler, REST ve WS istemcisi
│  ├─ src/store/              # Zustand
│  └─ vite.config.ts
├─ Makefile
├─ CLAUDE.md
└─ README.md
```

| Katman | Seçim |
| --- | --- |
| Dil | Python 3.11+, TypeScript |
| Backend | FastAPI, Uvicorn, Pydantic v2, NetworkX, NumPy, PyYAML |
| Bağımlılık yönetimi | `uv` (Python), `pnpm` veya `npm` (frontend) |
| Test ve kalite | pytest, Ruff; frontend'de Vitest, ESLint, Prettier |
| Frontend | React 18, Vite, R3F, drei, Zustand, TanStack Query, Tailwind |
| 3D araç | Blender (bölme, isimlendirme, GLB dışa aktarma) |

## Yol haritası

Altı aşama sırayla ilerler; her aşama bir çıkış kriteriyle kapanır. Sunum tarihi belli olunca aşamalara tarih eklenecek.

1. **Veri ve çekirdek:** `hk417a1.yaml`, graf, maliyet fonksiyonu, brute-force.
   - Çıkış: `pytest` yeşil, CLI optimum sırayı ve maliyeti yazıyor.
2. **Algoritmalar:** açgözlü, GA, ACO ortak arayüzle.
   - Çıkış: üçü de yalnızca geçerli sıra üretiyor; GA ve ACO optimuma %5 içinde.
3. **API:** REST uçları, WebSocket akışı, OpenAPI'den TS tipleri.
   - Çıkış: Swagger'dan başlatılan bir çalışma canlı akıyor.
4. **3D model:** GLB hazır, node adları ID'lerle eşleşiyor (bu aşama 1–3 ile paralel yürür).
   - Çıkış: açılış doğrulaması eksik parça bildirmiyor.
5. **Frontend:** sahne, paneller, zaman çizelgesi, yakınsama grafiği.
   - Çıkış: bir sıra seçilip 3D'de baştan sona sökülüp takılabiliyor.
6. **Sunum cilası:** sunum modu, hazır senaryolar, çevrimdışı test, prova.
   - Çıkış: internet kapalı ve backend kapalıyken sunum baştan sona çalışıyor.

## Açık kararlar

Aşağıdaki seçimler varsayılan olarak yazıldı. Değiştirmek istediklerin CLAUDE.md'den önce netleşmeli.

| Konu | Varsayılan | Alternatif |
| --- | --- | --- |
| 3D model kaynağı | Hazır, parçalı model satın al/indir | Blender'da kendin böl veya modelle |
| Canlı akış | WebSocket | Server-Sent Events (daha basit, tek yönlü) |
| Animasyon kütüphanesi | GSAP | `@react-spring/three` |
| Algoritma seti | Brute-force, açgözlü, GA, ACO | Tavlama benzetimi (SA) eklemek |
| Amaç fonksiyonu | Yalnızca toplam süre | Çok amaçlı (süre + yön değişimi sayısı, Pareto) |
| Piston dalı | Sahada sökmeye dahil | Usta seviyesi sayıp modelden çıkarmak |
| Sunum dili | Türkçe arayüz | Türkçe + İngilizce seçilebilir |

- [ ] Sunum tarihi ve süresi
- [ ] Sunumun yapılacağı bilgisayar (kendi dizüstün mü, okulun bilgisayarı mı?)
