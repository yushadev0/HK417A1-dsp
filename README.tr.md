# HK417A1 Sökme/Takma Sırası Optimizasyonu

[English](README.md) · **Türkçe**

HK417A1'in sahada sökme ve takma sırasını bir öncelik grafı üzerinde optimize eden ve sonucu
gerçek bir 3D model üzerinde canlı gösteren ders projesi. Brute-force, açgözlü, genetik algoritma
(elitizmli ve elitizmsiz) ve karınca kolonisi yan yana çalışır; yakınsamaları tarayıcıya akar ve
en iyi sıra parça parça canlandırılır.

**Canlı sürüm:** <https://yusa.app/hk417a1/> (masaüstü tarayıcı; arayüz Türkçe ve İngilizce)

> **Varsayım notu:** Sökme sırası resmi bir kılavuzdan alınmamıştır. Parça ve öncelik modeli,
> AR-10 tipi gövde ve kısa stroklu piston mimarisinden **türetilmiştir**; resmi bir sıra
> değildir. Süre ve ceza değerleri tahminidir. 3D modelde içte kalan küçük parçalar
> basitleştirilerek eklenmiştir.

Proje yönergesi: [`docs/PROJE_YONERGESI.md`](docs/PROJE_YONERGESI.md)

## Özellikler

- **Tek veri kaynağı.** Parçalar, öncelikler, süreler, aletler, tutuş yönleri ve sökme yolları
  [`backend/data/hk417a1.yaml`](backend/data/hk417a1.yaml)'dadır. Takma grafı ayrı yazılmaz;
  sökme grafının tersidir.
- **Tek arayüzde dört algoritma** (`run(problem, params, seed) -> Iterator[Progress]`), tek
  maliyet fonksiyonu ve yalnızca seed'den gelen rastgelelik: aynı seed her zaman aynı sonucu verir.
- **İki mod.** Kısıtlı (varsayılan): GA ve ACO geçersiz sıra hiç kurmaz. Kısıtsız deney: her
  permütasyon serbesttir, ihlaller ceza alır.
- **Canlı analiz.** Yakınsama eğrileri WebSocket'ten akar; karşılaştırma tablosu en iyi maliyeti,
  optimuma farkı, denenen sıra sayısını ve süreyi gösterir; öncelik grafı oynatmayı izler.
- **3D oynatma.** Her parça gerçek sökme yolunu izleyerek çıkar (çok parçalı, Blender'da çakışma
  denetimli), üst gövde arka pim çıkınca menteşeden açılır ve animasyon süresi modeldeki adım
  süresiyle orantılıdır.
- **Sınıf için tasarlandı.** Sunum modu (`P`), sinematik kamera (`C`), klavye kontrolü, backend'e
  ulaşılamazsa hazır senaryolarla kayıt oynatma ve dar ekranlarda uyarı.
- **İki dilli.** Türkçe ve İngilizce arayüz (TR/EN seçici, tarayıcıda hatırlanır). Parça ve
  algoritma adları veriden iki dilde gelir.

## Kurulum ve çalıştırma

