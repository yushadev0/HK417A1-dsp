"""WebSocket akışı: bir çalışmanın ilerlemesini hız sınırıyla gönderir.

Kurallar:
- Bağlantı başına saniyede en fazla `MAX_MESSAGES_PER_SECOND` mesaj.
- Bir etiketin gönderilmemiş ilerlemeleri birleştirilir: yalnızca en sonuncusu gider. Etiketler
  arasında sırayla gönderilir; böylece hızlı bir algoritma diğerlerini boğmaz.
- Bir etiket bittiğinde tek bir `done` mesajı gider; tam sonucu ve yakınsama geçmişini taşır.
- Hata veya durdurma `error` mesajıyla bildirilir. Her şey gönderilince fonksiyon döner.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

from dsp.api.jobs import LabelView, Run
from dsp.api.schemas import DoneMessage, ErrorMessage, ProgressMessage, dump

MAX_MESSAGES_PER_SECOND = 20
INTERVAL_S = 1.0 / MAX_MESSAGES_PER_SECOND

Send = Callable[[dict[str, Any]], Awaitable[None]]


async def pump(run: Run, send: Send, *, interval: float = INTERVAL_S) -> None:
    sent_seq: dict[str, int] = {}
    finished: set[str] = set()
    cursor = 0

    while True:
        view = run.view()
        labels = view.labels
        message = None
        for offset in range(len(labels)):
            lv = labels[(cursor + offset) % len(labels)]
            message = _next_message(lv, sent_seq, finished)
            if message is not None:
                cursor = (cursor + offset + 1) % len(labels)
                break

        if message is not None:
            await send(message)
            await asyncio.sleep(interval)
            continue
        if view.status != "running" and len(finished) == len(labels):
            return
        await asyncio.sleep(interval)


def _next_message(
    lv: LabelView, sent_seq: dict[str, int], finished: set[str]
) -> dict[str, Any] | None:
    if lv.label in finished:
        return None
    if lv.status == "done" and lv.result is not None:
        finished.add(lv.label)
        return dump(DoneMessage(label=lv.label, algorithm=lv.algorithm, result=lv.result))
    if lv.status == "cancelled":
        finished.add(lv.label)
        return dump(ErrorMessage(label=lv.label, code="cancelled", message="Çalışma durduruldu"))
    if lv.status == "error":
        finished.add(lv.label)
        return dump(
            ErrorMessage(label=lv.label, code="failed", message=lv.error or "Bilinmeyen hata")
        )
    p = lv.progress
    if p is not None and lv.seq > sent_seq.get(lv.label, 0):
        sent_seq[lv.label] = lv.seq
        return dump(
            ProgressMessage(
                label=lv.label,
                algorithm=lv.algorithm,
                iteration=p.iteration,
                best_cost=p.best_cost,
                current_cost=p.current_cost,
                evaluations=p.evaluations,
                violations=p.violations,
                best_sequence=list(p.best_sequence),
                elapsed_s=round(lv.elapsed_s, 6),
            )
        )
    return None
