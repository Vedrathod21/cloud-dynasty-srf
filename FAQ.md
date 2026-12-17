# 🧑‍🔬 Frequently Asked Questions (FAQ)

Welcome to the official FAQ for **Cloud Dynasty — Sneakernet Render Farm**.

---

## General Questions

### What is Cloud Dynasty — Sneakernet Render Farm?
**Cloud Dynasty — Sneakernet Render Farm** is an offline-first, phone-to-phone store-and-forward, satellite-connected distributed AI rendering ecosystem. It allows users in areas without conventional internet access to submit AI image generation, AI video generation, and 3D Blender Cycles rendering jobs over Bluetooth/Wi-Fi Direct multi-hop DTN relays and an intermittent LEO satellite bridge to a hybrid GPU render farm, then receive compressed encrypted results back at the edge.

### Why was this project created?
Most offline AI solutions today are limited to lightweight on-device text chat or local tutoring, leaving remote communities, field researchers, and disaster-response teams cut off from high-end generative AI and 3D rendering. This project was created under the **Cloud Dynasty** vision (*"Compute can be centralized, connectivity does not have to be"*) to demonstrate how Delay-Tolerant Networking (DTN), Zero-Trust encryption, and space-bridged GPU clusters can make advanced creative compute accessible anywhere on Earth.

### Who can use this project?
- **Developers & Distributed Systems Engineers** exploring DTN (BPv7), store-and-forward protocols, and hybrid GPU scheduling.
- **AI & Rendering Researchers** building resilient pipelines for ComfyUI, Diffusers, FFmpeg AV1, and Blender Cycles.
- **Students & Open-Source Enthusiasts** learning about mesh networking, cryptography (Ed25519 / AES-256-GCM), and space communication architectures.
- **Humanitarian, Field & Remote-Edge Innovators** designing off-grid digital infrastructure.

---

## Installation Questions

### How do I install this project?
1. Clone the repository to your local machine.
2. Run `npm install` in the project root.
3. Run `npm run dev` to start the Mission Control server on `http://localhost:3000`.
4. To build and run in production mode, execute `npm run build` followed by `npm start`.

### What are the requirements?
- **Node.js:** Version `22.x` or newer (required for built-in `node:sqlite` WAL storage).
- **Package Manager:** `npm` (included with Node.js) or `bun`.
- **Operating System:** Linux, macOS, or Windows (WSL2 recommended for Linux gateway scripts).
- **Optional Hardware (for Stage 2/3 external scaffolds):** Android studio/devices for `packages/android-client`, NVIDIA CUDA GPUs for `packages/render-farm`, and authorized satellite terminals for real RF deployment.

---

## Technical Questions

### Which technologies are used?
- **Backend & Core Engine:** TypeScript, Node.js 22 (`node:sqlite`, `node:crypto`), Express 4, `tsx`.
- **Frontend & Visualization:** Semantic HTML5, Cloud Dynasty CSS Design System, Vanilla JavaScript, interactive SVG topology & orbital charts.
- **Security & Networking:** Ed25519 Offline Root CA & CRL, AES-256-GCM end-to-end encryption, SHA-256 chunk verification, BPv7-inspired DTN routing, and Predictive Contact-Graph Routing (CGR).
- **Deliverables & Telemetry:** `docx`, `pdfkit`, and Prometheus `/metrics` exposition.

### Can I modify the source code?
Yes. The codebase is intentionally structured into clean, modular TypeScript layers (`src/security`, `src/networking`, `src/satellite_gateway`, `src/render_farm`, `src/space_network`, `src/backend`, `src/intelligence`) so you can fork, customize, replace render engines, or integrate real hardware drivers cleanly.

### Does it support APIs?
Yes. The server exposes a comprehensive REST API under `/api/v1/*` covering:
- Mesh submission, hop forwarding, node toggles, and cold-reboot recovery (`/api/v1/mesh/*`)
- Satellite link calibration, contact windows, and Ka/Ku link budgets (`/api/v1/satellite/*`, `/api/v1/m8/*`, `/api/v1/m9/*`)
- Hybrid GPU cluster workers, job lifecycle, and pipelines (`/api/v1/jobs/*`, `/api/v1/cluster/*`, `/api/v1/m4-m7/*`)
- Offline PKI, CRL revocation, and discovery (`/api/v1/m1-m3/*`)
- Multi-region federation & Contact-Graph Routing (`/api/v1/m10/*`)
- Multi-Professional Intelligence Engine & DOCX/PDF reports (`/api/v1/intelligence/*`)
- Automated QA suites (`/api/v1/tests/*`) and Prometheus telemetry (`/metrics`).

---

## Contribution Questions

### How can I contribute?
Read [CONTRIBUTING.md](CONTRIBUTING.md), fork the repository, create a dedicated feature or fix branch, verify your changes with `npm run lint` and `npm run build`, and open a Pull Request with a clear summary of your improvements.

### How can I report bugs?
Open a GitHub Issue using the [Bug Report Template](.github/ISSUE_TEMPLATE/bug_report.md). Include clear steps to reproduce, expected vs. actual behavior, your OS/Node version, and any relevant error logs or screenshots.

---

## Support

- **Documentation:** Check [README.md](README.md) and the built-in **Master Blueprint** view inside the running application.
- **Issues & Discussions:** Report bugs or propose features through GitHub Issues.
- **Author & Contact:** Connect with the creator via [AUTHOR/ABOUT.md](AUTHOR/ABOUT.md) or email `vedrathod2003@gmail.com`.
