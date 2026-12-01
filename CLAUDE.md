# CLAUDE.md — HK417A1 Sökme/Takma Sırası Optimizasyonu

Bu dosya, bu repoda çalışan Claude için kalıcı talimatlardır. Kararların gerekçesi proje yönergesindedir; burada yalnızca uyulacak kurallar var.

## Proje özeti

Ders projesi. HK417A1'in sahada sökme/takma sırası bir öncelik grafı üzerinde optimize edilir ve sonuç gerçek bir 3D model üzerinde canlı gösterilir. Ürün bir **sınıf sunumunda** kullanılacak: güvenilirlik ve anlaşılırlık, özellik sayısından önemlidir.

- `backend/` — headless Python (FastAPI). Hesaplamanın tamamı burada.
- `frontend/` — React + Vite + TypeScript + React Three Fiber. Yalnızca gösterim.
- İkisi yalnızca HTTP (REST) ve WebSocket üzerinden konuşur. Frontend hiçbir zaman algoritma mantığı içermez.

Önemli varsayım: HK417A1'in resmi sökme sırası açık kaynakta yok. Model, AR tipi gövde ve kısa stroklu piston mimarisinden türetilmiştir. Bu not README'de kalmalıdır; kaldırma. (Arayüzden kullanıcının isteğiyle kaldırıldı.)

## Komutlar

```bash
make dev                      # backend + frontend birlikte
make test                     # backend + frontend testleri

# backend
cd backend
uv sync
uv run uvicorn dsp.api.main:app --reload --port 8000
uv run pytest
uv run ruff check . && uv run ruff format .
uv run python -m dsp.cli run --algo ga --seed 42 --out ../frontend/public/scenarios/ga.json

# frontend
cd frontend
pnpm install
pnpm dev
pnpm test
pnpm lint
pnpm gen:api                  # OpenAPI'den TS tiplerini yeniden üretir (backend açık olmalı)
```

Bir işi "bitti" saymadan önce ilgili testleri ve lint'i çalıştır. Başarısız test varken bitti deme.

## Klasör yapısı

```
backend/
  data/hk417a1.yaml      # TEK doğruluk kaynağı: parçalar, öncelikler, maliyetler, sökme vektörleri
  dsp/core/              # graph.py, cost.py
  dsp/algorithms/        # brute.py, greedy.py, ga.py, aco.py
  dsp/api/               # main.py, schemas.py, jobs.py
  dsp/cli.py
  tests/
frontend/
  public/models/hk417a1.glb
  public/scenarios/*.json   # çevrimdışı hazır sonuçlar
  src/scene/  src/panels/  src/api/  src/store/  src/ui/
```

## Veri ve isimlendirme kuralları

- Parça kimlikleri `snake_case` ve ASCII'dir (`kapak_tasiyici`, `kam_pimi`). Türkçe karakter yok.
- Kimlikler yalnızca `hk417a1.yaml`'da tanımlanır. Kodda parça listesi elle yazılmaz; YAML'dan veya `/model` uç noktasından okunur.
- GLB'deki her sökülebilir node'un adı YAML'daki ID ile **birebir aynıdır**. Eşleştirme yalnızca isimle yapılır.
- Takma grafı ayrı yazılmaz; sökme grafının kenarları ters çevrilerek üretilir.
- Sökme yönü vektörü ve mesafesi YAML'da tutulur, Blender'da değil.

## İki dil (Türkçe / İngilizce)

- Arayüz iki dillidir. Yeni bir arayüz metni `frontend/src/i18n/strings.ts`'e **iki dilde birden** eklenir (`en` sözlüğü eksik anahtarda derlenmez); bileşende `useT()` ile okunur. Bileşene düz metin yazma.
- Veriden gelen görünen adların İngilizcesi verinin yanındadır: YAML'da `name_en`, `assumption_en`, `branches_en`; algoritma ve parametre tanımlarında `label_en`, `description_en`; senaryolarda `title_en`, `description_en`. Yeni parça, parametre veya senaryo eklerken bunları da yaz (backend testi eksik İngilizceyi yakalar). Frontend'de `pick(tr, en)` ile seçilir.
- Sayılar `ui/format.ts` ile dile göre biçimlenir (`184,5 sn` / `184.5 s`).
- Kod yorumları, `docs/` ve backend hata mesajları Türkçe kalır. README İngilizcedir; Türkçesi `README.tr.md`'dir ve ikisi birlikte güncellenir.

