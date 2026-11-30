# MPT-76 Sökme/Takma Sırası Optimizasyonu

MPT-76'nın sahada sökme ve takma sırasını bir öncelik grafı üzerinde optimize eden ve sonucu
3D model üzerinde gösteren ders projesi.

> **Varsayım notu:** MPT-76'nın resmi sahada sökme sırası açık kaynakta yok. Bu projedeki
> parça ve öncelik modeli, AR tipi gövde ve kısa stroklu piston mimarisinden **türetilmiştir**;
> resmi bir sıra değildir. Süre ve ceza değerleri tahminidir.

Proje yönergesi: [`docs/PROJE_YONERGESI.md`](docs/PROJE_YONERGESI.md)

## Durum

| Aşama | İçerik | Durum |
| --- | --- | --- |
| 1. Veri ve çekirdek | `mpt76.yaml`, graf, maliyet fonksiyonu, brute-force, CLI | ✅ |
| 2. Algoritmalar | açgözlü, GA (elitizmli/elitizmsiz), ACO | — |
| 3. API | REST, WebSocket akışı, OpenAPI'den TS tipleri | — |
| 4. 3D model | GLB, node adları = YAML kimlikleri | — |
| 5. Frontend | sahne, paneller, zaman çizelgesi, yakınsama grafiği | — |
| 6. Sunum cilası | sunum modu, hazır senaryolar, çevrimdışı prova | — |

## Kurulum ve çalıştırma

Gereksinimler: [uv](https://docs.astral.sh/uv/) (Python 3.11+). Frontend 5. aşamada eklenecek.

```bash
cd backend
uv sync
uv run pytest                              # testler
uv run ruff check . && uv run ruff format .

uv run python -m dsp.cli info              # parçalar ve geçerli sıra sayısı
uv run python -m dsp.cli run --algo brute  # kesin optimum, adım adım döküm
uv run python -m dsp.cli run --algo brute --mode disassembly --out ../sonuc.json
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
- **Dal cezası:** ardışık iki adım farklı dallardaysa (A alt gövde, B kapama, C gaz). Dalı
  olmayan ortak parçalara (`sarjor`, `arka_pim`, `on_pim`) geçiş cezasızdır.
- **İhlal:** bir adım, önce çıkması gereken bir parça çıkmadan yapılmışsa (yalnızca kısıtsız deney modunda oluşur).
- Sökme ve takma fazları temiz başlar; fazlar arası geçişte ceza yoktur.

Mevcut modelde **138.600** geçerli sıra var; brute-force hepsini birkaç saniyede dener.
Kısıtsız modda (13! ≈ 6,2 milyar sıra) veya geçerli sıra sayısı eşiği aştığında açık bir
mesajla reddeder.
