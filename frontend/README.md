# frontend

React + Vite + TypeScript + React Three Fiber arayüzü. Yol haritasının 5. aşamasında kurulacak.
Kurallar için kök dizindeki `CLAUDE.md` dosyasına bakın.

Şimdilik yalnızca API tipleri üretilir. `src/api/schema.d.ts` elle düzenlenmez:

```bash
pnpm install
pnpm gen:api   # backend http://127.0.0.1:8000 adresinde açık olmalı
```