## Backend kuralları

- Python 3.11+, tam tip ipuçları, Ruff ile format. Global değiştirilebilir durum yok.
- Maliyet yalnızca `core/cost.py` içindeki tek fonksiyonla hesaplanır. Algoritmalar kendi maliyet hesabını yazmaz.
- Her algoritma aynı arayüzü uygular: `run(problem, params, seed) -> Iterator[Progress]`. Her iterasyonda o ana kadarki en iyi sırayı, maliyeti ve ihlal sayısını yield eder.
- Rastgelelik yalnızca `seed`'den türetilen yerel `numpy.random.Generator` ile. Aynı seed her zaman aynı sonucu vermeli; bunu bozan değişiklik hatadır.
- **GA elitizmli ve elitizmsiz** aynı koddur; fark yalnızca `elite_count` (0 = elitizmsiz). İki ayrı GA sınıfı yazma.
- **İki mod vardır:**
  - `constraints: "precedence"` (varsayılan): GA/ACO yalnızca geçerli sıra üretir. Geçersiz sıraya ceza vermek yerine hiç oluşturma (öncelik korumalı operatörler).
  - `constraints: "none"` (deney modu): her permütasyon geçerlidir. Graf yalnızca `violations` saymak için kullanılır. `violation_penalty` (0 = serbest) ve `include_body` parametreleri bu modda anlamlıdır. GA standart permütasyon operatörlerine (OX, swap/insert) geçer.
- Brute-force, geçerli sıra sayısı eşiği aşarsa (ve kısıtsız modda her zaman) açık bir hata mesajıyla reddeder. Sessizce uzun süre çalışmaz.
- WebSocket akışı saniyede en fazla ~20 mesajla sınırlanır.

## API kuralları

- Şemalar Pydantic v2 ile `api/schemas.py`'de. Uç nokta eklerken veya değiştirirken frontend tiplerini `pnpm gen:api` ile yeniden üret; elle TS tipi yazma.
- Akış mesajları üç türdür: `progress`, `done`, `error`. Yeni tür eklemeden önce sor.
- Her `progress` mesajı `label` alanı taşır (ör. `ga_elitizmli`, `ga_elitizmsiz`); aynı algoritmanın iki koşusu bu alanla ayrılır.

## Frontend kuralları

- TypeScript `strict`. `any` yok.
- Durum Zustand'da, sunucu verisi TanStack Query'de. Bileşen içinde fetch yazma.
- **Çevrimdışı çalışmalı:** CDN, uzak font veya uzak model yok. Her şey `public/` veya `node_modules` içinden gelir.
- Backend'e ulaşılamazsa uygulama çökmez; `public/scenarios/` içindeki hazır sonuçlarla "kayıt oynatma" moduna geçer ve bunu ekranda sade bir etiketle belirtir.
- Açılışta YAML ID'leri ile GLB node'ları karşılaştırılır. Eksik parça yer tutucu bir kutuyla gösterilir ve konsola uyarı yazılır.
- 3D sahne sunum bilgisayarında en az 60 FPS hedefler. Post-processing ve gölgeler kapatılabilir olmalı.

## Arayüz ve tasarım ilkeleri

Arayüzde tasarım kararı verirken veya bileşen yazarken **`apple-design` skill'ini yükle ve ona uy.** Aşağıdaki kurallar o skill'le birlikte geçerlidir; çelişirse bu dosyadaki projeye özel kurallar önceliklidir.

Temel ilke: **Model sahnenin yıldızıdır, arayüz ona hizmet eder.** İzleyici bir bakışta neyin olduğunu anlamalı.

