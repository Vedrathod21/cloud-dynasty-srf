# 🚀 Cloud Dynasty — Sneakernet Render Farm

> **Beyond Boundaries, Beyond Time.**  
> *Built on Vision, United by Purpose, Defined by Infinity.*

---

## 📌 What is this project?

**Cloud Dynasty — Sneakernet Render Farm** is an offline-first, phone-to-phone store-and-forward, satellite-connected distributed AI rendering ecosystem. It helps developers, researchers, and remote communities execute heavy AI image generation, AI video generation, and 3D Blender Cycles rendering without requiring conventional internet connectivity at the user edge.

Encrypted render prompts (< 2 KB) travel asynchronously across Bluetooth Low Energy (BLE) and Wi-Fi Direct multi-hop Delay-Tolerant Networking (DTN) relays to a solar-ready Linux satellite gateway, bridge over intermittent Low Earth Orbit (LEO) contact windows to a Hybrid Own + Cloud GPU Render Farm, and return compressed, end-to-end encrypted results over the same or alternate relay path.

---

## 🎯 Problem Statement

Many users, creators, disaster-response teams, and developers in remote or off-grid areas face challenges such as:

- **Zero Conventional Internet Connectivity:** High-end AI image, video, and 3D generation pipelines assume continuous high-bandwidth broadband links that do not exist in mountainous, maritime, rural, or disaster-hit regions.
- **Insufficient Edge Compute:** Smartphones and edge devices can run small local chat models, but lack the GPU VRAM and thermal budget needed for high-resolution diffusion, video synthesis, or 3D ray-tracing.
- **Fragile Intermittent Links:** Standard TCP/IP protocols drop sessions when courier phones move out of range, devices reboot, or LEO satellite passes enter multi-hour blackouts.
- **Unverified Data Integrity & Security:** Multi-hop sneakernet relays pass through untrusted intermediate carriers, requiring strong cryptographic confidentiality, authentication, and tamper recovery.

---

## ✨ Features

- **Offline-First Multi-Hop DTN Mesh:** IETF RFC 9171 Bundle Protocol v7-inspired store-carry-forward engine with persistent SQLite WAL queues (`node:sqlite`), SHA-256 chunk verification, deduplication, and selective delta resume.
- **Zero-Trust Cryptography & Offline PKI:** Ed25519 device identity certificates issued by an Offline Root CA, signed Certificate Revocation List (CRL) enforcement, and end-to-end AES-256-GCM payload encryption.
- **LEO Satellite Link Emulator & Contact-Graph Routing:** Software-only Ka/Ku-band link budget engine, configurable latency/jitter/packet loss, multi-hour blackout DTN holding, and M10 4-region federated ground stations with 10 Gbps optical ISL routing (zero RF transmission in software mode).
- **Hybrid Own + Cloud GPU Render Farm:** Unified scheduler combining local NVIDIA CUDA workstations and elastic cloud GPU adapters for ComfyUI/Diffusers image generation, FFmpeg AV1/H.265 video pipelines, and headless Blender Cycles 3D rendering.
- **Cloud Dynasty Mission Control UI:** Branded with the Celestial Sovereignty design system featuring live interactive topology, 14-step data flow tracker, fault-injection testing, Prometheus `/metrics` telemetry, and automated DOCX/PDF master engineering report exports.
- **Production Deployment Scaffolds (`packages/`):** 16 hardware/software scaffolds covering Android Kotlin BLE/Wi-Fi Direct, Linux DTN gateway agents, Docker/Kubernetes GPU workers, and space-network routing.
- **48/48 Verified Automated Test Suites:** Covering Milestones M1–M10, Core Acceptance Suite (10/10), and Disaster-Recovery Fault-Injection Suite (10/10).

---

## 🛠️ Tech Stack

| Domain | Technologies |
| :--- | :--- |
| **Runtime & Control Plane** | Node.js 22+, TypeScript 5.7, Express 4, `tsx`, Built-in `node:sqlite` (WAL) |
| **Frontend & Brand UI** | Semantic HTML5, Cloud Dynasty CSS Design Tokens, Vanilla JS, Interactive SVG Telemetry |
| **Cryptography & Security** | Node `crypto` (Ed25519 signatures, AES-256-GCM E2EE, SHA-256 chunking, Offline Root CA + CRL) |
| **Networking & Protocols** | BPv7-inspired DTN Store-and-Forward, BLE 5.3 Discovery, Wi-Fi Direct, Predictive CGR |
| **AI & Compute Scaffolds** | ComfyUI, Diffusers, PyTorch, CUDA, TensorRT, FFmpeg (AV1/H.265), Headless Blender Cycles |
| **Reporting & Observability** | `docx`, `pdfkit`, Prometheus `/metrics` exposition |
| **Deployment Scaffolds** | Android Kotlin/Compose, Linux systemd/BlueZ, Docker, Kubernetes (`packages/`) |

---

## 📥 Installation

### Prerequisites

- **Node.js** `v22.x` or newer (required for built-in `node:sqlite` support)
- **npm** (bundled with Node.js) or **Bun**
- **Git**

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/Vedrathod21/cloud-dynasty-sneakernet-render-farm.git
cd cloud-dynasty-sneakernet-render-farm

# 2. Install dependencies
npm install

# 3. (Optional) Configure environment variables
cp .env.example .env

# 4. Run type-checking and build
npm run lint
npm run build

# 5. Start the development server (runs on port 3000)
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

---

## 🚀 How to Use

