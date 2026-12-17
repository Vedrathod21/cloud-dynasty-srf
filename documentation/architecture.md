# SRF-001 Architecture Overview
## Cloud Dynasty Research Prototype

```mermaid
flowchart LR
    subgraph Edge["Edge Layer"]
        U[User Phone]
        R[Relay Phone]
    end

    subgraph Gateway["Gateway Layer"]
        G[Linux Gateway<br/>DTN Queue]
    end

    subgraph Farm["Compute Layer"]
        W[GPU Worker<br/>Mock / ComfyUI]
    end

    U -->|Wi-Fi Direct / BLE<br/>Bundle| R
    R -->|Store-Carry-Forward| G
    G -->|Job Package| W
    W -->|Compressed Result| G
    G -->|Return Bundle| R
    R -->|Delivery| U
```

### Key Modules

| Module | Path | Responsibility |
|--------|------|----------------|
| Identity | `security/identity.py` | Ed25519 node keys, signatures |
| Bundle / DTN | `networking/bundle.py` | Chunking, persistent queue, BPv7-inspired |
| Job Registry | `backend/job.py` | Job lifecycle state machine |
| Worker | `render_farm/worker.py` | Placeholder image generation |
| Node Agent | `linux_node/agent.py` | Orchestrates DTN + jobs + rendering |
| Demo | `demo/run_e2e.py` | Full pipeline demonstration |

### Verified Path

`User Phone → Relay → Render Farm → Result → User Phone`  
with automatic store-and-forward and SHA-256 integrity.