**Netlik**
- Her ekranda tek bir birincil eylem vardır (ör. "Çalıştır"). Birincil buton tek ve belirgin; diğerleri ikincil stilde.
- Her kontrolün kısa bir etiketi vardır (Türkçe ve İngilizce). Teknik parametre adları (`elite_count`) etiketin altında küçük ve ikincil renkte gösterilebilir.
- Sayılar tabular (eşit genişlikli) rakamlarla, birimiyle yazılır: `184,5 sn`, `%2,3`.
- Durum her zaman görünür: çalışıyor, bitti, hata, kayıt oynatma.

**Sadelik**
- Ekranda aynı anda yalnızca gerekenler görünür. İleri düzey parametreler varsayılan olarak kapalı bir "Gelişmiş" bölümündedir.
- Kenarlık yerine boşlukla grupla. Gradient, gölge yığını, gereksiz ikon, dekoratif animasyon yok.
- Kart içinde kart yok. Panel başına en fazla iki hiyerarşi seviyesi.

**Görsel sistem**
- Yazı tipi: sistem fontu (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif`). Inter kullanılırsa yerelde paketlenir.
- Yazı ölçeği sınırlı ve sabit: 12 / 14 / 17 / 22 / 28 px. Ağırlıklar: 400, 500, 600.
- Boşluk 4 px tabanlı ölçekle (4, 8, 12, 16, 24, 32). Rastgele değer yok.
- Köşe yarıçapı: kontroller 8 px, paneller 12 px.
- Renkler semantik ve tasarım token'larıyla (`src/ui/tokens.ts`). Hex değerini bileşene doğrudan yazma.
  - Tek vurgu rengi (aktif parça, birincil buton, seçili algoritma).
  - **Kırmızı yalnızca ihlal ve hata içindir.** Başka hiçbir şey kırmızı olmaz.
  - Her algoritmanın grafikte sabit bir rengi vardır; elitizmli/elitizmsiz GA aynı renk ailesinde, biri düz biri kesikli çizgi.
- Tek tema: açık (siyah model koyu zeminde kayboluyordu; koyu tema kaldırıldı). Metin kontrastı en az WCAG AA. Renkler `tokens.ts`'teki `palette`'ten gelir.

**Hareket**
- Animasyon yalnızca bilgi taşır: parça hareketi, aktif adım vurgusu, panel açılıp kapanması.
- Arayüz geçişleri 200–300 ms, yumuşak easing. Parça animasyon süreleri maliyet modelindeki sürelerle orantılıdır.
- `prefers-reduced-motion` açıksa arayüz geçişleri anında olur; parça animasyonu kısaltılır ama kaldırılmaz.

**Sunum modu**
- `P` tuşu üst başlığı ve yan panelleri gizler; tam ekran; yazı ölçeği bir kademe büyür (en küçük metin 17 px).
- Zaman çizelgesi sağda yüzen, yukarıdan aşağı akan bir panele geçer; durum ve çıkış da orada kalır.
- "Sinematik" seçeneği: oynarken kamera sökülen parçayı kendi açısından çerçeveler ve takip eder. Çekimler adım sırasından türetilir (rastgelelik yok); hareket azaltma açıksa kesme geçiş kullanılır.
- Klavye: boşluk = oynat/duraklat, ←/→ = önceki/sonraki adım, `1`–`4` = oynatma hızı, `C` = sinematik (sunum modunda).
- Hiçbir bilgi yalnızca hover ile erişilebilir olmamalı; projektörde fare yoktur.

**Erişilebilirlik**
- Tüm etkileşimli öğeler klavyeyle erişilebilir ve görünür odak halkası taşır.
- Renk tek başına anlam taşımaz: ihlal kırmızısının yanında ikon veya metin de bulunur.

## Yapma

- Frontend'e algoritma veya maliyet mantığı koyma.
- Parça listesini, öncelikleri veya süreleri koda gömme.
- Seed'i bozan rastgelelik (`random` modülü, `Math.random`) kullanma.
- Yeni bağımlılığı sormadan ekleme.
- README'deki varsayım notunu kaldırma veya sırayı "resmi sıra" diye sunma.
- Detaylı (usta seviyesi) sökme, fizik simülasyonu veya çarpışma tespiti ekleme; kapsam dışı.
