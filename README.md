# SRF-001 · Sneakernet Render Farm
### Cloud Dynasty Research Prototype — Extended Milestone Pack

**Project Codename:** SRF-001  
**Brand:** Cloud Dynasty  
**Tagline:** Beyond Boundaries. Beyond Time.

---

## What This Package Contains

### Core (previously verified)
- DTN-inspired Bundle Protocol (chunking, persistent queues, Ed25519 signatures)
- Job lifecycle state machine
- Multi-hop store-and-forward mesh simulation
- Mock / Diffusers-ready AI image worker
- End-to-end demo + pytest suite

### New in this milestone pack
1. **Native Android Client Skeleton** (`android-client/`)
   - BLE discovery & advertising (SRF service UUID)
   - Wi-Fi Direct group formation & TCP bundle transfer
   - Ready for Room + WorkManager local queue integration

2. **Diffusers / ComfyUI Integration** (`render_farm/diffusers_worker.py` + `comfyui/`)
   - Hugging Face Diffusers pipeline (CUDA or CPU)
   - Automatic fallback to deterministic placeholder
   - Sample ComfyUI workflow JSON for production swap-in

3. **Satellite Link Emulator** (`satellite_gateway/emulator/`)
   - Configurable latency, jitter, packet loss, bandwidth
   - LEO-style periodic contact windows
   - Pure software — no RF

4. **India Regulatory Path** (`documentation/regulatory/india_satcom_path.md`)
   - DoT / WPC / IN-SPACe / TRAI status summary (Dec 2026)
   - Recommended sequence before any real terminal

---

## Quick Start

```bash
pip install -r requirements.txt

# Core e2e (placeholder renderer)
SRF_USE_DIFFUSERS=0 python -m demo.run_e2e

# Full test suite
SRF_USE_DIFFUSERS=0 pytest tests/ -v

# Optional: try real Diffusers (requires torch + model download)
# pip install torch diffusers transformers accelerate
# SRF_USE_DIFFUSERS=1 python -m demo.run_e2e
```

Android client: open `android-client/` in Android Studio, build `assembleDebug`.

---

## Architecture (updated)

```
Android (BLE + Wi-Fi Direct)
        ↓
Relay / Linux DTN Node
        ↓
[Satellite Link Emulator]  ← high latency / intermittent
        ↓
GPU Worker (Diffusers or ComfyUI)
        ↓
Result returns via same path
```

---

## Licence & Safety

Research prototype. The satellite emulator never transmits RF.  
Any real satellite terminal requires DoT / WPC / IN-SPACe / security clearances — see regulatory note.

© 2026 Cloud Dynasty · SRF-001
