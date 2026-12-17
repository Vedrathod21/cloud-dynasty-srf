(() => {
  const state = {
    view: 'mission',
    workload: 'image_generation',
    selectedNodeId: 'remote-phone-01',
    selectedBundleId: null,
    jobFilter: 'all',
    mesh: null,
    satellite: null,
    jobs: [],
    cluster: null,
    intelligence: null,
    intelSubtab: 'graph',
  };

  const PRESETS = {
    eagle: {
      workload: 'image_generation',
      prompt: 'A majestic golden eagle soaring above the Himalayas at sunrise, cinematic lighting, ultra detailed',
      width: 640,
      height: 480,
    },
    flood: {
      workload: 'video_generation',
      prompt: 'Aerial drone timelapse of monsoon floodwater rescue corridor across mountain valley, high contrast keyframe sequence',
      width: 640,
      height: 480,
    },
    microgrid: {
      workload: 'blender_render',
      prompt: 'Isometric 3D architectural CAD visualization of modular off-grid solar microgrid and satellite dish station',
      width: 640,
      height: 480,
    },
  };

  const LAYERS_8 = [
    ['Layer 1', 'User Application Layer', 'Android Kotlin/Compose app, Linux client, prompt submission, offline job tracker, local result viewer.'],
    ['Layer 2', 'Device & Edge Layer', 'Android smartphones, Linux mini PCs, local Room/SQLite durable queues, battery-aware courier relays.'],
    ['Layer 3', 'Mesh Networking Layer', 'BLE discovery & advertisements, Wi-Fi Direct high-speed transfer, Wi-Fi LAN, Linux MANET multi-hop routing.'],
    ['Layer 4', 'DTN Transport Layer', 'IETF RFC 9171 BPv7 bundles, SHA-256 chunking, retry engine, deduplication, resumable delta recovery.'],
    ['Layer 5', 'Satellite Gateway Layer', 'Industrial Linux gateway, contact window detection, Ka/Ku uplink/downlink scheduling, gateway failover.'],
    ['Layer 6', 'Ground & Cloud Infrastructure', 'Hybrid own GPU servers + cloud GPU adapters, FastAPI control plane, PostgreSQL, MinIO object storage.'],
    ['Layer 7', 'AI Compute Layer', 'ComfyUI / Stable Diffusion image workers, PyTorch/FFmpeg video engine, headless Blender Cycles 3D farm.'],
    ['Layer 8', 'Result Delivery Layer', 'Adaptive AV1 / H.265 / WebP / Zstd compression, AES-256-GCM encryption, satellite downlink & alternate relay return.'],
  ];

  const MILESTONES_10 = [
    { id: 1, weeks: 'Weeks 1–2', title: 'Architecture & Protocol Foundation', deliverable: 'Approved Software Architecture Document', tasks: ['System requirements & module interfaces', 'Ed25519 device identity & Zero-Trust threat model', 'BPv7 bundle & job metadata schema', 'DTN store-and-forward routing policy'] },
    { id: 2, weeks: 'Weeks 3–5', title: 'Android + Linux Connectivity', deliverable: '3 Android phones + 1 Linux node communicating locally', tasks: ['Android Kotlin skeleton & Linux node agent', 'BLE device discovery & Wi-Fi Direct group setup', 'Device registration API (/api/v1/nodes/register)', 'Basic peer-to-peer chunk transfer'] },
    { id: 3, weeks: 'Weeks 6–8', title: 'Store-and-Forward DTN Engine', deliverable: 'Multi-hop delivery across disconnected intermittent links', tasks: ['Persistent SQLite/Room bundle queue', 'SHA-256 chunk verification & deduplication', 'Checkpoint & selective delta chunk resume', 'Alternate relay failover when courier disconnects'] },
    { id: 4, weeks: 'Weeks 9–10', title: 'Ground GPU Render Farm', deliverable: 'Offline-originated job rendered on owned GPU server', tasks: ['GPU worker agent & CUDA/VRAM resource detection', 'Job Submission & Worker Registration APIs', '13-state Job Lifecycle Registry', 'Object storage & checksummed result staging'] },
    { id: 5, weeks: 'Weeks 11–12', title: 'AI Image Generation Pipeline', deliverable: 'Complete offline-to-render-to-offline image loop', tasks: ['ComfyUI / Diffusers / TensorRT workflow execution', 'Local preinstalled model registry & seed control', 'Adaptive PNG / WebP / AVIF compression', 'Encrypted return bundle delivery to origin phone'] },
    { id: 6, weeks: 'Weeks 13–14', title: 'AI Video & 3D Blender Rendering', deliverable: 'Unified image, video, and 3D render ecosystem', tasks: ['Complete video workflow scheduling & FFmpeg AV1/H.265 encoding', 'Blender headless Cycles/Eevee scene validation', 'Frame splitting across workers & animation assembly', 'Asset dependency packaging & output validation'] },
    { id: 7, weeks: 'Weeks 15–16', title: 'Hybrid Own + Cloud GPU Compute', deliverable: 'Own GPUs and cloud GPUs acting as one logical farm', tasks: ['Cloud provider adapter & remote provisioning', 'Hard VRAM + engine constraint filtering', 'Cloud cost cap & urgent-job spillover scheduler', 'Billing telemetry & automatic failover'] },
    { id: 8, weeks: 'Weeks 17–18', title: 'Satellite Gateway Simulation', deliverable: 'Intermittent LEO satellite testing without RF hardware', tasks: ['Linux gateway controller & persistent uplink queue', 'Configurable latency, jitter, packet loss & bandwidth', 'LEO periodic contact window scheduling', 'Multi-hour blackout DTN hold & flush verification'] },
    { id: 9, weeks: 'Weeks 19–22', title: 'Real Satellite Integration & QA', deliverable: 'Authorized satellite-connected rendering workflow', tasks: ['DoT / WPC / IN-SPACe / MHA compliance clearance', 'Authorized commercial or Captive VSAT CUG terminal integration', '10-target acceptance test suite & fault injection', 'Security audit & thermal/battery field validation'] },
    { id: 10, weeks: 'Future Research', title: 'Multi-Region & Future Space Network', deliverable: 'Globally scalable space-connected AI compute network', tasks: ['Multi-region ground stations & gateway failover', 'Predictive orbital contact-graph routing', 'Autonomous workload placement & cost optimization', 'Space-to-space DTN & orbital relay research'] },
  ];

  const HARDWARE_STAGES = [
    {
      stage: 'Stage 1 · Research Prototype',
      subtitle: 'Minimum viable terrestrial + simulated satcom testbed',
      items: [
        '3–5 Android smartphones (1 edge user + 2–4 courier relays)',
        '1–2 Linux mini PCs (Ubuntu LTS, Wi-Fi, Ethernet, BlueZ)',
        '1 Own NVIDIA GPU workstation (24 GB VRAM, 64 GB RAM, 2 TB NVMe, 850–1200 W PSU)',
        'Wi-Fi router, Ethernet switch, 2 TB external SSD, UPS backup',
      ],
    },
    {
      stage: 'Stage 2 · Hybrid Production Testbed',
      subtitle: 'Multi-worker local cluster with cloud GPU failover',
      items: [
        '2–4 GPU compute workers (128–256 GB RAM per server)',
        '10 GbE local network backbone & central MinIO object storage',
        'Dedicated Linux DTN gateway controller & redundant power',
        'Cloud GPU adapter + Prometheus / Grafana / DCGM monitoring',
      ],
    },
    {
      stage: 'Stage 3 · Satellite-Connected Infrastructure',
      subtitle: 'Field-hardened remote gateway with authorized satcom',
      items: [
        'Industrial Linux gateway with weatherproof enclosure',
        'Authorized satellite terminal, modem & approved antenna',
        'UPS + solar-ready battery backup & high-capacity SSD queue',
        'Multi-region ground station backhaul & failover compute',
      ],
    },
  ];

  const ORG_DEPARTMENTS = [
    ['1. Research & Innovation', 'Sneakernet Architecture Team · DTN/MANET protocols, LEO satcom, distributed AI & compression R&D'],
    ['2. Concept & Creative Design', 'UI/UX & Product Development Team · Mobile discovery UX, topology visualization, operator consoles'],
    ['3. Technical Engineering', 'Wireless Mesh · Satellite Comm · AI & GPU Farm · Job Mgmt · Mobile/Edge · Backend & Cloud · Compression'],
    ['4. Testing, Safety & Quality', 'Cybersecurity & Trust Team · Testing, Safety & Reliability Team · Fault injection, PKI, QA & compliance'],
    ['5. Production & Operations', 'Chief Systems Architect · Network, AI/GPU, Software, Cybersecurity, QA & Production Directors'],
  ];

  const DATA_FLOW_14 = [
    [1, 'Remote User Phone'],
    [2, 'Sneakernet Mesh'],
    [3, 'BLE / Wi-Fi Direct'],
    [4, 'Multi-Hop DTN'],
    [5, 'Satellite Gateway'],
    [6, 'Satellite Uplink'],
    [7, 'LEO / GEO Space'],
    [8, 'Ground Station'],
    [9, 'GPU Render Farm'],
    [10, 'AI / 3D Engine'],
    [11, 'Compress & Pack'],
    [12, 'Satellite Downlink'],
    [13, 'Gateway-to-Phone'],
    [14, 'User Receives Result'],
  ];

  const LEADERSHIP_7 = [
    ['Chief Systems Architect', 'Overall system architecture, technical strategy, integration & engineering decisions (Team 1 · Dept 1 & 5)'],
    ['Network Director', 'Wireless mesh networking, Bluetooth/BLE, Wi-Fi Direct, DTN BPv7 & satellite communication (Teams 2 & 3)'],
    ['AI & GPU Director', 'AI image/video generation, GPU clusters, distributed 3D rendering & TensorRT optimization (Teams 4 & 5)'],
    ['Software Director', 'Android Kotlin/Flutter clients, Linux agents, FastAPI backend, SQLite/PostgreSQL & MinIO storage (Teams 6, 7, 8 & 10)'],
    ['Cybersecurity Director', 'AES-256-GCM E2EE, Ed25519 PKI, Zero-Trust device authentication, tamper detection & secure gateways (Team 9)'],
    ['Testing & Quality Director', 'Disconnection tests, chunk corruption fault injection, thermal/battery validation & disaster recovery (Team 11)'],
    ['Production & Operations Director', 'Hardware & GPU procurement, infrastructure deployment, 6-phase execution, compliance & commercialization (Team 12)'],
  ];

  const TECH_STACK_7 = [
    ['Mobile Development', 'Android SDK · Kotlin · Flutter · BLE · Wi-Fi Direct', 'M2/M3 Kotlin Pack + Discovery Live'],
    ['Networking', 'Bluetooth · Wi-Fi Direct · MANET · DTN · Bundle Protocol v7 · Store-and-Forward', 'RFC 9171 Live + Dual-Relay Failover'],
    ['Backend', 'Python · FastAPI · PostgreSQL · Redis · RabbitMQ (Node/SQLite3 Prototype)', 'SQLite3 WAL Live + REST Control Plane'],
    ['AI & Rendering', 'PyTorch · ComfyUI · Stable Diffusion · CUDA · TensorRT · Blender · FFmpeg', 'M5/M6 ComfyUI, AV1 & Cycles Pipelines'],
    ['Infrastructure', 'Linux · Docker · Kubernetes · NVIDIA GPU · MinIO · Object Storage', 'Disk Object Store + 16 Deployment Packs'],
    ['Security', 'TLS · AES-256-GCM · Ed25519 · Public Key Infrastructure · Zero Trust', 'M1 Root CA + Signed CRL Live'],
    ['Monitoring', 'Prometheus · Grafana · System Health & Network Performance Telemetry', 'Live /metrics Exposition Active'],
  ];

  const ROADMAP_PHASES_6 = [
    {
      id: 1,
      short: 'Phase 1',
      title: 'Offline Mesh Prototype',
      milestones: 'Milestones M1–M2 · Verified 6/6 Tests',
      items: ['Android-to-Android communication', 'Bluetooth / Wi-Fi Direct connectivity', 'Automatic device discovery', 'Store-and-forward file transfer', 'Multi-hop communication', 'Automatic chunk recovery'],
    },
    {
      id: 2,
      short: 'Phase 2',
      title: 'Sneakernet Job Engine',
      milestones: 'Milestone M3 · SQLite3 WAL + E2EE Live',
      items: ['BPv7 job packaging & schema', 'Persistent SQLite/Room task queue', 'Deterministic job identification', 'End-to-end AES-256-GCM + Ed25519 encryption', 'Selective delta transfer resumption', 'Offline status tracking & synchronization'],
    },
    {
      id: 3,
      short: 'Phase 3',
      title: 'Satellite Gateway Integration',
      milestones: 'Milestones M8–M9 · Verified 8/8 Tests',
      items: ['Authorized satellite terminal integration', 'Industrial Linux gateway software', 'DTN-based contact-window transmission', 'Ka/Ku-band uplink & downlink management', 'Multi-hour blackout & link interruption recovery', 'India DoT / WPC / IN-SPACe / MHA Zero-RF compliance'],
    },
    {
      id: 4,
      short: 'Phase 4',
      title: 'Ground GPU Render Farm',
      milestones: 'Milestones M4–M7 · Verified 8/8 Tests',
      items: ['Hybrid own + cloud GPU server infrastructure', 'ComfyUI / Stable Diffusion AI image generation', 'PyTorch / FFmpeg AV1 AI video generation', 'Headless Blender Cycles distributed 3D rendering', 'Intelligent VRAM-aware distributed scheduling', 'Adaptive result compression & MinIO object staging'],
    },
    {
      id: 5,
      short: 'Phase 5',
      title: 'End-to-End Integration',
      milestones: 'Core Acceptance Suite · Verified 10/10 Tests',
      items: ['Phone-to-phone multi-hop job routing', 'Satellite gateway DTN handoff & uplink', 'Ground GPU rendering & checkpoint verification', 'Compressed return-result delivery to origin phone', 'End-to-end cryptographic integrity validation', 'Network disconnection, reboot & fault recovery testing'],
    },
    {
      id: 6,
      short: 'Phase 6',
      title: 'Production-Ready Ecosystem',
      milestones: 'Milestone M10 · Verified 6/6 Tests (48/48 Total)',
      items: ['4-region federated ground stations (Bengaluru, Leh, Singapore, Svalbard)', 'Predictive Contact-Graph Routing (CGR) with 10 Gbps OISL failover', 'Zero-Trust PKI revocation & hardened compliance', 'Autonomous cost / latency / carbon workload placement', 'Kubernetes & Spot GPU elastic scaling', 'Commercial & remote-community deployment documentation'],
    },
  ];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)} MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${n} B`;
  }

  function stateToneClass(s) {
    const up = String(s || '').toUpperCase();
    if (up === 'DELIVERED' || up === 'COMPLETED' || up === 'IDLE' || up === 'PASS') return 'state-ok';
    if (up === 'FAILED' || up === 'CORRUPTED' || up === 'OFFLINE' || up === 'FAIL') return 'state-err';
    if (up.includes('HELD') || up === 'QUEUED' || up === 'PENDING' || up === 'BUSY') return 'state-warn';
    return 'state-info';
  }

  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll('.nav-link').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    if (viewName === 'satellite') {
      loadSatellite();
      loadM8M9();
    }
    if (viewName === 'farm') {
      loadCluster();
      loadJobs();
      loadM4M7();
    }
    if (viewName === 'security') {
      renderSecurityView();
      loadM1M3();
    }
    if (viewName === 'intelligence') loadIntelligence();
    if (viewName === 'architecture') {
      loadPrometheusMetrics();
      loadM10();
    }
  }

  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.getElementById('brand-home').addEventListener('click', (e) => {
    e.preventDefault();
    switchView('mission');
  });
  document.getElementById('btn-header-new-job').addEventListener('click', () => {
    switchView('mission');
    const promptEl = document.getElementById('mesh-prompt');
    promptEl.focus();
    promptEl.select();
  });

  // Cloud Dynasty Entrance, Light Realm, Seven Pillars & Footer Navigation Wiring
  const btnEntranceConsole = document.getElementById('btn-entrance-console');
  if (btnEntranceConsole) {
    btnEntranceConsole.addEventListener('click', () => {
      const promptEl = document.getElementById('mesh-prompt');
      if (promptEl) {
        promptEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        promptEl.focus();
      }
    });
  }
  const btnEntranceLight = document.getElementById('btn-entrance-light-realm');
  if (btnEntranceLight) {
    btnEntranceLight.addEventListener('click', () => {
      const lr = document.getElementById('light-realm');
      if (lr) lr.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  const btnDiscoverVision = document.getElementById('btn-discover-vision');
  if (btnDiscoverVision) {
    btnDiscoverVision.addEventListener('click', () => {
      switchView('architecture');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  document.querySelectorAll('.cd-pillar-card[data-pillar-view]').forEach((card) => {
    card.addEventListener('click', () => {
      switchView(card.dataset.pillarView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  document.querySelectorAll('.dynasty-footer-link[data-footer-view]').forEach((link) => {
    link.addEventListener('click', () => {
      switchView(link.dataset.footerView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // Subtle Celestial Scroll Progress Indicator (compositor-only scaleX)
  const progressBar = document.getElementById('celestial-progress-bar');
  if (progressBar) {
    const updateProgress = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });
    updateProgress();
  }

  document.querySelectorAll('#workload-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.workload = btn.dataset.workload;
      document.querySelectorAll('#workload-selector .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.workload === state.workload);
      });
    });
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      state.workload = p.workload;
      document.querySelectorAll('#workload-selector .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.workload === state.workload);
      });
      document.getElementById('mesh-prompt').value = p.prompt;
      document.getElementById('mesh-width').value = p.width;
      document.getElementById('mesh-height').value = p.height;
    });
  });

  // --- Dual-Relay 6-Node Orbital & Sneakernet SVG Topology ---
  function renderTopologySvg(mesh) {
    const container = document.getElementById('topology-svg-container');
    if (!mesh || !mesh.nodes_list) return;

    const coords = {
      'remote-phone-01': { x: 88, y: 165, short: 'Remote Phone' },
      'relay-phone-02': { x: 268, y: 108, short: 'Primary Relay' },
      'relay-phone-03': { x: 268, y: 222, short: 'Backup Relay' },
      'sat-gateway-01': { x: 452, y: 165, short: 'Linux Gateway' },
      'leo-sat-bridge': { x: 625, y: 66, short: 'LEO Satellite' },
      'ground-gpu-farm': { x: 782, y: 165, short: 'Hybrid GPU Farm' },
    };

    const byId = Object.fromEntries(mesh.nodes_list.map((n) => [n.node_id, n]));
    const satUp = Boolean(mesh.satellite_link_up);

    const edges = [
      ['remote-phone-01', 'relay-phone-02', 'BLE / Wi-Fi Direct', false],
      ['remote-phone-01', 'relay-phone-03', 'Alternate Relay', false],
      ['relay-phone-02', 'sat-gateway-01', 'Wi-Fi MANET', false],
      ['relay-phone-03', 'sat-gateway-01', 'Linux Mesh', false],
      ['sat-gateway-01', 'leo-sat-bridge', 'Ka-Band Uplink', true],
      ['leo-sat-bridge', 'ground-gpu-farm', 'Ka-Band Downlink', true],
    ];

    let linksSvg = '';
    for (const [aId, bId, label, isSat] of edges) {
      const a = coords[aId];
      const b = coords[bId];
      const nA = byId[aId];
      const nB = byId[bId];
      const bothOnline = Boolean(nA?.online && nB?.online);
      const hasTraffic = (nA?.pending_bundles || 0) > 0 || (nB?.pending_bundles || 0) > 0;
      const strokeColor = !bothOnline
        ? '#452831'
        : isSat
          ? satUp
            ? '#C8A96B'
            : '#E07A82'
          : hasTraffic
            ? '#C8A96B'
            : '#252F3D';
      const dash = !bothOnline ? '2 6' : isSat ? '6 5' : hasTraffic ? 'none' : '3 4';
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 - 9;

      linksSvg += `
        <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
          stroke="${strokeColor}" stroke-width="${hasTraffic && bothOnline ? 2.4 : 1.5}"
          stroke-dasharray="${dash}" />
        <text x="${midX}" y="${midY}" text-anchor="middle"
          fill="${!bothOnline ? '#8F5863' : isSat && !satUp ? '#E07A82' : '#929CAB'}"
          font-family="IBM Plex Mono, monospace" font-size="9.5">${esc(label)}</text>
      `;
    }

    const orbitArc = `
      <path d="M 410 116 Q 625 14 840 116" fill="none" stroke="#252F3D" stroke-width="1" stroke-dasharray="3 5" />
      <text x="625" y="24" text-anchor="middle" fill="${satUp ? '#C8A96B' : '#E07A82'}"
        font-family="IBM Plex Mono, monospace" font-size="10">
        LEO ORBIT 550 KM · ${satUp ? 'CONTACT WINDOW OPEN' : 'BLACKOUT (DTN HOLD)'}
      </text>
    `;

    let nodesSvg = '';
    mesh.nodes_list.forEach((n, idx) => {
      const c = coords[n.node_id];
      if (!c) return;
      const selected = n.node_id === state.selectedNodeId;
      const hasPending = n.pending_bundles > 0;
      const hasFault = n.corrupted_bundles > 0;
      const ringColor = !n.online
        ? '#E07A82'
        : hasFault
          ? '#E07A82'
          : selected
            ? '#C8A96B'
            : hasPending
              ? '#689CD2'
              : '#315D91';

      const centerLabel = !n.online ? 'OFF' : hasPending ? `${n.pending_bundles}Q` : `0${idx + 1}`;
      nodesSvg += `
        <g class="svg-node" data-node-id="${esc(n.node_id)}" style="cursor:pointer;">
          <circle cx="${c.x}" cy="${c.y}" r="${selected ? 23 : 19}"
            fill="${n.online ? '#080F1D' : '#1B1116'}" stroke="${ringColor}" stroke-width="${selected ? 2.4 : 1.6}" />
          <text x="${c.x}" y="${c.y + 4}" text-anchor="middle"
            fill="${!n.online || hasFault ? '#E07A82' : hasPending ? '#DFC388' : '#F4F3EF'}"
            font-family="IBM Plex Mono, monospace" font-size="10.5" font-weight="600">
            ${centerLabel}
          </text>
          <text x="${c.x}" y="${c.y + 36}" text-anchor="middle"
            fill="${n.online ? '#F4F3EF' : '#A66F79'}" font-family="Manrope, sans-serif" font-size="11" font-weight="600">
            ${esc(c.short)}
          </text>
          <text x="${c.x}" y="${c.y + 49}" text-anchor="middle"
            fill="#929CAB" font-family="IBM Plex Mono, monospace" font-size="9">
            ${esc(n.node_id)}
          </text>
        </g>
      `;
    });

    container.innerHTML = `
      <svg viewBox="0 0 870 282" role="img" aria-label="Dual-Relay Sneakernet and LEO Satellite Topology">
        <defs>
          <pattern id="grid-bg" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#101827" stroke-width="1" />
          </pattern>
        </defs>
        <rect width="870" height="282" fill="#030509" />
        <rect width="870" height="282" fill="url(#grid-bg)" />
        ${orbitArc}
        ${linksSvg}
        ${nodesSvg}
      </svg>
    `;

    container.querySelectorAll('.svg-node').forEach((g) => {
      g.addEventListener('click', () => {
        state.selectedNodeId = g.dataset.nodeId;
        renderMeshView();
      });
    });
  }

  function renderMissionKpis(mesh) {
    const kpiEl = document.getElementById('mission-kpis');
    if (!mesh) return;
    const onlineNodes = mesh.nodes_list.filter((n) => n.online).length;
    const totalPending = mesh.nodes_list.reduce((s, n) => s + n.pending_bundles, 0);
    const totalFaults = mesh.nodes_list.reduce((s, n) => s + n.corrupted_bundles, 0);
    const deliveredJobs = (mesh.nodes.user.jobs || []).filter((j) => j.state === 'DELIVERED').length;

    kpiEl.innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">Mesh Nodes Online</div>
        <div class="kpi-value">${onlineNodes}/${mesh.nodes_list.length}<span class="kpi-unit">nodes</span></div>
        <div class="kpi-sub">Dual-relay failover · Tick ${mesh.ticks}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">LEO Space Bridge</div>
        <div class="kpi-value ${mesh.satellite_link_up ? 'state-ok' : 'state-err'}" style="font-size:1.05rem;padding-top:4px;">
          ${mesh.satellite_link_up ? '● Contact Open' : '▲ Link Closed'}
        </div>
        <div class="kpi-sub">${mesh.enforce_satellite_window ? 'Window gating active' : 'Direct lab pass'}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Queued DTN Bundles</div>
        <div class="kpi-value">${totalPending}<span class="kpi-unit">pending</span></div>
        <div class="kpi-sub">${totalFaults > 0 ? `${totalFaults} faulted chunk bundle` : 'All chunks SHA-256 intact'}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Delivered to Edge</div>
        <div class="kpi-value">${deliveredJobs}<span class="kpi-unit">jobs</span></div>
        <div class="kpi-sub">AES-256-GCM + Ed25519</div>
      </div>
    `;
  }

  function renderMeshPreview(job) {
    const box = document.getElementById('mesh-preview');
    const meta = document.getElementById('result-meta');
    if (!job || !job.result_path) {
      meta.textContent = 'Awaiting delivery';
      box.innerHTML =
        '<span style="color:var(--text-muted);font-size:0.84rem;">Run the pipeline or step through hops to receive the decrypted PNG at remote-phone-01.</span>';
      return;
    }
    const m = job.metadata || {};
    const ratio = m.compression_ratio ? `${m.compression_ratio}x compression` : 'PNG compressed';
    const tierInfo = m.assigned_worker ? `${m.assigned_worker} (${m.worker_tier || 'gpu'})` : 'Ground GPU';
    meta.textContent = `${job.job_id} · ${tierInfo} · ${ratio}`;
    box.innerHTML = `
      <img src="${esc(job.result_path)}?t=${Date.now()}" alt="Delivered render for ${esc(job.job_id)}" referrerpolicy="no-referrer" />
      <div class="meta-line mono">
        <span>${esc(job.job_type)}</span>
        <span class="meta-sep">·</span>
        <span>${formatBytes(m.delivered_bytes || m.result_bytes)}</span>
        <span class="meta-sep">·</span>
        <span>Raw ${formatBytes(m.raw_rgb_bytes)}</span>
        <span class="meta-sep">·</span>
        <span class="state-ok">SHA-256 ${esc((job.result_hash || '').slice(0, 14))}</span>
      </div>
    `;
  }

  function renderDataFlow14(mesh) {
    const el = document.getElementById('mission-flow-14');
    const metaEl = document.getElementById('flow14-meta');
    if (!el || !mesh) return;

    const userJobs = (mesh.nodes && mesh.nodes.user && mesh.nodes.user.jobs) || [];
    const latestJob = userJobs[0] || null;
    let activeStage = latestJob ? Number(latestJob.stage_index || 1) : 0;

    // Infer transit hop stage smoothly when bundles are moving across relays/gateway before final delivery
    if (latestJob && latestJob.state !== 'DELIVERED') {
      const pendingAt = (id) => {
        const n = (mesh.nodes_list || []).find((x) => x.node_id === id);
        return n ? n.pending_bundles : 0;
      };
      if (pendingAt('ground-gpu-01') > 0) activeStage = Math.max(activeStage, 9);
      else if (pendingAt('sat-gateway-01') > 0) activeStage = Math.max(activeStage, 5);
      else if (pendingAt('relay-phone-02') > 0 || pendingAt('relay-phone-03') > 0) activeStage = Math.max(activeStage, 4);
      else if (pendingAt('remote-phone-01') > 0) activeStage = Math.max(activeStage, 2);
    }

    if (metaEl) {
      metaEl.textContent = latestJob
        ? `${latestJob.job_id} · Stage ${activeStage}/14 (${latestJob.state}) · Mobile carriers → LEO Space Bridge → Ground GPU Farm`
        : 'Mobile devices act as carriers & relays · Ground GPUs execute heavy AI rendering';
    }

    el.innerHTML = DATA_FLOW_14.map(([num, label]) => {
      const isDone = activeStage > 0 && (num < activeStage || (activeStage === 14 && num === 14));
      const isCurrent = activeStage > 0 && num === activeStage && activeStage < 14;
      const cls = isCurrent ? 'active' : isDone ? 'done' : '';
      const mark = isCurrent ? '▶' : isDone ? '✓' : '·';
      return `
        <div class="flow14-step ${cls}">
          <div class="flow14-head">
            <span>${String(num).padStart(2, '0')}</span>
            <span>${mark}</span>
          </div>
          <div class="flow14-label">${esc(label)}</div>
        </div>
      `;
    }).join('');
  }

  function renderMeshView() {
    const mesh = state.mesh;
    if (!mesh) return;

    document.getElementById('mesh-sat-gate').value = String(Boolean(mesh.enforce_satellite_window));
    renderMissionKpis(mesh);
    renderTopologySvg(mesh);
    renderDataFlow14(mesh);

    const strip = document.getElementById('node-strip');
    strip.innerHTML = mesh.nodes_list
      .map((n) => {
        const selected = n.node_id === state.selectedNodeId;
        const statusTag = !n.online
          ? '<span class="state-err">Offline</span>'
          : n.corrupted_bundles > 0
            ? `<span class="state-err">${n.corrupted_bundles} fault</span>`
            : `Q:${n.pending_bundles} · T:${n.total_bundles}`;
        return `
          <button type="button" class="node-strip-item ${selected ? 'selected' : ''}" data-node-id="${esc(n.node_id)}">
            <div class="node-strip-name">${esc(n.node_id)}</div>
            <div class="node-strip-role">${esc(n.profile.label)}</div>
            <div class="node-strip-stat">${statusTag}</div>
          </button>
        `;
      })
      .join('');

    strip.querySelectorAll('.node-strip-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedNodeId = btn.dataset.nodeId;
        renderMeshView();
      });
    });

    const selectedNode =
      mesh.nodes_list.find((n) => n.node_id === state.selectedNodeId) || mesh.nodes_list[0];
    if (selectedNode) {
      document.getElementById('selected-node-detail').innerHTML = `
        <strong>${esc(selectedNode.profile.label)}</strong>
        <span class="meta-sep">·</span>
        <span class="${selectedNode.online ? 'state-ok' : 'state-err'}">${selectedNode.online ? '● Online' : '✖ Offline'}</span>
        <span class="meta-sep">·</span>
        <span>${esc(selectedNode.profile.location)}</span>
        <span class="meta-sep">·</span>
        <span class="mono">Ed25519 ${esc(selectedNode.fingerprint)}</span>
        <span class="meta-sep">·</span>
        <span class="mono">${selectedNode.storage_engine === 'sqlite_wal' ? 'SQLite3 WAL' : selectedNode.disk_backed ? 'Disk Queue' : 'Mem Queue'} (Reboots: ${selectedNode.reboot_count || 0})</span>
        <span class="meta-sep">·</span>
        <span class="mono">Battery ${selectedNode.profile.battery_pct}%</span>
      `;
      const toggleBtn = document.getElementById('btn-toggle-node-online');
      toggleBtn.textContent = selectedNode.online ? `Take ${selectedNode.node_id} Offline` : `Bring ${selectedNode.node_id} Online`;
    }

    document.getElementById('mesh-trace').textContent = (mesh.history || []).join('\n');
    document.getElementById('trace-meta').textContent = `${(mesh.history || []).length} events · Tick ${mesh.ticks}`;

    const deliveredJob = (mesh.nodes.user.jobs || []).find((j) => j.state === 'DELIVERED');
    if (deliveredJob) {
      renderMeshPreview(deliveredJob);
    }
  }

  async function loadMesh() {
    const res = await fetch('/api/v1/mesh/status');
    state.mesh = await res.json();
    renderMeshView();
    if (state.view === 'security') renderSecurityView();
  }

  document.getElementById('btn-toggle-node-online').addEventListener('click', async () => {
    if (!state.selectedNodeId) return;
    const res = await fetch(`/api/v1/mesh/node/${encodeURIComponent(state.selectedNodeId)}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    state.mesh = await res.json();
    renderMeshView();
  });

  document.getElementById('btn-reboot-node').addEventListener('click', async () => {
    if (!state.selectedNodeId) return;
    const res = await fetch(`/api/v1/mesh/node/${encodeURIComponent(state.selectedNodeId)}/reboot`, {
      method: 'POST',
    });
    const data = await res.json();
    if (data.mesh) state.mesh = data.mesh;
    renderMeshView();
  });

  document.getElementById('mesh-sat-gate').addEventListener('change', async (e) => {
    const res = await fetch('/api/v1/mesh/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enforce_satellite_window: e.target.value === 'true' }),
    });
    state.mesh = await res.json();
    renderMeshView();
  });

  function readJobForm() {
    return {
      prompt: document.getElementById('mesh-prompt').value,
      job_type: state.workload,
      width: Number(document.getElementById('mesh-width').value),
      height: Number(document.getElementById('mesh-height').value),
      priority: document.getElementById('mesh-priority').value,
      chunk_size: Number(document.getElementById('mesh-chunk').value),
    };
  }

  document.getElementById('btn-run-e2e').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-e2e');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/mesh/run-e2e', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readJobForm()),
      });
      const data = await res.json();
      state.mesh = data.mesh;
      renderMeshView();
      if (data.job) renderMeshPreview(data.job);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-run-resilient').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-resilient');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/mesh/run-resilient-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readJobForm()),
      });
      const data = await res.json();
      state.mesh = data.mesh;
      renderMeshView();
      if (data.job) renderMeshPreview(data.job);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-mesh-submit').addEventListener('click', async () => {
    const res = await fetch('/api/v1/mesh/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(readJobForm()),
    });
    const data = await res.json();
    state.mesh = data.mesh;
    if (data.bundle) state.selectedBundleId = data.bundle.bundle_id;
    renderMeshView();
  });

  document.getElementById('btn-mesh-tick').addEventListener('click', async () => {
    const res = await fetch('/api/v1/mesh/tick', { method: 'POST' });
    const data = await res.json();
    state.mesh = data.mesh;
    renderMeshView();
  });

  document.getElementById('btn-mesh-reset').addEventListener('click', async () => {
    const res = await fetch('/api/v1/mesh/reset', { method: 'POST' });
    state.mesh = await res.json();
    state.selectedBundleId = null;
    renderMeshPreview(null);
    renderMeshView();
  });

  // --- VIEW 2: SATELLITE LINK EMULATOR ---
  function renderSatTimeline(sat) {
    const el = document.getElementById('sat-timeline-svg');
    const now = Date.now() / 1000;
    const horizonSec = 1800;
    const windows = sat.contact_windows || [];

    let bars = '';
    if (sat.always_on) {
      bars = `<rect x="48" y="34" width="772" height="36" fill="rgba(94,194,154,0.18)" stroke="#5EC29A" stroke-width="1.5" />
              <text x="434" y="56" text-anchor="middle" fill="#5EC29A" font-family="IBM Plex Mono, monospace" font-size="11">TERRESTRIAL ALWAYS-ON MODE · CONTINUOUS LINK</text>`;
    } else {
      windows.forEach((w) => {
        const relStart = Math.max(0, w.start - now);
        const relEnd = Math.min(horizonSec, w.end - now);
        if (relEnd <= 0 || relStart >= horizonSec) return;
        const x = 48 + (relStart / horizonSec) * 772;
        const width = Math.max(8, ((relEnd - relStart) / horizonSec) * 772);
        const active = Boolean(w.active);
        bars += `
          <rect x="${x.toFixed(1)}" y="34" width="${width.toFixed(1)}" height="36"
            fill="${active ? 'rgba(200,169,107,0.28)' : 'rgba(49,93,145,0.28)'}"
            stroke="${active ? '#C8A96B' : '#689CD2'}" stroke-width="1.5" />
          <text x="${(x + width / 2).toFixed(1)}" y="56" text-anchor="middle"
            fill="${active ? '#DFC388' : '#D9E0E8'}" font-family="IBM Plex Mono, monospace" font-size="9.5">
            ${active ? 'ACTIVE' : `${Math.round(relStart)}s`}
          </text>
        `;
      });
    }

    let ticks = '';
    for (let m = 0; m <= 30; m += 5) {
      const x = 48 + (m / 30) * 772;
      ticks += `
        <line x1="${x}" y1="74" x2="${x}" y2="82" stroke="#252F3D" />
        <text x="${x}" y="96" text-anchor="middle" fill="#929CAB" font-family="IBM Plex Mono, monospace" font-size="10">T+${m}m</text>
      `;
    }

    el.innerHTML = `
      <svg viewBox="0 0 860 112" role="img" aria-label="LEO Satellite Contact Window Timeline">
        <rect width="860" height="112" fill="#030509" />
        <text x="48" y="20" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="10">
          NEXT 30-MINUTE LEO ORBITAL PASS WINDOWS (GOLD = ACTIVE PASS · COSMIC BLUE = SCHEDULED PASS)
        </text>
        <rect x="48" y="34" width="772" height="36" fill="#080F1D" stroke="#252F3D" />
        ${bars}
        ${ticks}
      </svg>
    `;
  }

  function renderSatellite(s) {
    state.satellite = s;
    document.getElementById('sat-kpis').innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">Space Link State</div>
        <div class="kpi-value ${s.link_up ? 'state-ok' : 'state-err'}" style="font-size:1.05rem;padding-top:4px;">
          ${s.link_up ? '● Contact Open' : '✖ Blackout'}
        </div>
        <div class="kpi-sub">${s.always_on ? 'Always-on override' : 'LEO orbital pass'}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">One-Way Delay</div>
        <div class="kpi-value">${s.base_latency_ms}<span class="kpi-unit">ms</span></div>
        <div class="kpi-sub">±${s.jitter_ms} ms jitter</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Frames Delivered</div>
        <div class="kpi-value">${s.stats.packets_delivered}<span class="kpi-unit">pkts</span></div>
        <div class="kpi-sub">${s.in_flight_up} up / ${s.in_flight_down} down in flight</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Dropped / Held</div>
        <div class="kpi-value">${s.stats.packets_dropped} / ${s.stats.packets_rejected_no_contact}</div>
        <div class="kpi-sub">${(s.packet_loss * 100).toFixed(1)}% simulated loss</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Total Traffic</div>
        <div class="kpi-value">${formatBytes(s.stats.bytes_up + s.stats.bytes_down)}</div>
        <div class="kpi-sub">Up ${formatBytes(s.stats.bytes_up)} · Down ${formatBytes(s.stats.bytes_down)}</div>
      </div>
    `;

    document.getElementById('sat-latency').value = s.base_latency_ms;
    document.getElementById('sat-jitter').value = s.jitter_ms;
    document.getElementById('sat-loss').value = s.packet_loss;
    document.getElementById('sat-up').value = s.uplink_kbps;
    document.getElementById('sat-down').value = s.downlink_kbps;
    document.getElementById('sat-always').value = String(s.always_on);
    document.getElementById('sat-rates-meta').textContent = `${s.uplink_kbps} kbps up · ${s.downlink_kbps} kbps down`;
    renderSatTimeline(s);

    document.getElementById('sat-events').textContent = s.recent_events.length
      ? s.recent_events
          .map((e) => `[${e.direction.toUpperCase()}]  ${e.outcome.padEnd(20)}  ${formatBytes(e.bytes).padEnd(8)}  ${e.detail}`)
          .join('\n')
      : 'No frames transmitted yet. Use Transmit Uplink / Downlink to test the LEO channel.';
  }

  async function loadSatellite() {
    const res = await fetch('/api/v1/satellite/status');
    renderSatellite(await res.json());
  }

  document.getElementById('btn-sat-apply').addEventListener('click', async () => {
    const res = await fetch('/api/v1/satellite/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base_latency_ms: Number(document.getElementById('sat-latency').value),
        jitter_ms: Number(document.getElementById('sat-jitter').value),
        packet_loss: Number(document.getElementById('sat-loss').value),
        default_uplink_kbps: Number(document.getElementById('sat-up').value),
        default_downlink_kbps: Number(document.getElementById('sat-down').value),
        always_on: document.getElementById('sat-always').value === 'true',
      }),
    });
    renderSatellite(await res.json());
    loadMesh();
  });

  document.getElementById('btn-sat-window').addEventListener('click', async () => {
    const res = await fetch('/api/v1/satellite/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ open_window_seconds: 60 }),
    });
    renderSatellite(await res.json());
    loadMesh();
  });

  document.getElementById('btn-sat-blackout').addEventListener('click', async () => {
    const res = await fetch('/api/v1/satellite/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ close_windows_now: true }),
    });
    renderSatellite(await res.json());
    loadMesh();
  });

  document.getElementById('btn-sat-reset').addEventListener('click', async () => {
    const res = await fetch('/api/v1/satellite/reset', { method: 'POST' });
    renderSatellite(await res.json());
    loadMesh();
  });

  async function transmitSat(direction) {
    const res = await fetch('/api/v1/satellite/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        direction,
        size_bytes: Number(document.getElementById('sat-bytes').value),
      }),
    });
    const data = await res.json();
    renderSatellite(data.status);
    setTimeout(() => {
      if (state.view === 'satellite') loadSatellite();
    }, 950);
  }

  document.getElementById('btn-sat-send-up').addEventListener('click', () => transmitSat('up'));
  document.getElementById('btn-sat-send-down').addEventListener('click', () => transmitSat('down'));

  // --- M8–M9 SATELLITE GATEWAY & INDIA ZERO-RF COMPLIANCE LAB ---
  let activeM8M9ScaffoldKey = 'gateway_daemon';

  function renderM8LinkBudget(b) {
    if (!b) return;
    document.getElementById('m8-budget-meta').textContent =
      `Slant ${b.slant_range_km} km · Margin ${b.effective_margin_db} dB · ${b.modcod}`;
    document.getElementById('m8-budget-readout').innerHTML = `
      <span>FSPL ${b.fspl_downlink_db}/${b.fspl_uplink_db} dB</span>
      <span class="meta-sep">·</span>
      <span>Rain -${b.rain_fade_db} dB</span>
      <span class="meta-sep">·</span>
      <span>Eff ${b.effective_uplink_kbps}/${b.effective_downlink_kbps} kbps</span>
      <span class="meta-sep">·</span>
      <span class="${b.link_viable ? 'state-ok' : 'state-err'}">Pass Cap ${b.max_uplink_mb_per_pass}/${b.max_downlink_mb_per_pass} MB</span>
    `;
  }

  function renderM8FlushReport(report) {
    if (!report) return;
    document.getElementById('m8-flush-body').innerHTML = (report.items || [])
      .map(
        (it) => `
        <tr>
          <td class="mono" style="font-size:0.74rem;">#${it.flush_order}</td>
          <td class="mono ${it.priority === 'high' ? 'state-err' : it.priority === 'normal' ? 'state-warn' : 'state-info'}" style="font-size:0.74rem;">${esc(it.priority.toUpperCase())}</td>
          <td class="mono" style="font-size:0.72rem;">${esc(it.job_id)} (${it.payload_kb} KB)</td>
          <td class="mono ${it.outcome === 'flushed_on_aos' ? 'state-ok' : 'state-warn'}" style="font-size:0.72rem;">${it.outcome === 'flushed_on_aos' ? `● FLUSHED (${it.tx_time_sec}s)` : '○ DEFERRED NEXT PASS'}</td>
        </tr>
      `
      )
      .join('');
  }

  function renderM9TerminalsAndGates(terminals, gates, interlockActive) {
    document.getElementById('m9-interlock-meta').innerHTML = interlockActive
      ? '<span class="state-warn">● ZERO-RF INTERLOCK ACTIVE</span>'
      : '<span class="state-ok">● ALL 5 GATES CLEARED</span>';

    document.getElementById('m9-terminals-body').innerHTML = (terminals || [])
      .map(
        (t) => `
        <tr>
          <td class="mono" style="font-size:0.72rem;">${esc(t.terminal_id)}</td>
          <td style="font-size:0.74rem;">${esc(t.orbit)} · ${esc(t.band)}</td>
          <td class="mono" style="font-size:0.72rem;">${t.nominal_rtt_ms} ms</td>
          <td class="mono ${t.health === 'active_emulated' ? 'state-ok' : t.health === 'faulted' ? 'state-err' : 'state-info'}" style="font-size:0.72rem;">${esc(t.health.toUpperCase())}</td>
        </tr>
      `
      )
      .join('');

    const nextCycle = { pending: 'in_review', in_review: 'cleared', cleared: 'pending' };
    const gatesBody = document.getElementById('m9-gates-body');
    gatesBody.innerHTML = (gates || [])
      .map(
        (g) => `
        <tr>
          <td style="font-size:0.76rem;font-weight:500;">${esc(g.authority)}</td>
          <td class="mono ${g.status === 'cleared' ? 'state-ok' : g.status === 'in_review' ? 'state-warn' : 'state-err'}" style="font-size:0.72rem;">${esc(g.status.toUpperCase())}</td>
          <td>
            <button class="preset-btn m9-gate-btn" data-gate="${esc(g.gate_id)}" data-next="${nextCycle[g.status] || 'in_review'}">
              Mark ${nextCycle[g.status] || 'in_review'}
            </button>
          </td>
        </tr>
      `
      )
      .join('');

    gatesBody.querySelectorAll('.m9-gate-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await fetch(`/api/v1/m8-m9/compliance/${encodeURIComponent(btn.dataset.gate)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: btn.dataset.next }),
        });
        const data = await res.json();
        renderM9TerminalsAndGates(terminals, data.regulatory_gates, data.zero_rf_interlock_active);
      });
    });
  }

  function renderM9Thermal(t) {
    if (!t) return;
    document.getElementById('m9-thermal-meta').innerHTML = t.overall_pass
      ? `<span class="state-ok">● PASS (${t.soc_after_autonomy_pct}% SOC left)</span>`
      : `<span class="state-err">✖ MARGIN EXCEEDED</span>`;
    document.getElementById('m9-thermal-output').textContent = [
      `Site: ${t.site_profile}`,
      `Ambient: ${t.ambient_min_c}°C to +${t.ambient_max_c}°C | Cell Min: +${t.cell_min_temp_c}°C | Enclosure Peak: ${t.enclosure_peak_temp_c}°C`,
      `Battery: ${t.battery_pack_wh} Wh LiFePO4 | Effective Daily Load: ${t.daily_load_wh} Wh/d | ${t.autonomy_days_target}d Dark SOC: ${t.soc_after_autonomy_pct}%`,
      ...t.notes.map((n) => `• ${n}`),
    ].join('\n');
  }

  async function loadM8M9ScaffoldSource(key) {
    activeM8M9ScaffoldKey = key;
    document.querySelectorAll('#m8m9-scaffold-tabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.key === key);
    });
    const res = await fetch(`/api/v1/m8-m9/scaffold/${encodeURIComponent(key)}`);
    const data = await res.json();
    document.getElementById('m8m9-scaffold-code').textContent = `// ${data.relPath}\n\n${data.content || ''}`;
  }

  async function loadM8M9() {
    const res = await fetch('/api/v1/m8-m9/status');
    const data = await res.json();
    const cleared = (data.regulatory_gates || []).filter((g) => g.status === 'cleared').length;
    document.getElementById('m8m9-meta').textContent =
      `${data.milestone_range} · Zero-RF Interlock ${data.zero_rf_interlock_active ? 'LOCKED (Emulation Only)' : 'CLEARED'} · ${cleared}/${(data.regulatory_gates || []).length} Indian gates cleared`;

    renderM8LinkBudget(data.link_budget);
    if (data.blackout_history && data.blackout_history.length > 0) {
      renderM8FlushReport(data.blackout_history[0]);
    }
    renderM9TerminalsAndGates(data.terminals, data.regulatory_gates, data.zero_rf_interlock_active);
    renderM9Thermal(data.field_thermal_battery);

    const tabsEl = document.getElementById('m8m9-scaffold-tabs');
    tabsEl.innerHTML = (data.scaffolds || [])
      .map(
        (s) =>
          `<button type="button" class="seg-btn ${s.key === activeM8M9ScaffoldKey ? 'active' : ''}" data-key="${esc(s.key)}">${esc(s.milestone)} · ${esc(s.label.split(' ')[0])}</button>`
      )
      .join('');
    tabsEl.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadM8M9ScaffoldSource(btn.dataset.key));
    });
    loadM8M9ScaffoldSource(activeM8M9ScaffoldKey);
  }

  document.getElementById('btn-m8-calc-budget').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m8-m9/link-budget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        weather: document.getElementById('m8-weather').value,
        elevation_deg: Number(document.getElementById('m8-elevation').value),
      }),
    });
    renderM8LinkBudget(await res.json());
  });

  document.getElementById('btn-m8-blackout-flush').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m8-m9/blackout-flush', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        blackout_hours: Number(document.getElementById('m8-blackout-hrs').value),
        weather: document.getElementById('m8-weather').value,
      }),
    });
    const data = await res.json();
    if (data.report) renderM8FlushReport(data.report);
    loadMesh();
  });

  document.getElementById('btn-m9-failover').addEventListener('click', async () => {
    await fetch('/api/v1/m8-m9/terminals/failover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    loadM8M9();
    loadMesh();
  });

  document.getElementById('btn-m9-term-reset').addEventListener('click', async () => {
    await fetch('/api/v1/m8-m9/terminals/reset', { method: 'POST' });
    loadM8M9();
  });

  document.getElementById('btn-m9-rf-check').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m8-m9/compliance/rf-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json();
    document.getElementById('sat-events').textContent = `[M9 RF INTERLOCK] ${data.message}\n` + document.getElementById('sat-events').textContent;
  });

  document.getElementById('btn-m9-thermal-run').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m8-m9/field-thermal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ambient_min_c: Number(document.getElementById('m9-amb-min').value),
        battery_pack_wh: Number(document.getElementById('m9-bat-wh').value),
      }),
    });
    renderM9Thermal(await res.json());
  });

  document.getElementById('btn-run-m8m9-qa').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-m8m9-qa');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/tests/m8-m9', { method: 'POST' });
      const data = await res.json();
      document.getElementById('m8m9-qa-body').innerHTML = data.results
        .map(
          (r) => `
          <tr>
            <td class="mono">${esc(r.id)}</td>
            <td class="mono">${esc(r.milestone)}</td>
            <td style="font-weight:500;">${esc(r.name)}</td>
            <td class="mono ${r.passed ? 'state-ok' : 'state-err'}">${r.passed ? '● PASS' : '✖ FAIL'}</td>
            <td class="mono">${r.ms} ms</td>
            <td class="mono" style="font-size:0.76rem;color:var(--text-secondary);">${esc(r.detail)}</td>
          </tr>
        `
        )
        .join('');
      loadM8M9();
    } finally {
      btn.disabled = false;
    }
  });

  // --- VIEW 3: HYBRID OWN + CLOUD GPU RENDER FARM ---
  async function setWorkerState(workerId, status) {
    await fetch(`/api/v1/farm/worker/${encodeURIComponent(workerId)}/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    loadCluster();
  }

  async function loadCluster() {
    const res = await fetch('/api/v1/farm/cluster');
    const data = await res.json();
    state.cluster = data;

    document.getElementById('policy-prefer-own').value = String(Boolean(data.policy.prefer_own_gpu));
    document.getElementById('policy-cloud-spill').value = String(Boolean(data.policy.allow_cloud_spillover));
    document.getElementById('policy-max-cost').value = data.policy.max_cloud_cost_per_job_usd;
    document.getElementById('farm-spend-meta').textContent = `${data.own_count} own · ${data.cloud_count} cloud · ${data.total_vram_gb} GB VRAM · Cloud spend $${data.total_cloud_cost_usd.toFixed(3)}`;

    const cardsEl = document.getElementById('gpu-cluster-cards');
    cardsEl.innerHTML = data.workers
      .map(
        (w) => `
        <div class="stage-item" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">
              <strong class="mono" style="font-size:0.8rem;">${esc(w.worker_id)}</strong>
              <span class="mono ${stateToneClass(w.status)}" style="font-size:0.74rem;">${esc(w.status.toUpperCase())}</span>
            </div>
            <div style="font-size:0.84rem;font-weight:600;margin-top:2px;">${esc(w.gpu_model)}</div>
            <div class="meta-line mono" style="margin-top:4px;font-size:0.72rem;">
              <span>${w.tier === 'own' ? 'Own Server' : 'Cloud GPU'}</span>
              <span class="meta-sep">·</span>
              <span>${w.vram_gb} GB</span>
              <span class="meta-sep">·</span>
              <span>$${w.hourly_cost_usd.toFixed(2)}/hr</span>
            </div>
            <div class="meta-line mono" style="margin-top:4px;font-size:0.72rem;">
              <span>Jobs ${w.jobs_completed}</span>
              <span class="meta-sep">·</span>
              <span>Load ${w.utilization_pct}%</span>
              <span class="meta-sep">·</span>
              <span>$${w.total_cost_usd.toFixed(3)}</span>
            </div>
          </div>
          <div class="btn-group">
            <button class="preset-btn worker-state-btn" data-worker="${esc(w.worker_id)}" data-state="idle">Idle</button>
            <button class="preset-btn worker-state-btn" data-worker="${esc(w.worker_id)}" data-state="busy">Busy</button>
            <button class="preset-btn worker-state-btn" data-worker="${esc(w.worker_id)}" data-state="offline">Offline</button>
            ${
              w.tier === 'cloud' && w.worker_id !== 'cloud-a100-01' && w.worker_id !== 'cloud-h100-01'
                ? `<button class="preset-btn worker-term-btn" data-worker="${esc(w.worker_id)}" style="color:var(--err);">Term</button>`
                : ''
            }
          </div>
        </div>
      `
      )
      .join('');

    cardsEl.querySelectorAll('.worker-state-btn').forEach((btn) => {
      btn.addEventListener('click', () => setWorkerState(btn.dataset.worker, btn.dataset.state));
    });
    cardsEl.querySelectorAll('.worker-term-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await fetch('/api/v1/m4-m7/cloud/terminate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ worker_id: btn.dataset.worker }),
        });
        loadCluster();
        loadM4M7();
      });
    });
  }

  document.getElementById('btn-policy-save').addEventListener('click', async () => {
    await fetch('/api/v1/farm/policy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prefer_own_gpu: document.getElementById('policy-prefer-own').value === 'true',
        allow_cloud_spillover: document.getElementById('policy-cloud-spill').value === 'true',
        max_cloud_cost_per_job_usd: Number(document.getElementById('policy-max-cost').value),
      }),
    });
    loadCluster();
  });

  function inspectJobInFarm(job) {
    document.getElementById('api-manifest-meta').textContent = `${job.job_id} · ${job.job_type} · ${job.state}`;
    document.getElementById('api-response').textContent = JSON.stringify(
      job.metadata?.workflow_manifest || job,
      null,
      2
    );
    const box = document.getElementById('api-preview');
    if (job.result_path) {
      box.innerHTML = `
        <img src="${esc(job.result_path)}?t=${Date.now()}" alt="Render output ${esc(job.job_id)}" referrerpolicy="no-referrer" />
        <div class="meta-line mono">
          <span>${esc(job.metadata?.assigned_worker || 'farm')}</span>
          <span class="meta-sep">·</span>
          <span>${formatBytes(job.metadata?.result_bytes)}</span>
          <span class="meta-sep">·</span>
          <span>SHA-256 ${esc((job.result_hash || '').slice(0, 16))}</span>
        </div>
      `;
    } else {
      box.innerHTML = `<span class="state-err" style="font-size:0.84rem;">${esc(job.error || 'Job not yet rendered.')}</span>`;
    }
  }

  function renderJobsTable() {
    const tbody = document.getElementById('jobs-table-body');
    const filtered = state.jobs.filter((j) => {
      if (state.jobFilter === 'all') return true;
      if (state.jobFilter === 'active') {
        return j.state !== 'DELIVERED' && j.state !== 'COMPLETED' && j.state !== 'FAILED';
      }
      return j.state === state.jobFilter;
    });

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="color:var(--text-muted);">No matching jobs in registry.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((j) => {
        const ratio = j.metadata?.compression_ratio ? `${j.metadata.compression_ratio}x` : '—';
        const worker = j.metadata?.assigned_worker
          ? `${j.metadata.assigned_worker} (${j.metadata.worker_tier || 'gpu'})`
          : j.source_node;
        return `
          <tr class="clickable" data-job-id="${esc(j.job_id)}">
            <td class="mono">${esc(j.job_id)}</td>
            <td class="mono">${esc(j.job_type)}</td>
            <td class="mono">${esc(worker)}</td>
            <td class="mono ${stateToneClass(j.state)}">${esc(j.state)}</td>
            <td class="mono">${j.width}×${j.height}</td>
            <td class="mono">${esc(ratio)}</td>
            <td>${esc(j.prompt.slice(0, 52))}${j.prompt.length > 52 ? '…' : ''}</td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr.clickable').forEach((tr) => {
      tr.addEventListener('click', () => {
        const job = state.jobs.find((x) => x.job_id === tr.dataset.jobId);
        if (job) inspectJobInFarm(job);
      });
    });
  }

  async function loadJobs() {
    const res = await fetch('/api/v1/jobs');
    const data = await res.json();
    state.jobs = data.jobs || [];
    renderJobsTable();
  }

  document.querySelectorAll('#job-filter-bar .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.jobFilter = btn.dataset.filter;
      document.querySelectorAll('#job-filter-bar .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === state.jobFilter);
      });
      renderJobsTable();
    });
  });

  document.getElementById('btn-api-submit').addEventListener('click', async () => {
    const seedVal = document.getElementById('api-seed').value.trim();
    const loraVal = document.getElementById('api-lora').value.trim();
    const payload = {
      job_type: document.getElementById('api-workload').value,
      model_id: document.getElementById('api-model').value,
      priority: document.getElementById('api-priority').value,
      input: {
        prompt: document.getElementById('api-prompt').value,
        width: Number(document.getElementById('api-width').value),
        height: Number(document.getElementById('api-height').value),
      },
    };
    if (seedVal !== '' && Number.isFinite(Number(seedVal))) payload.seed = Number(seedVal);
    if (loraVal) payload.lora = loraVal;

    const res = await fetch('/api/v1/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const job = await res.json();
    inspectJobInFarm(job);
    loadJobs();
    loadCluster();
    loadM4M7();
  });

  document.getElementById('btn-health-check').addEventListener('click', async () => {
    const res = await fetch('/health');
    document.getElementById('api-response').textContent = JSON.stringify(await res.json(), null, 2);
  });

  // --- M4–M7 RENDER FARM LAB HANDLERS ---
  let activeM4M7ScaffoldKey = 'compose';

  async function loadM4M7ScaffoldSource(key) {
    activeM4M7ScaffoldKey = key;
    document.querySelectorAll('#m4m7-scaffold-tabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.key === key);
    });
    const res = await fetch(`/api/v1/m4-m7/scaffold/${encodeURIComponent(key)}`);
    const data = await res.json();
    document.getElementById('m4m7-scaffold-code').textContent = `# ${data.relPath}\n\n${data.content || ''}`;
  }

  function renderDistributedBlenderReport(report) {
    if (!report) return;
    document.getElementById('m6-blender-meta').textContent =
      `${report.job_id} · ${report.total_frames} frames · ${report.frames_lost} lost`;
    document.getElementById('m6-batches-body').innerHTML = (report.batches || [])
      .map((b) => {
        const statusLabel =
          b.status === 'crashed_partial'
            ? '▲ CRASHED (Checkpointed)'
            : b.status === 'recovered_completed'
              ? `● RECOVERED → ${b.recovered_by_worker_id}`
              : '● COMPLETED';
        const tone =
          b.status === 'crashed_partial' ? 'state-warn' : 'state-ok';
        return `
          <tr>
            <td class="mono" style="font-size:0.74rem;">${esc(b.batch_id)}</td>
            <td class="mono" style="font-size:0.74rem;">${b.frame_start}–${b.frame_end} (${b.completed_frames.length})</td>
            <td class="mono" style="font-size:0.74rem;">${esc(b.recovered_by_worker_id || b.assigned_worker_id)}</td>
            <td class="mono ${tone}" style="font-size:0.73rem;">${esc(statusLabel)}</td>
          </tr>
        `;
      })
      .join('');
  }

  async function loadM4M7() {
    const res = await fetch('/api/v1/m4-m7/status');
    const data = await res.json();
    const store = data.object_store;
    const models = data.models || [];
    const billing = data.cloud_billing;
    const scaffolds = data.scaffolds || [];

    const stagedCount = models.filter((m) => m.staged_on_ground_nvme).length;
    document.getElementById('m4m7-meta').textContent =
      `${data.milestone_range} · ${store.storage_root} (${store.total_objects} objects, ${formatBytes(store.total_bytes)}) · ${stagedCount}/${models.length} models NVMe-staged`;

    document.getElementById('m4m7-kpis').innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">M4 Disk Object Store</div>
        <div class="kpi-value">${store.total_objects}<span class="kpi-unit">objs</span></div>
        <div class="kpi-sub">${formatBytes(store.total_bytes)} · S3/MinIO layout</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">M4/M5 Model Registry</div>
        <div class="kpi-value">${stagedCount}/${models.length}<span class="kpi-unit">staged</span></div>
        <div class="kpi-sub">SDXL · FLUX · Wan2.1 · Blender 4.3</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">M6 Blender Checkpoints</div>
        <div class="kpi-value">${store.buckets.checkpoints.objects}<span class="kpi-unit">files</span></div>
        <div class="kpi-sub">${(data.distributed_blender_history || []).length} distributed runs logged</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">M7 Hybrid Cloud Ledger</div>
        <div class="kpi-value">$${billing.total_cloud_spend_usd.toFixed(3)}</div>
        <div class="kpi-sub">${billing.active_cloud_workers} cloud active · cap $${billing.max_cloud_cost_per_job_usd.toFixed(2)}/job</div>
      </div>
    `;

    document.getElementById('m4-store-meta').textContent = `${store.storage_root} (${formatBytes(store.total_bytes)})`;
    document.getElementById('m4-buckets-summary').textContent =
      `Buckets: inputs (${store.buckets.inputs.objects}) · checkpoints (${store.buckets.checkpoints.objects}) · outputs (${store.buckets.outputs.objects})`;

    const modelsBody = document.getElementById('m4-models-body');
    modelsBody.innerHTML = models
      .map(
        (m) => `
        <tr>
          <td class="mono" style="font-size:0.74rem;">${esc(m.model_id)}</td>
          <td class="mono" style="font-size:0.74rem;">${m.min_vram_gb} GB</td>
          <td class="mono" style="font-size:0.74rem;">${m.disk_footprint_gb} GB</td>
          <td class="mono ${m.staged_on_ground_nvme ? 'state-ok' : 'state-warn'}" style="font-size:0.73rem;">${m.staged_on_ground_nvme ? '● STAGED' : '○ EVICTED'}</td>
          <td>
            <button class="preset-btn m4-stage-btn" data-model="${esc(m.model_id)}" data-staged="${m.staged_on_ground_nvme ? 'false' : 'true'}">
              ${m.staged_on_ground_nvme ? 'Evict' : 'Stage'}
            </button>
          </td>
        </tr>
      `
      )
      .join('');

    modelsBody.querySelectorAll('.m4-stage-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await fetch(`/api/v1/m4-m7/models/${encodeURIComponent(btn.dataset.model)}/stage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staged: btn.dataset.staged === 'true' }),
        });
        loadM4M7();
      });
    });

    if (data.distributed_blender_history && data.distributed_blender_history.length > 0) {
      renderDistributedBlenderReport(data.distributed_blender_history[0]);
    }

    document.getElementById('m7-billing-meta').textContent =
      `$${billing.total_cloud_spend_usd.toFixed(4)} · ${billing.recent_entries.length} entries`;
    document.getElementById('m7-billing-body').innerHTML = billing.recent_entries.length
      ? billing.recent_entries
          .map(
            (e) => `
          <tr>
            <td class="mono" style="font-size:0.72rem;">${esc(e.event)}</td>
            <td class="mono" style="font-size:0.72rem;">${esc(e.worker_id)}</td>
            <td class="mono" style="font-size:0.72rem;">$${e.cost_usd.toFixed(4)}</td>
            <td style="font-size:0.74rem;color:var(--text-secondary);">${esc(e.note)}</td>
          </tr>
        `
          )
          .join('')
      : '<tr><td colspan="4" style="color:var(--text-muted);">No cloud GPU charges yet — Own GPUs handle baseline work at $0.00/hr.</td></tr>';

    const tabsEl = document.getElementById('m4m7-scaffold-tabs');
    tabsEl.innerHTML = scaffolds
      .map(
        (s) =>
          `<button type="button" class="seg-btn ${s.key === activeM4M7ScaffoldKey ? 'active' : ''}" data-key="${esc(s.key)}">${esc(s.milestone)} · ${esc(s.label.split(' ')[0])}</button>`
      )
      .join('');
    tabsEl.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadM4M7ScaffoldSource(btn.dataset.key));
    });
    loadM4M7ScaffoldSource(activeM4M7ScaffoldKey);
  }

  document.getElementById('btn-m7-provision').addEventListener('click', async () => {
    const btn = document.getElementById('btn-m7-provision');
    btn.disabled = true;
    try {
      await fetch('/api/v1/m4-m7/cloud/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'RunPod Spot (IN-West)',
          gpu_model: 'NVIDIA L40S 48GB',
          vram_gb: 48,
          hourly_cost_usd: 0.99,
        }),
      });
      await loadCluster();
      await loadM4M7();
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-m6-blender-run').addEventListener('click', async () => {
    const btn = document.getElementById('btn-m6-blender-run');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/m4-m7/blender/distributed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          total_frames: Number(document.getElementById('m6-frame-count').value),
          simulate_worker_crash: document.getElementById('m6-crash-mode').value === 'true',
          prompt: document.getElementById('api-prompt').value,
        }),
      });
      const data = await res.json();
      if (data.report) renderDistributedBlenderReport(data.report);
      if (data.job) inspectJobInFarm(data.job);
      loadJobs();
      loadCluster();
      loadM4M7();
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-run-m4m7-qa').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-m4m7-qa');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/tests/m4-m7', { method: 'POST' });
      const data = await res.json();
      document.getElementById('m4m7-qa-body').innerHTML = data.results
        .map(
          (r) => `
          <tr>
            <td class="mono">${esc(r.id)}</td>
            <td class="mono">${esc(r.milestone)}</td>
            <td style="font-weight:500;">${esc(r.name)}</td>
            <td class="mono ${r.passed ? 'state-ok' : 'state-err'}">${r.passed ? '● PASS' : '✖ FAIL'}</td>
            <td class="mono">${r.ms} ms</td>
            <td class="mono" style="font-size:0.76rem;color:var(--text-secondary);">${esc(r.detail)}</td>
          </tr>
        `
        )
        .join('');
      loadCluster();
      loadJobs();
      loadM4M7();
    } finally {
      btn.disabled = false;
    }
  });

  // --- VIEW 4: SECURITY, M1–M3 FIELD LAB, FAULT INJECTION & 10-TARGET QA SUITE ---
  let activeScaffoldKey = 'ble';

  function renderM1M3Discovery(disc) {
    if (!disc) return;
    document.getElementById('m2-scan-meta').textContent =
      `${disc.trusted_links}/${disc.discovered_links} trusted · ${disc.scan_duration_ms} ms`;
    document.getElementById('m2-peers-body').innerHTML = (disc.peers || [])
      .map(
        (p) => `
        <tr>
          <td class="mono" style="font-size:0.74rem;">${esc(p.observer_node)} → ${esc(p.peer_node)}</td>
          <td class="mono" style="font-size:0.74rem;">${p.ble_rssi_dbm} dBm (${p.link_quality_pct}%)</td>
          <td class="mono" style="font-size:0.74rem;">${p.est_burst_mbps} Mbps</td>
          <td class="mono ${p.pki_trusted ? 'state-ok' : 'state-err'}" style="font-size:0.74rem;">${esc(p.selected_transport)}</td>
        </tr>
      `
      )
      .join('');
  }

  function renderM1M3Pki(pki) {
    if (!pki) return;
    document.getElementById('m1-crl-meta').textContent =
      `CA ${pki.ca_fingerprint} · CRL v${pki.crl_version} (${pki.revoked_count} revoked)`;

    const tbody = document.getElementById('m1-certs-body');
    tbody.innerHTML = (pki.certificates || [])
      .map(
        (c) => `
        <tr>
          <td class="mono" style="font-size:0.74rem;">${esc(c.node_id)}</td>
          <td class="mono" style="font-size:0.72rem;color:var(--text-secondary);">${esc(c.cert_id)} · ${esc(c.platform)}</td>
          <td class="mono ${c.revoked ? 'state-err' : 'state-ok'}" style="font-size:0.74rem;">${c.revoked ? '✖ REVOKED' : '● TRUSTED'}</td>
          <td>
            <button class="preset-btn m1-crl-btn" data-node="${esc(c.node_id)}" data-action="${c.revoked ? 'reinstate' : 'revoke'}">
              ${c.revoked ? 'Reinstate' : 'Revoke (CRL)'}
            </button>
          </td>
        </tr>
      `
      )
      .join('');

    tbody.querySelectorAll('.m1-crl-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const endpoint = btn.dataset.action === 'reinstate' ? '/api/v1/m1-m3/pki/reinstate' : '/api/v1/m1-m3/pki/revoke';
        await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ node_id: btn.dataset.node }),
        });
        loadM1M3();
        loadMesh();
      });
    });
  }

  async function loadScaffoldSource(key) {
    activeScaffoldKey = key;
    document.querySelectorAll('#m2-scaffold-tabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.key === key);
    });
    const res = await fetch(`/api/v1/m1-m3/scaffold/${encodeURIComponent(key)}`);
    const data = await res.json();
    document.getElementById('m2-scaffold-code').textContent = `// ${data.relPath}\n\n${data.content || ''}`;
  }

  async function loadM1M3() {
    const res = await fetch('/api/v1/m1-m3/status');
    const data = await res.json();
    const pki = data.pki;
    const sq = data.sqlite;
    const disc = data.discovery;

    document.getElementById('m1m3-meta').textContent =
      `${data.milestone_range} · DB ${sq.db_path} (${sq.journal_mode}) · ${sq.custody_events} custody events logged`;

    document.getElementById('m1m3-kpis').innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">M1 Offline Root CA</div>
        <div class="kpi-value">${pki.enrolled_count}<span class="kpi-unit">certs</span></div>
        <div class="kpi-sub">CRL v${pki.crl_version} · ${pki.revoked_count} revoked</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">M2 BLE / Wi-Fi Direct</div>
        <div class="kpi-value">${disc.trusted_links}/${disc.discovered_links}<span class="kpi-unit">links</span></div>
        <div class="kpi-sub">Scan ${disc.scan_duration_ms} ms · PKI-verified</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">M3 SQLite3 WAL Store</div>
        <div class="kpi-value state-ok">${esc(sq.journal_mode)}</div>
        <div class="kpi-sub">${sq.total_rows} rows · ${formatBytes(sq.db_bytes)} · ${sq.custody_events} logs</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Field Hardware Scaffolds</div>
        <div class="kpi-value">${data.scaffolds.filter((s) => s.exists).length}/${data.scaffolds.length}<span class="kpi-unit">files</span></div>
        <div class="kpi-sub">Kotlin BLE/Room + Linux systemd</div>
      </div>
    `;

    renderM1M3Pki(pki);
    renderM1M3Discovery(disc);

    const tabsEl = document.getElementById('m2-scaffold-tabs');
    tabsEl.innerHTML = data.scaffolds
      .map(
        (s) =>
          `<button type="button" class="seg-btn ${s.key === activeScaffoldKey ? 'active' : ''}" data-key="${esc(s.key)}">${esc(s.milestone)} · ${esc(s.label.split(' ')[0])}</button>`
      )
      .join('');
    tabsEl.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadScaffoldSource(btn.dataset.key));
    });
    loadScaffoldSource(activeScaffoldKey);
  }

  document.getElementById('btn-m1-enroll').addEventListener('click', async () => {
    const input = document.getElementById('m1-enroll-id');
    const nodeId = input.value.trim();
    if (!nodeId) return;
    await fetch('/api/v1/m1-m3/pki/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        node_id: nodeId,
        platform: document.getElementById('m1-enroll-platform').value,
      }),
    });
    input.value = '';
    loadM1M3();
    loadMesh();
  });

  document.getElementById('btn-run-ble-scan').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m1-m3/discover', { method: 'POST' });
    renderM1M3Discovery(await res.json());
    loadMesh();
  });

  document.getElementById('btn-run-m1m3-qa').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-m1m3-qa');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/tests/m1-m3', { method: 'POST' });
      const data = await res.json();
      document.getElementById('m1m3-qa-body').innerHTML = data.results
        .map(
          (r) => `
          <tr>
            <td class="mono">${esc(r.id)}</td>
            <td class="mono">${esc(r.milestone)}</td>
            <td style="font-weight:500;">${esc(r.name)}</td>
            <td class="mono ${r.passed ? 'state-ok' : 'state-err'}">${r.passed ? '● PASS' : '✖ FAIL'}</td>
            <td class="mono">${r.ms} ms</td>
            <td class="mono" style="font-size:0.76rem;color:var(--text-secondary);">${esc(r.detail)}</td>
          </tr>
        `
        )
        .join('');
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-run-qa').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-qa');
    btn.disabled = true;
    document.getElementById('qa-summary-meta').textContent = 'Running 10 acceptance tests...';
    try {
      const res = await fetch('/api/v1/tests/acceptance', { method: 'POST' });
      const data = await res.json();
      document.getElementById('qa-summary-meta').innerHTML = `<span class="${data.all_passed ? 'state-ok' : 'state-err'}">${data.passed}/${data.total} targets passed</span>`;
      document.getElementById('qa-results-body').innerHTML = data.results
        .map(
          (r) => `
          <tr>
            <td class="mono">${String(r.id).padStart(2, '0')}</td>
            <td style="font-weight:500;">${esc(r.name)}</td>
            <td class="mono" style="color:var(--text-secondary);">${esc(r.target)}</td>
            <td class="mono ${r.passed ? 'state-ok' : 'state-err'}">${r.passed ? '● PASS' : '✖ FAIL'}</td>
            <td class="mono">${r.ms} ms</td>
            <td class="mono" style="font-size:0.78rem;color:var(--text-secondary);">${esc(r.detail)}</td>
          </tr>
        `
        )
        .join('');
    } finally {
      btn.disabled = false;
    }
  });

  const special10Btn = document.getElementById('btn-run-special10');
  if (special10Btn) {
    special10Btn.addEventListener('click', async () => {
      special10Btn.disabled = true;
      document.getElementById('special10-summary-meta').textContent = 'Running 10 Section 16 failure scenarios...';
      try {
        const res = await fetch('/api/v1/tests/special-10', { method: 'POST' });
        const data = await res.json();
        document.getElementById('special10-summary-meta').innerHTML = `<span class="${data.all_passed ? 'state-ok' : 'state-err'}">${data.passed}/${data.total} disaster-recovery scenarios passed</span>`;
        document.getElementById('special10-results-body').innerHTML = data.results
          .map(
            (r) => `
            <tr>
              <td class="mono">${String(r.id).padStart(2, '0')}</td>
              <td style="font-weight:500;">${esc(r.scenario)}</td>
              <td style="font-size:0.8rem;color:var(--text-secondary);">${esc(r.fault_injected)}</td>
              <td class="mono ${r.passed ? 'state-ok' : 'state-err'}">${r.passed ? '● PASS' : '✖ FAIL'}</td>
              <td class="mono">${r.ms} ms</td>
              <td class="mono" style="font-size:0.78rem;color:var(--text-secondary);">${esc(r.detail)}</td>
            </tr>
          `
          )
          .join('');
      } finally {
        special10Btn.disabled = false;
      }
    });
  }

  function collectMeshBundles() {
    if (!state.mesh) return [];
    const map = new Map();
    for (const node of state.mesh.nodes_list) {
      for (const b of node.bundles || []) {
        const existing = map.get(b.bundle_id);
        if (!existing || b.status !== 'delivered' || b.hop_count >= existing.hop_count) {
          map.set(b.bundle_id, { ...b, current_node: node.node_id });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.created_at - a.created_at);
  }

  function renderSecurityView() {
    const bundles = collectMeshBundles();
    document.getElementById('bundle-count-meta').textContent = `${bundles.length} bundle(s)`;
    const listEl = document.getElementById('bundle-list');

    if (!bundles.length) {
      listEl.innerHTML =
        '<div style="color:var(--text-muted);font-size:0.84rem;">No bundles in the mesh yet. Submit a job in Mission Control first.</div>';
      document.getElementById('sec-chunk-grid').innerHTML = '';
      document.getElementById('sec-envelope-info').textContent = '';
      ['btn-sec-verify', 'btn-sec-corrupt', 'btn-sec-drop', 'btn-sec-tamper', 'btn-sec-recover'].forEach(
        (id) => (document.getElementById(id).disabled = true)
      );
      return;
    }

    if (!state.selectedBundleId || !bundles.some((b) => b.bundle_id === state.selectedBundleId)) {
      state.selectedBundleId = bundles[0].bundle_id;
    }

    listEl.innerHTML = bundles
      .map((b) => {
        const active = b.bundle_id === state.selectedBundleId;
        const damaged = (b.damaged_chunk_ids || []).length;
        return `
          <button type="button" class="node-strip-item ${active ? 'selected' : ''}" data-bundle-id="${esc(b.bundle_id)}" style="width:100%;">
            <div class="node-strip-name">${esc(b.bundle_id.slice(0, 12))} · ${esc(b.metadata?.type || 'bundle')}</div>
            <div class="node-strip-role">${esc(b.source_node)} → ${esc(b.destination_node)}</div>
            <div class="node-strip-stat ${damaged > 0 ? 'state-err' : ''}">
              Node: ${esc(b.current_node)} · ${b.healthy_chunks}/${b.total_chunks} chunks · ${esc(b.status)}
            </div>
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('.node-strip-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedBundleId = btn.dataset.bundleId;
        renderSecurityView();
      });
    });

    const selected = bundles.find((b) => b.bundle_id === state.selectedBundleId);
    if (!selected) return;

    ['btn-sec-verify', 'btn-sec-corrupt', 'btn-sec-drop', 'btn-sec-tamper', 'btn-sec-recover'].forEach(
      (id) => (document.getElementById(id).disabled = false)
    );

    document.getElementById('sec-bundle-meta').textContent = `${selected.bundle_id.slice(0, 12)} · On ${selected.current_node} · Hops ${selected.hop_count}`;
    document.getElementById('sec-envelope-info').innerHTML = `
      <span class="mono">Cipher: ${esc(selected.metadata?.e2ee_algorithm || 'none')}</span>
      <span class="meta-sep">·</span>
      <span class="mono">Signature: ${esc(selected.signature_preview || 'unsigned')}</span>
      <span class="meta-sep">·</span>
      <span class="mono">Route: ${esc((selected.route_trace || []).join(' → '))}</span>
    `;

    document.getElementById('sec-chunk-grid').innerHTML = (selected.chunks || [])
      .map((c) => {
        const ok = c.valid && !c.missing;
        const label = c.missing ? '✖ Missing' : !ok ? '✖ Hash Fail' : '● Verified';
        return `
          <div class="chunk-cell ${ok ? 'healthy' : 'damaged'}">
            <div style="font-weight:600;">Chunk #${c.chunk_id}</div>
            <div class="${ok ? 'state-ok' : 'state-err'}">${label}</div>
            <div style="color:var(--text-muted);">${c.bytes} B · @${c.offset}</div>
            <div style="color:var(--text-muted);">${esc(c.actual_hash)}</div>
          </div>
        `;
      })
      .join('');
  }

  document.getElementById('btn-sec-verify').addEventListener('click', async () => {
    if (!state.selectedBundleId) return;
    const res = await fetch(`/api/v1/bundles/${encodeURIComponent(state.selectedBundleId)}/verify`, {
      method: 'POST',
    });
    const data = await res.json();
    document.getElementById('sec-output').textContent = JSON.stringify(data, null, 2);
  });

  async function injectFault(mode) {
    if (!state.selectedBundleId) return;
    const res = await fetch(`/api/v1/bundles/${encodeURIComponent(state.selectedBundleId)}/fault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, chunk_id: 0 }),
    });
    const data = await res.json();
    state.mesh = data.mesh;
    document.getElementById('sec-output').textContent = JSON.stringify(
      { action: mode, bundle_id: state.selectedBundleId, damaged_chunk_ids: data.bundle.damaged_chunk_ids, status: data.bundle.status },
      null,
      2
    );
    renderMeshView();
    renderSecurityView();
  }

  document.getElementById('btn-sec-corrupt').addEventListener('click', () => injectFault('corrupt_chunk'));
  document.getElementById('btn-sec-drop').addEventListener('click', () => injectFault('drop_chunk'));
  document.getElementById('btn-sec-tamper').addEventListener('click', () => injectFault('tamper_signature'));

  document.getElementById('btn-sec-recover').addEventListener('click', async () => {
    if (!state.selectedBundleId) return;
    const res = await fetch(`/api/v1/bundles/${encodeURIComponent(state.selectedBundleId)}/recover`, {
      method: 'POST',
    });
    const data = await res.json();
    if (data.mesh) state.mesh = data.mesh;
    document.getElementById('sec-output').textContent = JSON.stringify(
      {
        recovered_chunks: data.recovered_chunks,
        signature_restored: data.signature_restored,
        bytes_retransmitted: data.bytes_retransmitted,
        total_bundle_bytes: data.total_bundle_bytes,
        bandwidth_saved_pct: `${data.bandwidth_saved_pct}%`,
      },
      null,
      2
    );
    renderMeshView();
    renderSecurityView();
  });

  // --- VIEW 5: CLOUD DYNASTY INTELLIGENCE LAB (CD-UMPI-001) ---
  function severityClass(sev) {
    const up = String(sev || '').toUpperCase();
    if (up === 'CRITICAL' || up === 'HIGH') return 'state-err';
    if (up === 'MEDIUM') return 'state-warn';
    if (up === 'LOW') return 'state-ok';
    return 'state-info';
  }

  function switchIntelSubtab(tabName) {
    state.intelSubtab = tabName;
    document.querySelectorAll('#intel-subtabs .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.subtab === tabName);
    });
    document.querySelectorAll('.intel-subpanel').forEach((panel) => {
      panel.style.display = panel.id === `intel-panel-${tabName}` ? '' : 'none';
    });
  }

  document.querySelectorAll('#intel-subtabs .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchIntelSubtab(btn.dataset.subtab));
  });

  function renderKnowledgeGraphSvg(kg) {
    const el = document.getElementById('intel-kg-svg');
    if (!kg || !kg.nodes) return;
    const byId = Object.fromEntries(kg.nodes.map((n) => [n.id, n]));
    const colStyle = {
      profession: { stroke: '#C8A96B', fill: '#14120E', text: '#DFC388' },
      technology: { stroke: '#315D91', fill: '#0A1322', text: '#8DB8E6' },
      module: { stroke: '#6550A0', fill: '#120F20', text: '#B9A7E6' },
      deliverable: { stroke: '#AAB7C8', fill: '#101827', text: '#F4F3EF' },
    };

    const edgesSvg = (kg.edges || [])
      .map((e) => {
        const a = byId[e.from];
        const b = byId[e.to];
        if (!a || !b) return '';
        const x1 = a.x + 84;
        const x2 = b.x - 84;
        const cx = (x1 + x2) / 2;
        return `<path d="M ${x1} ${a.y} C ${cx} ${a.y}, ${cx} ${b.y}, ${x2} ${b.y}" fill="none" stroke="#252F3D" stroke-width="1.4" />`;
      })
      .join('');

    const nodesSvg = kg.nodes
      .map((n) => {
        const st = colStyle[n.group] || colStyle.module;
        return `
          <g>
            <rect x="${n.x - 84}" y="${n.y - 18}" width="168" height="36" rx="8"
              fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.3" />
            <text x="${n.x}" y="${n.y + 4}" text-anchor="middle" fill="${st.text}"
              font-family="IBM Plex Mono, monospace" font-size="9.5" font-weight="500">
              ${esc(n.label)}
            </text>
          </g>
        `;
      })
      .join('');

    el.innerHTML = `
      <svg viewBox="0 0 920 376" role="img" aria-label="Cloud Dynasty Knowledge Graph">
        <rect width="920" height="376" fill="#030509" />
        <text x="105" y="20" text-anchor="middle" fill="#C8A96B" font-family="IBM Plex Mono, monospace" font-size="9.5">PROFESSIONS</text>
        <text x="345" y="20" text-anchor="middle" fill="#689CD2" font-family="IBM Plex Mono, monospace" font-size="9.5">TECHNOLOGIES</text>
        <text x="590" y="20" text-anchor="middle" fill="#B9A7E6" font-family="IBM Plex Mono, monospace" font-size="9.5">SYSTEM MODULES</text>
        <text x="810" y="20" text-anchor="middle" fill="#D9E0E8" font-family="IBM Plex Mono, monospace" font-size="9.5">DELIVERABLES</text>
        ${edgesSvg}
        ${nodesSvg}
      </svg>
    `;
  }

  function renderEnergySection(energy) {
    if (!energy) return;
    document.getElementById('en-jobs').value = energy.inputs.daily_jobs;
    document.getElementById('en-sun').value = energy.inputs.peak_sun_hours;
    document.getElementById('en-autonomy').value = energy.inputs.autonomy_days;
    document.getElementById('en-sat-hrs').value = energy.inputs.sat_active_hours_per_day;
    document.getElementById('en-gw-w').value = energy.inputs.gateway_watts;
    document.getElementById('en-sat-w').value = energy.inputs.sat_modem_watts;
    document.getElementById('en-gpu-w').value = energy.inputs.own_gpu_tdp_watts;
    document.getElementById('en-kwh').value = energy.inputs.electricity_usd_per_kwh;

    document.getElementById('intel-energy-kpis').innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">Off-Grid Solar Array</div>
        <div class="kpi-value">${energy.recommended_solar_wp}<span class="kpi-unit">Wp</span></div>
        <div class="kpi-sub">${energy.field_gateway_daily_wh} Wh/day gateway load</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">LiFePO4 Battery Bank</div>
        <div class="kpi-value">${energy.recommended_lifepo4_ah_12v}<span class="kpi-unit">Ah</span></div>
        <div class="kpi-sub">${energy.recommended_battery_wh} Wh @ 12.8V (${energy.inputs.autonomy_days}d reserve)</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Ground GPU Electricity</div>
        <div class="kpi-value">$${energy.ground_electricity_daily_usd.toFixed(2)}<span class="kpi-unit">/day</span></div>
        <div class="kpi-sub">${energy.ground_gpu_daily_kwh} kWh · vs $${energy.cloud_equivalent_daily_usd.toFixed(2)} cloud</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Peak GPU Cooling Load</div>
        <div class="kpi-value">${energy.cooling_btu_per_hour}<span class="kpi-unit">BTU/hr</span></div>
        <div class="kpi-sub">Est. ${energy.estimated_daily_co2_kg} kg CO₂/day grid</div>
      </div>
    `;

    const maxWh = Math.max(1, ...energy.breakdown.map((b) => b.daily_wh));
    const bars = energy.breakdown
      .map((b, i) => {
        const y = 26 + i * 40;
        const barW = Math.max(14, Math.round((b.daily_wh / maxWh) * 460));
        const fill = i === 3 ? '#C8A96B' : '#315D91';
        return `
          <text x="16" y="${y + 15}" fill="#D9E0E8" font-family="Manrope, sans-serif" font-size="11">${esc(b.subsystem)}</text>
          <rect x="278" y="${y + 2}" width="${barW}" height="18" rx="4" fill="${fill}" fill-opacity="0.86" />
          <text x="${288 + barW}" y="${y + 15}" fill="#F4F3EF" font-family="IBM Plex Mono, monospace" font-size="10.5">${b.daily_wh} Wh/d (${b.avg_watts} W avg)</text>
        `;
      })
      .join('');

    document.getElementById('intel-energy-svg').innerHTML = `
      <svg viewBox="0 0 880 194" role="img" aria-label="Daily Energy Consumption Breakdown">
        <rect width="880" height="194" fill="#030509" />
        <text x="16" y="16" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="9.5">
          ESTIMATED DAILY ENERGY BUDGET BY SUBSYSTEM (COSMIC BLUE = OFF-GRID SOLAR FIELD · DYNASTY GOLD = GROUND GPU FARM)
        </text>
        ${bars}
      </svg>
    `;

    document.getElementById('intel-energy-body').innerHTML = energy.breakdown
      .map(
        (b) => `
        <tr>
          <td style="font-weight:500;">${esc(b.subsystem)}</td>
          <td class="mono">${b.avg_watts} W</td>
          <td class="mono">${b.daily_wh} Wh</td>
          <td style="color:var(--text-secondary);">${esc(b.notes)}</td>
        </tr>
      `
      )
      .join('');

    document.getElementById('intel-energy-assumptions').textContent = energy.assumptions
      .map((a, idx) => `${idx + 1}. ${a}`)
      .join('\n');
  }

  function renderAuditSection(audit) {
    if (!audit) return;
    document.getElementById('intel-audit-counts').textContent =
      `CRITICAL ${audit.counts.CRITICAL} · HIGH ${audit.counts.HIGH} · MEDIUM ${audit.counts.MEDIUM} · LOW ${audit.counts.LOW} · INFO ${audit.counts.INFORMATIONAL}`;

    document.getElementById('intel-audit-body').innerHTML = audit.findings
      .map(
        (f) => `
        <tr>
          <td class="mono">${esc(f.id)}${f.live_triggered ? ' *' : ''}</td>
          <td class="mono">${esc(f.domain)}</td>
          <td class="mono ${severityClass(f.severity)}">${esc(f.severity)}</td>
          <td>
            <div style="font-weight:600;margin-bottom:2px;">${esc(f.title)}</div>
            <div style="font-size:0.8rem;color:var(--text-secondary);">${esc(f.observation)}</div>
          </td>
          <td style="font-size:0.82rem;">${esc(f.recommendation)}</td>
        </tr>
      `
      )
      .join('');
  }

  function renderIntelligenceView(data) {
    if (!data) return;
    const audit = data.engine_05_audit_intelligence;
    const energy = data.engine_08_energy_intelligence;

    document.getElementById('intel-posture-meta').textContent =
      `${data.system_id} · ${audit.overall_posture} · Synced ${data.generated_at.slice(11, 19)} UTC`;

    document.getElementById('intel-kpis').innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">Active Organization</div>
        <div class="kpi-value">${data.activated_teams.length}+${data.discovered_professions.length}<span class="kpi-unit">roles</span></div>
        <div class="kpi-sub">12 core teams + 4 discovered</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Simulation Coverage</div>
        <div class="kpi-value">${data.engine_04_simulation_lab.length}/10<span class="kpi-unit">scenarios</span></div>
        <div class="kpi-sub">Live emulated + labeled models</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Independent Audit</div>
        <div class="kpi-value ${audit.counts.CRITICAL > 0 ? 'state-err' : 'state-warn'}">${audit.counts.CRITICAL}C / ${audit.counts.HIGH}H</div>
        <div class="kpi-sub">${audit.findings.length} total findings logged</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Off-Grid Gateway Sizing</div>
        <div class="kpi-value">${energy.recommended_solar_wp}<span class="kpi-unit">Wp PV</span></div>
        <div class="kpi-sub">${energy.recommended_lifepo4_ah_12v} Ah LiFePO4 · ${energy.inputs.autonomy_days}d autonomy</div>
      </div>
    `;

    renderKnowledgeGraphSvg(data.engine_01_knowledge_graph);
    document.getElementById('intel-kg-mermaid').textContent = data.engine_01_knowledge_graph.mermaid;

    document.getElementById('intel-discovered-list').innerHTML = data.discovered_professions
      .map(
        (p) => `
        <div class="stage-item">
          <div class="stage-name">${esc(p.profession)}</div>
          <div class="stage-desc">${esc(p.why_needed)}</div>
          <div class="meta-line mono" style="margin-top:6px;font-size:0.72rem;">
            <span class="state-info">${esc(p.integrated_output)}</span>
          </div>
        </div>
      `
      )
      .join('');

    document.getElementById('intel-workstreams-list').innerHTML = data.engine_02_parallel_workstreams
      .map(
        (w) => `
        <div class="stage-item">
          <div class="stage-num">${esc(w.lead_teams)}</div>
          <div class="stage-name">${esc(w.workstream)}</div>
          <div class="stage-desc">${esc(w.conflict_resolved)}</div>
        </div>
      `
      )
      .join('');

    document.getElementById('intel-sim-body').innerHTML = data.engine_04_simulation_lab
      .map(
        (s) => `
        <tr>
          <td class="mono">${String(s.id).padStart(2, '0')}</td>
          <td>
            <div style="font-weight:600;">${esc(s.category)}</div>
            <div class="mono ${s.mode === 'LIVE_EMULATED' ? 'state-ok' : 'state-info'}" style="font-size:0.74rem;margin-top:2px;">
              ${s.mode === 'LIVE_EMULATED' ? '● LIVE EMULATED' : '◆ THEORETICAL MODEL'}
            </div>
          </td>
          <td style="font-size:0.8rem;color:var(--text-secondary);">
            <div>${esc(s.initial_conditions)}</div>
            <div style="margin-top:4px;color:var(--text-muted);">Assumptions: ${esc(s.assumptions)}</div>
          </td>
          <td style="font-size:0.8rem;">${esc(s.recovery_mechanism)}</td>
          <td class="mono" style="font-size:0.78rem;">${esc(s.measurable_output)}</td>
        </tr>
      `
      )
      .join('');

    renderAuditSection(audit);
    renderEnergySection(energy);

    document.getElementById('intel-innovation-grid').innerHTML = data.engine_03_innovation_lab
      .map(
        (inv) => `
        <div class="stage-item">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
            <span class="stage-num">${esc(inv.id)}</span>
            <span class="mono ${inv.tier === 'PROVEN' ? 'state-ok' : inv.tier === 'EXPERIMENTAL' ? 'state-warn' : 'state-info'}" style="font-size:0.72rem;">${esc(inv.tier)}</span>
          </div>
          <div class="stage-name">${esc(inv.title)}</div>
          <div class="stage-desc">${esc(inv.innovation)}</div>
          <div class="stage-desc" style="color:var(--text-muted);margin-top:6px;">
            Benefit: ${esc(inv.benefits)}<br/>Validation: ${esc(inv.validation)}
          </div>
        </div>
      `
      )
      .join('');

    document.getElementById('intel-meta-improvements').innerHTML = data.engine_06_meta_intelligence.improvements
      .map(
        (imp) => `
        <div class="stage-item">
          <div class="stage-num">${esc(imp.area)}</div>
          <div class="stage-desc" style="color:var(--text-primary);">${esc(imp.finding)}</div>
          <div class="stage-desc" style="margin-top:4px;">Impact: ${esc(imp.impact)}</div>
        </div>
      `
      )
      .join('');

    document.getElementById('intel-open-questions').innerHTML = data.engine_06_meta_intelligence.unresolved_questions
      .map(
        (q, i) => `
        <div class="stage-item">
          <div class="stage-num">Open Question ${i + 1}</div>
          <div class="stage-desc" style="color:var(--text-primary);">${esc(q)}</div>
        </div>
      `
      )
      .join('');
  }

  async function loadIntelligence() {
    const res = await fetch('/api/v1/intelligence/overview');
    state.intelligence = await res.json();
    renderIntelligenceView(state.intelligence);
  }

  document.getElementById('btn-intel-refresh').addEventListener('click', loadIntelligence);

  document.getElementById('btn-energy-calc').addEventListener('click', async () => {
    const res = await fetch('/api/v1/intelligence/energy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        daily_jobs: Number(document.getElementById('en-jobs').value),
        peak_sun_hours: Number(document.getElementById('en-sun').value),
        autonomy_days: Number(document.getElementById('en-autonomy').value),
        sat_active_hours_per_day: Number(document.getElementById('en-sat-hrs').value),
        gateway_watts: Number(document.getElementById('en-gw-w').value),
        sat_modem_watts: Number(document.getElementById('en-sat-w').value),
        own_gpu_tdp_watts: Number(document.getElementById('en-gpu-w').value),
        electricity_usd_per_kwh: Number(document.getElementById('en-kwh').value),
      }),
    });
    const data = await res.json();
    renderEnergySection(data.energy);
    renderAuditSection(data.audit);
  });

  // --- VIEW 6: MASTER BLUEPRINT ---
  function initArchitectureBlueprint() {
    document.getElementById('layers-grid').innerHTML = LAYERS_8.map(
      ([num, title, desc]) => `
        <div class="stage-item">
          <div class="stage-num">${esc(num)}</div>
          <div class="stage-name">${esc(title)}</div>
          <div class="stage-desc">${esc(desc)}</div>
        </div>
      `
    ).join('');

    document.getElementById('hardware-grid').innerHTML = HARDWARE_STAGES.map(
      (h) => `
        <div class="stage-item">
          <div class="stage-num">${esc(h.stage)}</div>
          <div class="stage-desc" style="margin-bottom:8px;">${esc(h.subtitle)}</div>
          <ul style="margin:0;padding-left:18px;font-size:0.8rem;color:var(--text-primary);line-height:1.55;">
            ${h.items.map((it) => `<li>${esc(it)}</li>`).join('')}
          </ul>
        </div>
      `
    ).join('');

    document.getElementById('org-table-body').innerHTML = ORG_DEPARTMENTS.map(
      ([dept, scope]) => `<tr><td style="font-weight:600;white-space:nowrap;">${esc(dept)}</td><td>${esc(scope)}</td></tr>`
    ).join('');

    const tabsEl = document.getElementById('milestone-tabs');
    tabsEl.innerHTML = MILESTONES_10.map(
      (m, idx) => `<button class="seg-btn ${idx === 0 ? 'active' : ''}" data-ms="${m.id}">M${m.id}</button>`
    ).join('');

    function renderMilestone(id) {
      const m = MILESTONES_10.find((x) => x.id === Number(id)) || MILESTONES_10[0];
      tabsEl.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.ms) === m.id);
      });
      document.getElementById('milestone-detail').innerHTML = `
        <div style="margin-bottom:12px;">
          <strong style="font-size:0.98rem;">Milestone ${m.id}: ${esc(m.title)}</strong>
          <div class="meta-line" style="margin-top:4px;">
            <span class="mono" style="color:var(--accent);">${esc(m.weeks)}</span>
            <span class="meta-sep">·</span>
            <span>Deliverable: ${esc(m.deliverable)}</span>
          </div>
        </div>
        <div class="stage-grid">
          ${m.tasks
            .map(
              (t, idx) => `
              <div class="stage-item">
                <div class="stage-num">Task ${m.id}.${idx + 1}</div>
                <div class="stage-desc" style="color:var(--text-primary);margin-top:4px;">${esc(t)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    }

    tabsEl.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => renderMilestone(btn.dataset.ms));
    });
    renderMilestone(1);

    // 12-Team Complete Specialist Directory (Section 2)
    const TEAMS_12 = [
      { id: 1, short: 'T1 Arch', name: 'Sneakernet Architecture Team', expertise: 'Complete system architecture, distributed workloads, offline computing, hybrid mesh networks, satellite-ground infrastructure, fault tolerance.', roles: ['Distributed Systems Architect', 'System Architecture Engineer', 'Edge Computing Architect', 'Offline-First Systems Engineer', 'Distributed Computing Engineer', 'Network Topology Architect', 'Fault-Tolerant Systems Engineer', 'Data Flow Architect', 'End-to-End Infrastructure Architect', 'System Integration Engineer'] },
      { id: 2, short: 'T2 Mesh', name: 'Wireless Mesh Networking Team', expertise: 'Phone-to-phone connectivity, automatic device discovery, wireless data transfer, multi-hop networking, store-and-forward delivery, intermittent recovery.', roles: ['Bluetooth Communication Engineer', 'BLE Specialist', 'Wi-Fi Direct Engineer', 'Wi-Fi Aware Specialist', 'Wi-Fi Mesh Network Engineer', 'Peer-to-Peer Networking Engineer', 'MANET Specialist', 'DTN Engineer', 'Store-and-Forward Protocol Engineer', 'Network Routing Engineer', 'Device Discovery Engineer', 'Network Security Engineer', 'Bandwidth Optimization Specialist', 'Offline Synchronization Engineer'] },
      { id: 3, short: 'T3 Satcom', name: 'Satellite Communication Team', expertise: 'Satellite uplink/downlink, LEO communication, ground stations, RF systems, antenna integration, intermittent space-to-ground networking.', roles: ['Satellite Communication Engineer', 'Space Network Architect', 'Ground Station Engineer', 'Satellite Modem Specialist', 'RF Communication Engineer', 'Antenna Design Engineer', 'LEO Satellite Systems Specialist', 'Satellite Internet Integration Engineer', 'Space-to-Ground Link Engineer', 'Uplink/Downlink Protocol Engineer', 'Delay-Tolerant Satellite Specialist', 'Link Budget Analyst', 'Spectrum & Frequency Specialist', 'Satcom Security Engineer'] },
      { id: 4, short: 'T4 AI/GPU', name: 'AI & GPU Render Farm Team', expertise: 'AI image/video generation, 3D rendering, GPU/CPU workload distribution, Stable Diffusion, PyTorch, ComfyUI, Blender, batch processing, VRAM management.', roles: ['AI Infrastructure Architect', 'GPU Computing Engineer', 'GPU Cluster Engineer', 'Distributed Rendering Engineer', 'AI Model Deployment Engineer', 'Generative AI Engineer', 'Image Generation Specialist', 'Video Generation Specialist', 'Diffusion Model Engineer', 'LLM Engineer', 'CUDA Programming Engineer', 'TensorRT Optimization Engineer', 'PyTorch Engineer', 'ComfyUI Workflow Specialist', 'Blender Rendering Specialist', '3D Pipeline Engineer', 'GPU Scheduling Engineer', 'Model Quantization Specialist', 'Inference Optimization Engineer'] },
      { id: 5, short: 'T5 Jobs', name: 'Distributed Job Management Team', expertise: 'AI job distribution, workload splitting, task queues, GPU availability detection, checkpointing, result merging and automatic scheduling.', roles: ['Distributed Job Scheduler Engineer', 'Task Queue Architect', 'Workload Orchestration Engineer', 'Job Distribution Specialist', 'Task Chunking Engineer', 'Checkpoint & Recovery Engineer', 'Priority Scheduling Specialist', 'Resource Allocation Engineer', 'Compute Node Manager', 'Job Tracking Engineer', 'Distributed Database Engineer', 'Result Aggregation Engineer', 'Workflow Automation Engineer'] },
      { id: 6, short: 'T6 Mobile', name: 'Mobile & Edge Computing Team', expertise: 'Android mesh nodes, Kotlin/Flutter apps, phone-to-phone communication, local task management, battery-aware and thermal-safe edge computing.', roles: ['Android Systems Engineer', 'Android Application Developer', 'Kotlin Developer', 'Flutter Developer', 'Mobile Network Engineer', 'Edge Computing Engineer', 'Mobile Hardware Specialist', 'ARM Architecture Engineer', 'Mobile GPU Engineer', 'On-Device AI Engineer', 'Battery Optimization Engineer', 'Background Processing Specialist', 'Mobile Storage Engineer', 'Device Capability Engineer'] },
      { id: 7, short: 'T7 Cloud', name: 'Backend & Cloud Infrastructure Team', expertise: 'Ground render farm servers, containerized workloads, job APIs, GPU servers, MinIO object storage, Prometheus/Grafana observability.', roles: ['Backend Systems Architect', 'Distributed Backend Engineer', 'API Development Engineer', 'Cloud Infrastructure Engineer', 'Linux Systems Engineer', 'Docker & Container Specialist', 'Kubernetes Engineer', 'GPU Server Administrator', 'Database Architect', 'Object Storage Engineer', 'Data Pipeline Engineer', 'Serverless Specialist', 'Infrastructure Automation Engineer', 'Observability Engineer'] },
      { id: 8, short: 'T8 Codec', name: 'Data Compression & Transfer Team', expertise: 'Large-file transfer optimization, AV1/H.265/WebP compression, resumable chunk transmission, deduplication, SHA-256 delta recovery.', roles: ['Data Compression Engineer', 'Image Compression Specialist', 'Video Encoding Engineer', 'FFmpeg Specialist', 'AV1/H.265 Encoding Specialist', 'Data Deduplication Engineer', 'Binary Serialization Engineer', 'Delta Synchronization Engineer', 'Chunking & Reassembly Engineer', 'Data Integrity Engineer', 'Bandwidth Optimization Engineer', 'Transfer Protocol Engineer'] },
      { id: 9, short: 'T9 Trust', name: 'Cybersecurity & Trust Team', expertise: 'AES-256-GCM E2EE, Ed25519 PKI, authenticated mesh nodes, Zero-Trust security, tamper detection, rogue node rejection, secure gateways.', roles: ['Cybersecurity Architect', 'End-to-End Encryption Engineer', 'Device Authentication Specialist', 'PKI Engineer', 'IAM Engineer', 'Secure Protocol Engineer', 'Zero Trust Security Engineer', 'Malware Analysis Specialist', 'Secure Boot Engineer', 'Data Privacy Engineer', 'Threat Modeling Specialist', 'Distributed Trust Engineer', 'Secure Storage Engineer'] },
      { id: 10, short: 'T10 UX', name: 'UI/UX & Product Development Team', expertise: 'Mobile app, mesh connection dashboard, device discovery UI, render progress, GPU monitoring, offline status, result preview.', roles: ['Product Architect', 'UI/UX Designer', 'Android UI Designer', 'Dashboard Developer', 'Mobile App Developer', 'Frontend Engineer', 'Visualization Designer', 'Monitoring Dashboard Engineer', 'UX Researcher', 'Accessibility Specialist', 'Workflow Designer'] },
      { id: 11, short: 'T11 QA', name: 'Testing, Safety & Reliability Team', expertise: 'Network disconnection testing, interrupted uploads, corrupted chunks, gateway reboots, satellite blackouts, GPU crashes, disaster recovery.', roles: ['Software QA Engineer', 'Network Testing Engineer', 'Distributed Systems Tester', 'Satellite Link Test Specialist', 'Performance Test Engineer', 'Stress Testing Engineer', 'Security Testing Engineer', 'Fault Injection Engineer', 'Hardware Compatibility Tester', 'Thermal Testing Engineer', 'Battery Performance Tester', 'Data Integrity Tester', 'Disaster Recovery Engineer', 'Reliability Engineer'] },
      { id: 12, short: 'T12 Ops', name: 'Production & Project Management Team', expertise: 'Prototyping, hardware & GPU procurement, system integration, 22-week roadmap, deployment, budgeting, documentation, commercialization.', roles: ['Chief Technology Architect', 'Technical Project Manager', 'Product Manager', 'Engineering Program Manager', 'Hardware Procurement Specialist', 'GPU Procurement Specialist', 'Technical Documentation Engineer', 'Deployment Engineer', 'DevOps Release Manager', 'Cost Optimization Analyst', 'Research Coordinator', 'System Integration Manager', 'Commercialization Strategist'] },
    ];

    const teamTabsEl = document.getElementById('team-dir-tabs');
    teamTabsEl.innerHTML = TEAMS_12.map(
      (t, idx) => `<button class="seg-btn ${idx === 0 ? 'active' : ''}" data-team="${t.id}">${esc(t.short)}</button>`
    ).join('');

    function renderTeamDir(id) {
      const t = TEAMS_12.find((x) => x.id === Number(id)) || TEAMS_12[0];
      teamTabsEl.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.team) === t.id);
      });
      document.getElementById('team-dir-detail').innerHTML = `
        <div style="margin-bottom:12px;">
          <strong style="font-size:0.96rem;">Team ${t.id}: ${esc(t.name)}</strong>
          <div style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;">${esc(t.expertise)}</div>
        </div>
        <div class="stage-grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr));">
          ${t.roles
            .map(
              (role, rIdx) => `
              <div class="stage-item">
                <div class="stage-num">Role ${t.id}.${rIdx + 1}</div>
                <div class="stage-name" style="font-size:0.82rem;">${esc(role)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    }

    teamTabsEl.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => renderTeamDir(btn.dataset.team));
    });
    renderTeamDir(1);

    // 20 Master Project Deliverables (Section 25 — All M1–M10 Milestones Verified)
    const DELIVERABLES_20 = [
      ['01', 'System Architecture Document', 'Live in DOCX/PDF'],
      ['02', 'Android Application Source', 'M2/M3 Kotlin Pack'],
      ['03', 'Linux Node Agent Source', 'M2/M3 systemd Pack'],
      ['04', 'Wireless Mesh Engine', 'M2 BLE + Dual-Relay'],
      ['05', 'DTN Store-and-Forward Engine', 'M3 SQLite3 WAL Live'],
      ['06', 'Satellite Gateway Software', 'M8/M9 Zero-RF Live'],
      ['07', 'Hybrid GPU Job Scheduler', 'M4/M7 Own+Cloud Live'],
      ['08', 'AI Image Generation Engine', 'M5 ComfyUI Graph Live'],
      ['09', 'AI Video Generation Engine', 'M6 24GB AV1 Live'],
      ['10', 'Blender 3D Rendering Engine', 'M6 Crash-Safe Live'],
      ['11', 'Backend APIs & Registry', 'Section 9 Active'],
      ['12', 'Cloud GPU Integration', 'M7 Spot Adapter Live'],
      ['13', 'Security & E2EE Framework', 'M1 Root CA/CRL Live'],
      ['14', 'Monitoring Dashboard', 'Prometheus /metrics'],
      ['15', 'Hardware Bill of Materials', '3-Stage BOM Ready'],
      ['16', 'Testing & QA Reports', '48/48 Suite Passing'],
      ['17', 'Deployment Documentation', '16/16 Scaffolds Live'],
      ['18', 'Satcom Integration Spec', 'M9 5-Authority Pack'],
      ['19', 'Global Space CGR & OISL', 'M10 Multi-Region Live'],
      ['20', 'Research & Tech Reports', 'DOCX + PDF Export'],
    ];

    document.getElementById('deliverables-20-grid').innerHTML = DELIVERABLES_20.map(
      ([num, title, status]) => `
        <div class="stage-item">
          <div style="display:flex;justify-content:space-between;gap:6px;">
            <span class="stage-num">D-${num}</span>
            <span class="mono state-ok" style="font-size:0.7rem;">${esc(status)}</span>
          </div>
          <div class="stage-name" style="font-size:0.82rem;margin-top:2px;">${esc(title)}</div>
        </div>
      `
    ).join('');

    // Section 17: 7-Director Core Leadership & Command Structure
    const leadBody = document.getElementById('leadership-table-body');
    if (leadBody) {
      leadBody.innerHTML = LEADERSHIP_7.map(
        ([role, charter]) => `<tr><td style="font-weight:600;white-space:nowrap;">${esc(role)}</td><td>${esc(charter)}</td></tr>`
      ).join('');
    }

    // Section 15: Recommended Technology Stack
    const stackBody = document.getElementById('techstack-table-body');
    if (stackBody) {
      stackBody.innerHTML = TECH_STACK_7.map(
        ([domain, stack, status]) =>
          `<tr><td style="font-weight:600;white-space:nowrap;">${esc(domain)}</td><td>${esc(stack)}</td><td class="mono state-ok" style="white-space:nowrap;">${esc(status)}</td></tr>`
      ).join('');
    }

    // Section 16: Complete 6-Phase Development Roadmap
    const p6Tabs = document.getElementById('phase6-tabs');
    const p6Detail = document.getElementById('phase6-detail');
    if (p6Tabs && p6Detail) {
      p6Tabs.innerHTML = ROADMAP_PHASES_6.map(
        (p, idx) => `<button type="button" class="seg-btn ${idx === 0 ? 'active' : ''}" data-phase6="${p.id}">${esc(p.short)}</button>`
      ).join('');

      function renderPhase6(id) {
        const p = ROADMAP_PHASES_6.find((x) => x.id === Number(id)) || ROADMAP_PHASES_6[0];
        p6Tabs.querySelectorAll('.seg-btn').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.phase6) === p.id);
        });
        p6Detail.innerHTML = `
          <div style="margin-bottom:12px;">
            <strong style="font-size:0.96rem;">Phase ${p.id}: ${esc(p.title)}</strong>
            <div class="meta-line" style="margin-top:4px;">
              <span class="mono state-ok">${esc(p.milestones)}</span>
            </div>
          </div>
          <div class="stage-grid">
            ${p.items
              .map(
                (item, idx) => `
                <div class="stage-item">
                  <div class="stage-num">Deliverable ${p.id}.${idx + 1}</div>
                  <div class="stage-desc" style="color:var(--text-primary);margin-top:4px;">${esc(item)}</div>
                </div>
              `
              )
              .join('')}
          </div>
        `;
      }

      p6Tabs.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => renderPhase6(btn.dataset.phase6));
      });
      renderPhase6(1);
    }
  }

  // --- MILESTONE 10 GLOBAL SPACE NETWORK & MULTI-REGION CGR LAB ---
  let activeM10ScaffoldKey = 'cgr_router';

  function renderM10ConstellationSvg(stations, activeRoute) {
    const el = document.getElementById('m10-constellation-svg');
    if (!el) return;
    const coords = {
      'remote-spiti-in': { x: 100, y: 74, label: 'Spiti Valley (IN)', kind: 'edge' },
      'remote-patagonia-cl': { x: 100, y: 158, label: 'Patagonia (CL)', kind: 'edge' },
      'remote-arctic-no': { x: 100, y: 242, label: 'Arctic Outpost (NO)', kind: 'edge' },
      'leo-sat-01': { x: 380, y: 66, label: 'LEO-01 (550km)', kind: 'sat' },
      'leo-sat-02': { x: 510, y: 126, label: 'LEO-02 (OISL)', kind: 'sat' },
      'leo-sat-03': { x: 510, y: 204, label: 'LEO-03 (OISL)', kind: 'sat' },
      'leo-sat-04': { x: 380, y: 254, label: 'LEO-04 (Polar)', kind: 'sat' },
      'gs-leh': { x: 770, y: 54, label: 'GS Leh (IN-N)', kind: 'gs' },
      'gs-bengaluru': { x: 770, y: 124, label: 'GS Bengaluru (IN-S)', kind: 'gs' },
      'gs-singapore': { x: 770, y: 194, label: 'GS Singapore (APAC)', kind: 'gs' },
      'gs-svalbard': { x: 770, y: 264, label: 'GS Svalbard (78°N)', kind: 'gs' },
    };

    const gsOnline = Object.fromEntries((stations || []).map((s) => [s.station_id, s.online]));
    const activeEdges = new Set();
    const pathArr = (activeRoute && activeRoute.path) || [];
    for (let i = 0; i < pathArr.length - 1; i++) {
      activeEdges.add(`${pathArr[i]}->${pathArr[i + 1]}`);
    }

    const baseLinks = [
      ['remote-spiti-in', 'leo-sat-01', false],
      ['remote-patagonia-cl', 'leo-sat-03', false],
      ['remote-arctic-no', 'leo-sat-04', false],
      ['leo-sat-01', 'leo-sat-02', true],
      ['leo-sat-02', 'leo-sat-03', true],
      ['leo-sat-03', 'leo-sat-04', true],
      ['leo-sat-01', 'leo-sat-04', true],
      ['leo-sat-01', 'gs-leh', false],
      ['leo-sat-01', 'gs-bengaluru', false],
      ['leo-sat-02', 'gs-singapore', false],
      ['leo-sat-03', 'gs-singapore', false],
      ['leo-sat-04', 'gs-svalbard', false],
    ];

    const linksSvg = baseLinks
      .map(([aId, bId, isOisl]) => {
        const a = coords[aId];
        const b = coords[bId];
        const isActive = activeEdges.has(`${aId}->${bId}`) || activeEdges.has(`${bId}->${aId}`);
        const targetOffline = b.kind === 'gs' && gsOnline[bId] === false;
        const stroke = isActive
          ? '#C8A96B'
          : targetOffline
            ? '#452831'
            : isOisl
              ? '#689CD2'
              : '#252F3D';
        const dash = isActive ? 'none' : isOisl ? '5 4' : '3 4';
        return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="${isActive ? 2.6 : isOisl ? 1.5 : 1.2}" stroke-dasharray="${dash}" />`;
      })
      .join('');

    const nodesSvg = Object.entries(coords)
      .map(([id, c]) => {
        const inPath = pathArr.includes(id);
        const offline = c.kind === 'gs' && gsOnline[id] === false;
        const fill = offline ? '#1B1116' : inPath ? '#18140C' : '#080F1D';
        const stroke = offline ? '#E07A82' : inPath ? '#C8A96B' : c.kind === 'sat' ? '#315D91' : '#252F3D';
        return `
          <g>
            <rect x="${c.x - 74}" y="${c.y - 16}" width="148" height="32" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${inPath ? 2.1 : 1.3}" />
            <text x="${c.x}" y="${c.y + 4}" text-anchor="middle" fill="${offline ? '#E07A82' : inPath ? '#DFC388' : '#F4F3EF'}" font-family="IBM Plex Mono, monospace" font-size="9.5" font-weight="500">
              ${esc(c.label)}${offline ? ' [OFF]' : ''}
            </text>
          </g>
        `;
      })
      .join('');

    el.innerHTML = `
      <svg viewBox="0 0 880 310" role="img" aria-label="Milestone 10 Global LEO OISL and Multi-Region Ground Topology">
        <rect width="880" height="310" fill="#030509" />
        <text x="100" y="22" text-anchor="middle" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="9.5">REMOTE EDGE REGIONS</text>
        <text x="445" y="22" text-anchor="middle" fill="#689CD2" font-family="IBM Plex Mono, monospace" font-size="9.5">LEO CONSTELLATION · 10 GBPS OPTICAL ISL RING</text>
        <text x="770" y="22" text-anchor="middle" fill="#AAB7C8" font-family="IBM Plex Mono, monospace" font-size="9.5">FEDERATED GROUND STATIONS</text>
        ${linksSvg}
        ${nodesSvg}
      </svg>
    `;
  }

  function renderM10View(stations, activeRoute) {
    const onlineCount = (stations || []).filter((s) => s.online).length;
    document.getElementById('m10-stations-meta').textContent = `${onlineCount}/${(stations || []).length} online`;
    renderM10ConstellationSvg(stations, activeRoute);

    if (activeRoute) {
      document.getElementById('m10-route-readout').innerHTML = activeRoute.reachable
        ? `<span class="state-ok">● ACTIVE CGR PATH:</span> <span>${esc(activeRoute.path.join(' → '))}</span> <span class="meta-sep">·</span> <span>${activeRoute.total_latency_ms} ms</span> <span class="meta-sep">·</span> <span>OISL hops: ${activeRoute.oisl_hops}</span> <span class="meta-sep">·</span> <span>$${activeRoute.estimated_job_cost_usd.toFixed(4)}</span> <span class="meta-sep">·</span> <span>${activeRoute.estimated_job_co2_g}g CO₂</span>`
        : `<span class="state-warn">▲ ORBITAL HOLD:</span> <span>${esc(activeRoute.reasoning)}</span>`;
    }

    const tbody = document.getElementById('m10-stations-body');
    tbody.innerHTML = (stations || [])
      .map(
        (s) => `
        <tr>
          <td>
            <div class="mono" style="font-size:0.74rem;font-weight:600;">${esc(s.station_id)}</div>
            <div style="font-size:0.72rem;color:var(--text-secondary);">${esc(s.region)}</div>
          </td>
          <td class="mono" style="font-size:0.72rem;">${s.available_vram_gb} GB · ${s.carbon_gco2_kwh}g/kWh</td>
          <td class="mono ${s.online ? 'state-ok' : 'state-err'}" style="font-size:0.72rem;">${s.online ? '● ONLINE' : '✖ OFFLINE'}</td>
          <td>
            <button class="preset-btn m10-toggle-btn" data-station="${esc(s.station_id)}" data-online="${s.online ? 'false' : 'true'}">
              ${s.online ? 'Take Offline' : 'Restore'}
            </button>
          </td>
        </tr>
      `
      )
      .join('');

    tbody.querySelectorAll('.m10-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await fetch(`/api/v1/m10/stations/${encodeURIComponent(btn.dataset.station)}/toggle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ online: btn.dataset.online === 'true' }),
        });
        const data = await res.json();
        renderM10View(data.ground_stations, data.active_route);
      });
    });
  }

  async function loadM10ScaffoldSource(key) {
    activeM10ScaffoldKey = key;
    document.querySelectorAll('#m10-scaffold-tabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.key === key);
    });
    const res = await fetch(`/api/v1/m10/scaffold/${encodeURIComponent(key)}`);
    const data = await res.json();
    document.getElementById('m10-scaffold-code').textContent = `# ${data.relPath}\n\n${data.content || ''}`;
  }

  async function loadM10() {
    const res = await fetch('/api/v1/m10/status');
    const data = await res.json();
    document.getElementById('m10-meta').textContent =
      `${data.milestone_range} · ${data.ground_stations.length} ground stations · ${data.contact_plan.length} orbital/OISL contacts`;
    renderM10View(data.ground_stations, data.active_route);

    const tabsEl = document.getElementById('m10-scaffold-tabs');
    tabsEl.innerHTML = (data.scaffolds || [])
      .map(
        (s) =>
          `<button type="button" class="seg-btn ${s.key === activeM10ScaffoldKey ? 'active' : ''}" data-key="${esc(s.key)}">${esc(s.label.split(' ')[0])}</button>`
      )
      .join('');
    tabsEl.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadM10ScaffoldSource(btn.dataset.key));
    });
    loadM10ScaffoldSource(activeM10ScaffoldKey);
  }

  document.getElementById('btn-m10-route').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m10/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin_village: document.getElementById('m10-origin').value,
        objective: document.getElementById('m10-objective').value,
      }),
    });
    const data = await res.json();
    renderM10View(data.ground_stations, data.route);
  });

  document.getElementById('btn-m10-reset-stations').addEventListener('click', async () => {
    const res = await fetch('/api/v1/m10/stations/reset', { method: 'POST' });
    const data = await res.json();
    renderM10View(data.ground_stations, data.active_route);
  });

  document.getElementById('btn-run-m10-qa').addEventListener('click', async () => {
    const btn = document.getElementById('btn-run-m10-qa');
    btn.disabled = true;
    try {
      const res = await fetch('/api/v1/tests/m10', { method: 'POST' });
      const data = await res.json();
      document.getElementById('m10-qa-body').innerHTML = data.results
        .map(
          (r) => `
          <tr>
            <td class="mono">${esc(r.id)}</td>
            <td class="mono">${esc(r.milestone)}</td>
            <td style="font-weight:500;">${esc(r.name)}</td>
            <td class="mono ${r.passed ? 'state-ok' : 'state-err'}">${r.passed ? '● PASS' : '✖ FAIL'}</td>
            <td class="mono">${r.ms} ms</td>
            <td class="mono" style="font-size:0.76rem;color:var(--text-secondary);">${esc(r.detail)}</td>
          </tr>
        `
        )
        .join('');
      loadM10();
    } finally {
      btn.disabled = false;
    }
  });

  async function loadPrometheusMetrics() {
    const res = await fetch('/metrics');
    document.getElementById('prometheus-metrics-box').textContent = await res.text();
  }

  document.getElementById('btn-load-metrics').addEventListener('click', loadPrometheusMetrics);

  initArchitectureBlueprint();
  loadMesh();
})();
