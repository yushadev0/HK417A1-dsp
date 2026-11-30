# MPT-76 Sökme/Takma Sırası Optimizasyonu

MPT-76'nın sahada sökme ve takma sırasını bir öncelik grafı üzerinde optimize eden ve sonucu
3D model üzerinde gösteren ders projesi.

> **Varsayım notu:** MPT-76'nın resmi sahada sökme sırası açık kaynakta yok. Bu projedeki
> parça ve öncelik modeli, AR tipi gövde ve kısa stroklu piston mimarisinden **türetilmiştir**;
> resmi bir sıra değildir. Süre ve ceza değerleri tahminidir. 3D görsel, aynı AR-10 ailesinden
> **HK417A1** modelidir; içte kalan küçük parçalar basitleştirilerek eklenmiştir.

Proje yönergesi: [`docs/PROJE_YONERGESI.md`](docs/PROJE_YONERGESI.md)

## Durum

| Aşama | İçerik | Durum |
| --- | --- | --- |
| 1. Veri ve çekirdek | `mpt76.yaml`, graf, maliyet fonksiyonu, brute-force, CLI | ✅ |
| 2. Algoritmalar | açgözlü, GA (elitizmli/elitizmsiz), ACO | ✅ |
| 3. API | REST, WebSocket akışı, OpenAPI'den TS tipleri | ✅ |
| 4. 3D model | GLB, node adları = YAML kimlikleri | ✅ (yerelde) |
| 5. Frontend | sahne, paneller, zaman çizelgesi, yakınsama grafiği | — |
| 6. Sunum cilası | sunum modu, hazır senaryolar, çevrimdışı prova | — |

## Kurulum ve çalıştırma

Gereksinimler: [uv](https://docs.astral.sh/uv/) (Python 3.11+), Node.js ve pnpm (TS tipleri için).
Frontend arayüzü 5. aşamada eklenecek.

```bash
cd backend
uv sync
uv run pytest                              # testler
uv run ruff check . && uv run ruff format .

uv run python -m dsp.cli info              # parçalar ve geçerli sıra sayısı
uv run python -m dsp.cli run --algo brute  # kesin optimum, adım adım döküm
uv run python -m dsp.cli run --algo brute --mode disassembly --out ../sonuc.json
uv run python -m dsp.cli run --algo ga --label ga_elitizmsiz --param elite_count=0
uv run python -m dsp.cli compare --seed 42 # tüm algoritmalar, optimuma göre fark (%)

uv run uvicorn dsp.api.main:app --reload --port 8000   # API; Swagger: http://localhost:8000/docs
uv run python -m dsp.cli watch <run_id>               # çalışan bir işi terminalden canlı izle
```

API tiplerini yeniden üretmek için (backend açıkken):

```bash
cd frontend
pnpm install
pnpm gen:api     # → src/api/schema.d.ts
```

Kök dizinden `make test`, `make lint` ve `make dev` de kullanılabilir. Makefile kabuktan
bağımsızdır (cmd, PowerShell ve bash'te aynı çalışır). Windows'ta make kurulumu:

```powershell
winget install --id ezwinports.make -e
```

CLI seçenekleri: `--mode` (`disassembly`, `assembly`, `disassembly+assembly`),
`--constraints` (`precedence`, `none`), `--violation-penalty`, `--include-body`, `--seed`,
`--param AD=DEĞER`, `--out`.

## Mimari

```
backend/
  data/mpt76.yaml        TEK doğruluk kaynağı: parçalar, öncelikler, süreler, sökme vektörleri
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
frontend/                React + R3F arayüzü (5. aşama)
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
  cezalıdır). Ceza bilerek yüksek tutuldu (10 sn): sahada dal değiştirmek hata riskidir.
- **İhlal:** bir adım, önce çıkması gereken bir parça çıkmadan yapılmışsa (yalnızca kısıtsız deney modunda oluşur).
- Sökme ve takma fazları temiz başlar; fazlar arası geçişte ceza yoktur.

Mevcut modelde **138.600** geçerli sıra var; brute-force hepsini birkaç saniyede dener.
Kısıtsız modda (13! ≈ 6,2 milyar sıra) veya geçerli sıra sayısı eşiği aştığında açık bir
mesajla reddeder.

## Algoritmalar

Hepsi aynı arayüzü uygular ve her iterasyonda o ana kadarki en iyi sırayı (`best_cost`) ile
o iterasyonun en iyisini (`current_cost`) bildirir. Rastgelelik yalnızca `seed`'den türetilen
yerel `numpy.random.Generator` ile; aynı seed her zaman aynı sonucu verir.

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

Seed 42 ile `compare` çıktısı (kısıtlı mod, sökme + takma):

| Algoritma | En iyi | Fark |
| --- | --- | --- |
| brute | 181,0 sn | %0,0 |
| greedy | 187,0 sn | %3,3 |
| ga_elitizmsiz | 181,0 sn | %0,0 |
| ga_elitizmli | 181,0 sn | %0,0 |
| aco | 181,0 sn | %0,0 |

15 farklı seed'de elitizmli GA ve ACO her seferinde optimumu bulur; elitizmsiz GA 12'sinde
bulur, kalanlarda %3,3 farkla kalır.

## API

| Yöntem | Yol | İşlev |
| --- | --- | --- |
| GET | `/health` | Backend ayakta mı |
| GET | `/model` | Parçalar, öncelik kenarları, maliyet parametreleri, geçerli sıra sayısı |
| GET | `/algorithms` | Algoritmalar ve parametre şemaları (varsayılan, min, max, Türkçe etiket) |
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

`frontend/public/models/mpt76.glb` **repoda yoktur**: satın alınmış bir modelden (CGTrader,
HK417A1, royalty-free lisans) türetilir ve lisans gereği yeniden dağıtılmaz. Dosya yalnızca
geliştirme bilgisayarında ve uygulamanın yayınlandığı sunucuda bulunur. Model yoksa arayüz
eksik parçaları yer tutucu kutularla gösterir.

- Tek GLB, Draco sıkıştırmalı (~1,5 MB), dokular 1024 px.
- Birim metre, Y yukarı, namlu +X, silahın sağ tarafı +Z; silah orijinde ortalanmış.
- 14 node: YAML'daki 13 parça + sabit `govde`. Node adları YAML kimlikleriyle birebir aynıdır.
- Her parçanın pivotu kendi merkezindedir. `kapak`, `kam_pimi`, `igne_pimi` ve `igne`,
  `kapak_tasiyici`'nin çocuklarıdır: taşıyıcıyla birlikte hareket eder, sökme yönleri ona göredir.
- Kaynak modelde olmayan iç parçalar (tampon, tampon yayı, kam pimi, iğne, iğne pimi ve pim
  gövdeleri) basit, düşük poligonlu şekillerle eklenmiştir.
- Sökme yönleri ve mesafeleri YAML'dadır; patlatılmış görünümde parçalar birbirini örtmeyecek
  şekilde ayarlanmıştır.