1. Start the server with `npm run dev` and open `http://localhost:3000` in your browser.
2. In **Mission Control**, choose a workload (`AI Image`, `AI Video`, or `3D Blender`), pick a field preset or enter a custom prompt, and click **Run Full Pipeline**.
3. Inspect live bundle hops across the **Dual-Relay Sneakernet Mesh & LEO Space Bridge** topology, or click any node to toggle it offline or simulate a **Cold Reboot**.
4. Switch to **Satellite Link** to calibrate LEO latency/packet loss, open contact windows, or trigger blackouts to verify DTN queue persistence.
5. Open **Hybrid GPU Farm** to schedule workloads across local vs. cloud GPUs, inspect **Security** for PKI/CRL and chunk-corruption recovery, or explore **Intelligence Lab** and **Master Blueprint** to run automated test suites and download DOCX/PDF engineering reports.

---

## 🏗️ Project Architecture

The project follows a modular architecture:

- **Input Layer:** User submission console (`public/index.html`, `public/app.js`), REST API endpoints (`src/server.ts`), and native Android/Linux client scaffolds (`packages/android-client/`, `packages/linux-node/`) that capture prompts, workload specs, chunk sizes, and priority flags.
- **Processing Layer:** Zero-Trust identity & AES-256-GCM encryption (`src/security/identity.ts`, `src/security/pki.ts`), BPv7 bundle fragmentation & SQLite WAL durable queues (`src/networking/bundle.ts`, `src/networking/sqliteQueue.ts`, `src/networking/discovery.ts`), and LEO satellite link emulation (`src/satellite_gateway/linkEmulator.ts`, `src/satellite_gateway/controller.ts`).
- **Logic Layer:** Distributed 13-state job lifecycle registry (`src/backend/job.ts`), Hybrid Own + Cloud GPU scheduler & render pipelines (`src/render_farm/worker.ts`, `src/render_farm/pipelines.ts`), Multi-Region Contact-Graph Routing (`src/space_network/cgrEngine.ts`), and Multi-Professional Intelligence Engine (`src/intelligence/engine.ts`).
- **Output Layer:** Compressed, encrypted PNG/AV1/3D render artifacts returned to the origin edge device, real-time SVG telemetry & Prometheus `/metrics`, and automated DOCX/PDF master engineering deliverables (`src/intelligence/reportGenerator.ts`).

---

## 💡 Why use this project?

- **True Offline-First AI Generation:** Bridges the gap between disconnected communities and centralized GPU compute without needing live broadband at the edge.
- **Built for Faults & Disconnections:** Survives node failures, courier drop-offs, chunk corruption, cold reboots, and satellite blackouts without losing jobs.
- **Modular & Transparent Research Prototype:** Clean TypeScript implementation paired with ready-to-adapt Android, Linux, GPU, and satellite scaffolds.
- **Zero-RF Safe Software Testing:** Emulates realistic LEO orbital passes, link budgets, and regulatory workflows safely in software before hardware deployment.

---

## ❓ Frequently Asked Questions (FAQ)

### What is this project?
Cloud Dynasty — Sneakernet Render Farm is an offline-first distributed AI rendering platform that sends encrypted creative prompts phone-to-phone via Bluetooth/Wi-Fi Direct DTN relays and a LEO satellite bridge to a hybrid GPU render farm, returning compressed results back to the edge.

### Is this project free?
Yes. This research prototype and its open-source codebase are free to explore, study, and build upon. Optional commercial cloud GPU providers or authorized physical satellite terminals are only needed if you deploy external Stage 2/3 hardware.

### How can I install it?
Install Node.js 22+, clone the repository, run `npm install`, and launch the server with `npm run dev` to access Mission Control at `http://localhost:3000`.

### Can developers contribute?
Yes! Contributors are welcome across networking, Android/Linux edge agents, GPU pipelines, security auditing, documentation, and testing. Please see [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

### Is it suitable for beginners?
Yes. The interactive Mission Control web interface lets beginners visualize multi-hop DTN routing, satellite windows, and GPU scheduling out of the box, while the modular TypeScript architecture makes it approachable to read and extend.

> For more detailed answers, see the full [FAQ.md](FAQ.md).

---

## 🤝 Contributing

Contributions make the open-source community stronger. Whether you are fixing a bug, improving documentation, adding a new pipeline adapter, or enhancing tests, please read our [Contributing Guidelines](CONTRIBUTING.md) before opening a Pull Request.

---

## 🐛 Issues and Feedback

Found a bug or have an idea for improvement? Please open an issue using our [Bug Report Template](.github/ISSUE_TEMPLATE/bug_report.md) with clear reproduction steps, environment details, and logs.

---

## 📄 License

This project is released as an open-source research prototype by **Cloud Dynasty**.  
> **Safety & Regulatory Notice:** The included satellite link emulator operates purely in software and never transmits RF signals. Any physical satellite terminal deployment requires appropriate national telecom and space authorizations (e.g., DoT / WPC / IN-SPACe / MHA).

---

## 🏷️ Relevant Keywords

`offline-first` · `sneakernet` · `delay-tolerant-networking` · `dtn` · `bundle-protocol-v7` · `mesh-networking` · `ble` · `wifi-direct` · `leo-satellite` · `space-networking` · `contact-graph-routing` · `distributed-rendering` · `gpu-render-farm` · `generative-ai` · `comfyui` · `blender-cycles` · `zero-trust` · `ed25519` · `aes-256-gcm` · `typescript` · `nodejs` · `cloud-dynasty`

---

## ⭐ Support

If you find **Cloud Dynasty — Sneakernet Render Farm** useful or inspiring:

- Give this repository a **⭐ Star** on GitHub.
- Share it with developers and researchers interested in offline-first AI and space networking.
- Learn more about the creator in [AUTHOR/ABOUT.md](AUTHOR/ABOUT.md).

---

*Cloud Dynasty — Beyond Boundaries. Beyond Time.*
