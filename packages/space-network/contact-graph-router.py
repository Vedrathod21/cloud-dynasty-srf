#!/usr/bin/env python3
"""
SRF-001 Predictive Contact-Graph Router (CGR) — Milestone 10 Research Reference
Implements Earliest-Arrival Dijkstra over a CCSDS / IETF RFC 9171 (BPv7) orbital contact plan,
supporting 10 Gbps Optical Inter-Satellite Links (OISL) for space-to-space regional failover.
"""

import heapq
import json
import sys
from typing import Dict, List, Tuple

CONTACT_PLAN = [
    ("remote-spiti-in", "leo-sat-01", 28, "ground_uplink"),
    ("leo-sat-01", "gs-leh", 26, "ground_downlink"),
    ("leo-sat-01", "gs-bengaluru", 34, "ground_downlink"),
    ("leo-sat-01", "leo-sat-02", 22, "oisl_laser"),
    ("leo-sat-02", "gs-singapore", 30, "ground_downlink"),
    ("leo-sat-01", "leo-sat-04", 25, "oisl_laser"),
    ("leo-sat-04", "gs-svalbard", 22, "ground_downlink"),
]


def route_cgr(origin: str, destination: str, offline_nodes: set[str] | None = None) -> Dict:
    offline = offline_nodes or set()
    adj: Dict[str, List[Tuple[str, int, str]]] = {}
    for src, dst, ms, kind in CONTACT_PLAN:
        adj.setdefault(src, []).append((dst, ms, kind))

    pq: List[Tuple[int, str, List[str], int]] = [(0, origin, [origin], 0)]
    best: Dict[str, int] = {origin: 0}

    while pq:
        cost, node, path, oisl = heapq.heappop(pq)
        if node == destination:
            return {
                "reachable": True,
                "path": path,
                "total_latency_ms": cost,
                "oisl_hops": oisl,
            }
        if cost > best.get(node, 10**9):
            continue
        for nxt, ms, kind in adj.get(node, []):
            if nxt in offline:
                continue
            ncost = cost + ms
            if ncost < best.get(nxt, 10**9):
                best[nxt] = ncost
                heapq.heappush(pq, (ncost, nxt, path + [nxt], oisl + (1 if kind == "oisl_laser" else 0)))

    return {"reachable": False, "path": [], "total_latency_ms": -1, "oisl_hops": 0}


if __name__ == "__main__":
    origin = sys.argv[1] if len(sys.argv) > 1 else "remote-spiti-in"
    dest = sys.argv[2] if len(sys.argv) > 2 else "gs-svalbard"
    print(json.dumps(route_cgr(origin, dest, offline_nodes={"gs-bengaluru", "gs-leh"}), indent=2))