Gereksinimler: [uv](https://docs.astral.sh/uv/) (Python 3.11+), Node.js 20+ ve pnpm.

```bash
make dev      # backend (8000) + frontend (5173) → http://localhost:5173
make test     # backend + frontend testleri
make lint     # Ruff, ESLint, Prettier, tsc
```

Makefile kabuktan bağımsızdır (cmd, PowerShell ve bash'te aynı çalışır). Windows'ta make kurulumu:
`winget install --id ezwinports.make -e`.

### Backend

```bash
cd backend
uv sync
uv run pytest
uv run ruff check . && uv run ruff format .

uv run python -m dsp.cli info              # parçalar ve geçerli sıra sayısı
uv run python -m dsp.cli run --algo brute  # kesin optimum, adım adım döküm
uv run python -m dsp.cli run --algo brute --mode disassembly --out ../sonuc.json
uv run python -m dsp.cli run --algo ga --label ga_elitizmsiz --param elite_count=0
uv run python -m dsp.cli compare --seed 42 # tüm algoritmalar, optimuma göre fark (%)

uv run uvicorn dsp.api.main:app --reload --port 8000   # API; Swagger: http://localhost:8000/docs
uv run python -m dsp.cli watch <run_id>               # çalışan bir işi terminalden canlı izle
```

CLI seçenekleri: `--mode` (`disassembly`, `assembly`, `disassembly+assembly`), `--constraints`
(`precedence`, `none`), `--violation-penalty`, `--include-body`, `--seed`, `--param AD=DEĞER`,
`--budget` (`sunum`, `varsayilan`), `--out`.

### Frontend

```bash
cd frontend
pnpm install     # Draco çözücüsü public/draco'ya da kopyalanır (çevrimdışı)
pnpm dev         # http://localhost:5173
pnpm test        # Vitest
pnpm lint        # ESLint + Prettier
pnpm build       # dist/
pnpm gen:api     # OpenAPI'den src/api/schema.d.ts (backend açık olmalı)
```

Backend adresi varsayılan olarak `http://127.0.0.1:8000`; farklıysa `VITE_API_URL` ile verilir
(göreli de olabilir, ör. `/hk417a1/api`).

### Çevrimdışı kopyalar ve hazır senaryolar

Backend'e ulaşılamadığında kayıt oynatma modu bunları kullanır:

```bash
cd backend
uv run python -m dsp.cli export
uv run python -m dsp.cli scenario varsayilan --title "Tüm algoritmalar" --title-en "All algorithms"
uv run python -m dsp.cli scenario kisitsiz --title "Kısıtsız deney" --title-en "Unconstrained experiment" \
  --constraints none --violation-penalty 20
uv run python -m dsp.cli scenario tam_butce --title "Tam bütçe" --title-en "Full budget" --budget varsayilan
```

`compare` ve `scenario` varsayılan olarak **sunum bütçesiyle** çalışır (`--budget sunum`): GA 20
birey × 30 nesil, ACO 5 karınca × 10 iterasyon. Bu bütçede eğriler gerçekten iner ve
algoritmalar her zaman optimumu bulmaz. Tam bütçe için `--budget varsayilan`.

## Yayın (Docker)

`docker-compose.yml` iki konteyner çalıştırır:

- `api`: uvicorn altında FastAPI.
- `web`: derlenmiş frontend'i `/hk417a1/` altında sunan ve `/hk417a1/api/` isteklerini (REST ve
  WebSocket) `api`'ye aktaran nginx. Dışarıya yalnızca `127.0.0.1:8040` açılır.

```bash
# önce frontend/public/models/hk417a1.glb yerinde olmalı (bkz. "3D model")
docker compose up -d --build
```

Sunucudaki nginx `/hk417a1/` isteklerini WebSocket başlıklarıyla `127.0.0.1:8040`'a aktarır. Alt
yol bir derleme argümanıdır (`BASE_PATH`, varsayılan `/hk417a1/`).

## Mimari

```
backend/
  data/hk417a1.yaml      TEK doğruluk kaynağı: parçalar, öncelikler, süreler, sökme yolları, menteşeler
  dsp/core/model.py      YAML yükleme ve doğrulama, cost_overrides
  dsp/core/graph.py      öncelik grafı, döngü kontrolü, takma grafı, ihlal sayımı, topolojik sıralar
  dsp/core/problem.py    model + mod + kısıt ayarları (Problem)
  dsp/core/cost.py       tek maliyet fonksiyonu: evaluate(problem, sequence)
  dsp/algorithms/        ortak arayüz: run(problem, params, seed) -> Iterator[Progress]
    base.py              Progress, parametre şeması (ParamSpec), seed'li rastgelelik
    operators.py         öncelik korumalı ve standart permütasyon operatörleri
    brute.py greedy.py ga.py aco.py
  dsp/api/main.py        FastAPI uygulaması (create_app)
  dsp/api/schemas.py     Pydantic şemaları; frontend tipleri bunlardan üretilir
  dsp/api/jobs.py        çalışma yönetimi (arka plan iş parçacığı, durdurma)
  dsp/api/stream.py      WebSocket akışı, hız sınırı
  dsp/cli.py             komut satırı
frontend/src/
  api/                   üretilmiş tipler (schema.d.ts), REST istemcisi, TanStack Query, WebSocket
  i18n/                  Türkçe/İngilizce sözlükler, dil deposu
  store/                 Zustand: çalışma, oynatma, yapılandırma, uygulama durumu
  scene/                 R3F sahnesi; GLB → parça eşlemesi (yalnızca node adıyla), sinematik kamera
  panels/                parametreler (algoritma kutuları), analiz, zaman çizelgesi, sunum paneli
  lib/                   saf sunum mantığı (oynatma planı, istek kurma, yerleşim) + testleri
  ui/                    tasarım token'ları (tokens.ts), kontroller, sayı biçimleri
```

Hesaplamanın tamamı backend'de, gösterim tamamen frontend'dedir; ikisi yalnızca HTTP ve
WebSocket üzerinden konuşur.

## Maliyet modeli

Karar değişkeni **sökme sırasıdır**. Takma sırası onun tersidir ve ters çevrilmiş öncelik
grafına göre değerlendirilir; bu yüzden ayrı bir takma optimizasyonu gerekmez.

```
toplam süre = Σ temel süre + Σ alet cezası + Σ yön cezası + Σ dal geçiş cezası
            + ihlal sayısı × violation_penalty          (sökme + takma)
```

- **Alet cezası:** elde tutulan alet değişirse (`yok` aleti gerektiren adımlar eldeki aleti değiştirmez).
- **Yön cezası:** silahın tutuş yönü (yan / ters / dik) bir önceki adımdan farklıysa.
- **Dal cezası:** bir dal parçası, en son çalışılan daldan (A alt gövde, B kapama, C gaz)
  farklı bir daldaysa. Ortak parçalar (`sarjor`, `arka_pim`, `on_pim`) cezasızdır ve dalı
  değiştirmez; ama araya ortak parça girmesi dal değişimini gizlemez (A → `on_pim` → C
  cezalıdır). Ceza 3 sn'dir: sahada dal değiştirmek hata riskidir, ama ceza sıralamayı tek
  başına belirleyecek kadar büyük değildir.
- **İhlal:** bir adım, önce çıkması gereken bir parça çıkmadan yapılmışsa (yalnızca kısıtsız deney modunda oluşur).
- Sökme ve takma fazları temiz başlar; fazlar arası geçişte ceza yoktur.

Mevcut modelde **138.600** geçerli sıra var; brute-force hepsini birkaç saniyede dener.
Kısıtsız modda (13! ≈ 6,2 milyar sıra) veya geçerli sıra sayısı eşiği aştığında açık bir
mesajla reddeder.

## Algoritmalar

Hepsi aynı arayüzü uygular ve her iterasyonda o ana kadarki en iyi sırayı (`best_cost`) ile
o iterasyonun en iyisini (`current_cost`) bildirir. Rastgelelik yalnızca `seed`'den türetilen
yerel `numpy.random.Generator` ile.

| Algoritma | Kısıtlı mod | Kısıtsız mod | Varsayılan parametreler |
| --- | --- | --- | --- |
| `brute` | tüm topolojik sıralar, kesin optimum | reddeder | `max_sequences` 1.000.000 |
| `greedy` | her adımda en ucuz yapılabilir işlem | kalan tüm parçalar aday | `start` = otomatik |
| `ga` | PPX çaprazlama + öncelik penceresinde insert veya blok taşıma mutasyonu | OX + swap/insert | popülasyon 60, nesil 200, `elite_count` 3, çaprazlama 0,9, mutasyon 0,2, turnuva 3 |
| `aco` | adaylar yalnızca yapılabilir parçalar | kalan tüm parçalar aday | karınca 30, iterasyon 150, α 1, β 2, ρ 0,1 |

- **GA elitizmli/elitizmsiz** aynı koddur; fark yalnızca `elite_count` (0 = elitizmsiz). Aynı
  seed ile ikisi aynı başlangıç popülasyonundan başlar.
- Kısıtlı modda GA ve ACO geçersiz sıra **hiç üretmez**; testler, değerlendirilen her sırayı
  denetler.
- Açgözlü ve ACO bir adımın maliyetini `evaluate(..., partial=True)` ile ölçer (yarım sökme
  sırası); algoritmalar kendi maliyet hesabını yazmaz.

Seed 42 ile `compare` çıktısı (kısıtlı mod, sökme + takma). "Denenen", algoritmanın maliyetini
hesapladığı farklı tam sıra sayısıdır:

| Algoritma | Sunum bütçesi | Fark | Denenen | Tam bütçe | Fark | Denenen |
| --- | --- | --- | --- | --- | --- | --- |
| brute | 153,0 sn | %0,0 | 138.600 | 153,0 sn | %0,0 | 138.600 |
| greedy | 159,0 sn | %3,9 | 1 | 159,0 sn | %3,9 | 1 |
| ga_elitizmsiz | 159,0 sn | %3,9 | 151 | 153,0 sn | %0,0 | 678 |
| ga_elitizmli | 159,0 sn | %3,9 | 144 | 153,0 sn | %0,0 | 542 |
| aco | 153,0 sn | %0,0 | 31 | 153,0 sn | %0,0 | 140 |

138.600 geçerli sıranın 45'i optimumdur (153 sn). 15 farklı seed'de (1–15):

- **Tam bütçe:** iki GA ve ACO her seferinde optimumu bulur.
- **Sunum bütçesi:** ACO 13'ünde, elitizmsiz GA 5'inde, elitizmli GA 3'ünde bulur; kalanlarda
  159 veya 165 sn'de kalır (%3,9 veya %7,8).

Kısıtsız deneyde (ihlal cezası 20 sn, sunum bütçesi, seed 42) iki GA 195 ve 207 sn'de, 2 ihlalle
kalır; ACO 153 sn'yi ihlalsiz bulur.

## API

| Yöntem | Yol | İşlev |
| --- | --- | --- |
| GET | `/health` | Backend ayakta mı |
| GET | `/model` | Parçalar (İngilizce adlarıyla), öncelik kenarları, maliyet parametreleri, geçerli sıra sayısı |
| GET | `/algorithms` | Algoritmalar ve parametre şemaları (varsayılan, min, max, Türkçe ve İngilizce etiket) |
| POST | `/runs` | Bir veya birden çok algoritmayı başlatır, `run_id` döner (202) |
| GET | `/runs/{run_id}` | Son durum; bitenler için tam sonuç ve yakınsama geçmişi |
| DELETE | `/runs/{run_id}` | Çalışmayı durdurur |
| WS | `/runs/{run_id}/stream` | Canlı akış: `progress`, `done`, `error` |
| POST | `/evaluate` | Elle verilen bir sıranın geçerliliği ve maliyet dökümü |

- Hatalı istekler (bilinmeyen algoritma, aralık dışı parametre, tekrarlanan etiket, kısıtsız
  modda brute-force…) **422** ve Türkçe bir `detail` mesajıyla reddedilir; aynı anda en fazla
  4 çalışma olabilir (**429**).
- Bir çalışmadaki algoritmalar dönüşümlü ilerletilir: arayüzde aynı anda yarışırlar, ama her
  birinin süresi (`elapsed_s`) yalnızca kendi hesaplamasını ölçer.
- **Akış:** bağlantı başına saniyede en fazla 20 mesaj. Bir etiketin gönderilmemiş ilerlemeleri
  birleştirilir (yalnızca en sonuncusu gider). Algoritmalar 1 saniyenin altında bittiği için
  canlı eğri seyrektir; her etiketin `done` mesajı tam yakınsama geçmişini (`history`) taşır.
  Durdurma, `code: "cancelled"` alanlı bir `error` mesajıyla bildirilir. Her şey gönderilince
  bağlantı kapanır; bitmiş bir çalışmaya sonradan bağlanan da `done` mesajlarını alır.

## 3D model

`frontend/public/models/hk417a1.glb` **repoda yoktur**: satın alınmış bir modelden (CGTrader,
HK417A1, royalty-free lisans) türetilir ve lisans gereği yeniden dağıtılmaz. Dosya yalnızca
geliştirme bilgisayarında ve uygulamanın yayınlandığı sunucuda bulunur. Model yoksa arayüz
parçaları yer tutucu kutularla gösterir.

- Tek GLB, Draco sıkıştırmalı (~1,5 MB), dokular 1024 px.
- Birim metre, Y yukarı, namlu +X, silahın sağ tarafı +Z; silah orijinde ortalanmış.
- YAML'daki her parça için bir node (13 parça + sabit `govde`), adı YAML kimliğiyle birebir aynı;
  ayrıca menteşe node'u `ust_govde` (üst gövde).
- Her parçanın pivotu kendi merkezindedir. `kapak`, `kam_pimi`, `igne_pimi` ve `igne`,
  `kapak_tasiyici`'nin çocuklarıdır: taşıyıcıyla birlikte hareket eder, yolları ona göredir.
- Kaynak modelde olmayan iç parçalar (tampon, tampon yayı, kam pimi, iğne, iğne pimi ve pim
  gövdeleri) basit, düşük poligonlu şekillerle eklenmiştir.
- Sökme yolları YAML'da doğrusal hareket dizileri (yön × mesafe) olarak durur. Gerçek hareketi
  izlerler (ör. el kundağı önce namlu boyunca ileri kayar, sonra uzaklaşır) ve Blender'da çakışma
  denetimiyle doğrulanmıştır.
- Üst gövde, arka pim çıkınca ön pim ekseninde 55° açılır; ön pimle birlikte tamamen ayrılır.
  Yalnızca gösterimdir; sıraya ve maliyete etkisi yoktur.

## Arayüz

Ortada 3D model, solda parametreler, sağda canlı analiz, altta zaman çizelgesi. Frontend
algoritma ya da maliyet hesabı yapmaz; her şey backend'den gelir.

- **Algoritmalar:** her koşu için grafikteki çizgisini, tek satırlık bir özeti (ör. "20 birey ·
  30 nesil · 3 elit") ve dahil/hariç anahtarını taşıyan bir kutu. Kutuya basınca kendi satırında
  büyür ve o algoritmanın parametreleri açılır; seyrek kullanılanlar "Gelişmiş" altındadır.
- **Sabitler:** kapsam (sökme, takma veya ikisi), öncelik kuralları, hesaplama bütçesi (sunum
  veya tam) ve seed; tüm algoritmalar için ortaktır.
- **Canlı mod:** "Çalıştır" seçili algoritmaları başlatır; bitince en iyi sıra seçilir ve modelde
  oynatılır. Karşılaştırma tablosunda bir satır seçmek o sırayı oynatır.
- **Kayıt oynatma:** backend'e ulaşılamazsa uygulama `public/scenarios/` içindeki hazır
  sonuçlarla çalışır ve bunu üst çubukta belirtir.
- **Kısıtsız deney modu:** kuralı çiğneyen adımlar zaman çizelgesinde kırmızı ve uyarı
  ikonuyla işaretlenir; 3D'de parça yarı saydam kırmızı bir "hayalet" olarak geçer.
- **Klavye:** boşluk = oynat/duraklat, ←/→ = adım, 1–4 = hız (0,5×–4×), P = sunum modu
  (üst başlık ve paneller gizlenir, tam ekran, yazılar büyür; zaman çizelgesi sağda dikey bir
  panele geçer), C = sinematik kamera (sunum modunda; kamera sökülen parçayı kendi açısından
  çerçeveleyip takip eder; çekimler adım sırasından türetilir, rastgelelik yok).
- **Dil:** başlıktaki TR/EN seçici; ilk açılışta tarayıcı dili esas alınır.
- **Dar ekran:** 1024 px'in altında uygulamanın geniş ekranda açılması önerilir ("Bağlantıyı
  kopyala" ve "Yine de aç" seçenekleriyle).
- Çevrimdışı çalışır: CDN, uzak font veya uzak model yok.
