"""Öncelik grafı: kurulum, döngü kontrolü, takma grafı ve sıra yardımcıları.

Kenar (a, b): "a, b'den önce gelmeli" demektir. Sökme grafı YAML'daki `after` alanlarından
kurulur; takma grafı bu kenarlar ters çevrilerek türetilir.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Sequence

import networkx as nx

from dsp.core.model import Model


class GraphError(ValueError):
    """Öncelik grafı geçersiz (ör. döngü içeriyor)."""


class PrecedenceGraph:
    """Değiştirilemez, döngüsüz öncelik grafı.

    Düğüm sırası (`nodes`) deterministiktir; topolojik sıralar bu sıraya göre üretilir.
    """

    __slots__ = ("_digraph", "_index", "_nodes", "_pred_masks")

    def __init__(self, nodes: Sequence[str], edges: Iterable[tuple[str, str]]) -> None:
        self._nodes: tuple[str, ...] = tuple(nodes)
        if len(set(self._nodes)) != len(self._nodes):
            raise GraphError("Düğüm kimlikleri tekrarlanıyor")
        self._index = {node: i for i, node in enumerate(self._nodes)}

        g = nx.DiGraph()
        g.add_nodes_from(self._nodes)
        for a, b in edges:
            if a not in self._index or b not in self._index:
                raise GraphError(f"Kenar bilinmeyen düğüme işaret ediyor: {a} -> {b}")
            g.add_edge(a, b)
        if not nx.is_directed_acyclic_graph(g):
            cycle = " -> ".join(a for a, _ in nx.find_cycle(g))
            raise GraphError(f"Öncelik grafında döngü var: {cycle}")
        self._digraph = g

        self._pred_masks: tuple[int, ...] = tuple(
            sum(1 << self._index[p] for p in g.predecessors(node)) for node in self._nodes
        )

    @classmethod
    def from_model(cls, model: Model, *, include_body: bool = False) -> PrecedenceGraph:
        """YAML modelinden sökme grafını kurar. Gövde yalnızca `include_body` ile dahil edilir."""
        parts = [p for p in model.parts if include_body or not p.body]
        nodes = [p.id for p in parts]
        edges = [(before, p.id) for p in parts for before in p.after]
        return cls(nodes, edges)

    # --- temel özellikler ----------------------------------------------------------------

    @property
    def nodes(self) -> tuple[str, ...]:
        return self._nodes

    @property
    def edges(self) -> tuple[tuple[str, str], ...]:
        return tuple(
            sorted(self._digraph.edges, key=lambda e: (self._index[e[0]], self._index[e[1]]))
        )

    def __len__(self) -> int:
        return len(self._nodes)

    def predecessors(self, node: str) -> tuple[str, ...]:
        """`node`dan önce gelmesi gereken düğümler (doğrudan)."""
        return tuple(n for n in self._nodes if self._digraph.has_edge(n, node))

    def reversed(self) -> PrecedenceGraph:
        """Takma grafı: tüm kenarlar ters çevrilir."""
        return PrecedenceGraph(self._nodes, ((b, a) for a, b in self._digraph.edges))

    def to_networkx(self) -> nx.DiGraph:
        """Grafın bir kopyası (dışarıdan değiştirilse de bu nesneyi etkilemez)."""
        return self._digraph.copy()

    # --- sıra yardımcıları ---------------------------------------------------------------

    def check_permutation(self, sequence: Sequence[str], *, partial: bool = False) -> None:
        """Sıra, grafın düğümlerinin tam bir permütasyonu değilse `ValueError` fırlatır.

        `partial=True` ise sıranın bir önek olmasına izin verilir: her düğüm en fazla bir kez
        ve yalnızca bilinen düğümler.
        """
        seen = set(sequence)
        unknown = sorted(seen - set(self._nodes))
        if unknown or len(seen) != len(sequence):
            raise ValueError(
                f"Sıra bilinmeyen veya tekrarlanan parça içeriyor (bilinmeyen: {unknown})"
            )
        if not partial and len(sequence) != len(self._nodes):
            missing = sorted(set(self._nodes) - seen)
            raise ValueError(f"Sıra tüm parçaları tam olarak bir kez içermeli (eksik: {missing})")

    def successors(self, node: str) -> tuple[str, ...]:
        """`node`dan sonra gelmesi gereken düğümler (doğrudan)."""
        return tuple(n for n in self._nodes if self._digraph.has_edge(node, n))

    def available(self, done: Iterable[str]) -> tuple[str, ...]:
        """`done` sökülmüşken kural çiğnemeden yapılabilecek adımlar (düğüm sırasıyla)."""
        mask = 0
        for node in done:
            mask |= 1 << self._index[node]
        return tuple(
            node
            for i, node in enumerate(self._nodes)
            if not mask & (1 << i) and mask & self._pred_masks[i] == self._pred_masks[i]
        )

    def violated_steps(self, sequence: Sequence[str], *, partial: bool = False) -> tuple[bool, ...]:
        """Her adım için: önündeki parçalardan biri henüz sökülmeden mi yapıldı?"""
        self.check_permutation(sequence, partial=partial)
        done = 0
        flags: list[bool] = []
        for node in sequence:
            i = self._index[node]
            mask = self._pred_masks[i]
            flags.append(done & mask != mask)
            done |= 1 << i
        return tuple(flags)

    def count_violations(self, sequence: Sequence[str]) -> int:
        """Kuralı çiğneyen adım sayısı."""
        return sum(self.violated_steps(sequence))

    def is_valid(self, sequence: Sequence[str]) -> bool:
        """Sıra bir permütasyon ve hiçbir öncelik kuralını çiğnemiyor mu?"""
        try:
            return self.count_violations(sequence) == 0
        except ValueError:
            return False

    def count_topological_orders(self) -> int:
        """Geçerli sıra (topolojik sıralama) sayısı; alt küme üzerinde dinamik programlama."""
        n = len(self._nodes)
        full = (1 << n) - 1
        ways = [0] * (1 << n)
        ways[0] = 1
        for done in range(full):
            w = ways[done]
            if w == 0:
                continue
            for i in range(n):
                bit = 1 << i
                if not done & bit and done & self._pred_masks[i] == self._pred_masks[i]:
                    ways[done | bit] += w
        return ways[full]

    def iter_topological_orders(self) -> Iterator[tuple[str, ...]]:
        """Tüm geçerli sıraları deterministik (sözlük) sırayla üretir."""
        n = len(self._nodes)
        full = (1 << n) - 1
        nodes = self._nodes
        preds = self._pred_masks
        prefix: list[str] = []

        def walk(done: int) -> Iterator[tuple[str, ...]]:
            if done == full:
                yield tuple(prefix)
                return
            for i in range(n):
                bit = 1 << i
                if not done & bit and done & preds[i] == preds[i]:
                    prefix.append(nodes[i])
                    yield from walk(done | bit)
                    prefix.pop()

        yield from walk(0)
