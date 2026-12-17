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

  const STAGES_14 = [
    ['01', 'Remote User Phone', 'Offline Android device captures AI image, video, or 3D render prompt.'],
    ['02', 'Local Sneakernet Mesh', 'Job is encrypted with AES-256-GCM, chunked, and signed with Ed25519.'],
    ['03', 'BLE & Wi-Fi Direct', 'Peer discovery over BLE advertisements; bulk chunk handoff via Wi-Fi Direct.'],
    ['04', 'Multi-Hop Store-and-Forward', 'Courier phones carry bundles intermittently across zero-coverage terrain.'],
    ['05', 'Satellite Gateway Device', 'Field Linux DTN gateway aggregates bundles and queues for orbital pass.'],
    ['06', 'Satellite Uplink', 'Link-budget-aware Ka/Ku-band uplink transmits during active LEO contact.'],
    ['07', 'LEO / GEO Space Bridge', 'Space segment bridges disconnected regions across 550 km orbital hop.'],
    ['08', 'Ground Station Gateway', 'Authorized earth station receives bundles and forwards over terrestrial fiber.'],
    ['09', 'Distributed GPU Render Farm', 'Scheduler assigns jobs across NVIDIA H100, A100, and RTX 4090 nodes.'],
    ['10', 'AI & 3D Rendering Engine', 'ComfyUI / Stable Diffusion, FFmpeg video models, or headless Blender Cycles.'],
    ['11', 'Result Compression', 'AV1 / H.265 / Zstd compression minimizes narrow-band satellite downlink size.'],
    ['12', 'Satellite Downlink', 'Encrypted, chunked result bundle returns over the next orbital window.'],
    ['13', 'Gateway-to-Phone Mesh', 'Store-and-forward relays return verified chunks back to the origin village.'],
    ['14', 'Origin User Delivery', 'User device checks SHA-256 + Ed25519, decrypts AES-256-GCM, and displays result.'],
  ];

  const ROADMAP_PHASES = {
    1: {
      title: 'Phase 1: Offline Mesh Prototype',
      focus: 'Android-to-Android discovery and resilient multi-hop transfer without cellular or Wi-Fi internet.',
      deliverables: [
        'BLE service UUID advertising and peer discovery (BleDiscovery.kt)',
        'Wi-Fi Direct group formation and resumable TCP chunk streaming',
        'Persistent store-and-forward local bundle queue with SHA-256 verification',
        'Automatic missing/corrupted chunk detection and selective retransmission',
      ],
    },
    2: {
      title: 'Phase 2: Sneakernet Job Engine',
      focus: 'End-to-end encrypted job packaging, priority scheduling, and offline state synchronization.',
      deliverables: [
        'BPv7-inspired Bundle Protocol envelope with TTL expiry and hop limits',
        'Ed25519 device identity PKI and AES-256-GCM payload confidentiality',
        'Priority job queue (Emergency / Normal / Bulk) with deterministic job IDs',
        'Checkpointing and transfer resumption across interrupted courier sessions',
      ],
    },
    3: {
      title: 'Phase 3: Satellite Gateway Integration',
      focus: 'Field Linux gateway software bridging terrestrial wireless mesh to intermittent LEO satellite links.',
      deliverables: [
        'Contact-window-aware DTN uplink/downlink queue scheduler',
        'High-latency (600+ ms), jitter, and packet-loss emulation & recovery',
        'Authorized commercial backhaul / Captive VSAT CUG integration path',
        'Bandwidth throttling and delta synchronization over narrow satellite channels',
      ],
    },
    4: {
      title: 'Phase 4: Ground GPU Render Farm',
      focus: 'Scalable containerized ground compute cluster executing heavy generative AI and 3D workloads.',
      deliverables: [
        'Distributed FastAPI / Kubernetes job scheduler with GPU availability tracking',
        'ComfyUI / PyTorch / TensorRT image & video generation pipelines',
        'Headless Blender Cycles CUDA 3D rendering workers',
        'Automated AV1 / H.265 / Zstd result compression and bundle repackaging',
      ],
    },
    5: {
      title: 'Phase 5: End-to-End Integration & Fault Testing',
      focus: 'Full-loop verification from remote Android edge through satellite gateway to GPU farm and back.',
      deliverables: [
        'Automated fault injection (bit flips, dropped chunks, link blackouts, GPU crashes)',
        'Zero-trust cryptographic audit of every hop and signature chain',
        'Thermal and battery-aware background sync tuning on Android courier devices',
        'End-to-end latency, integrity, and disaster recovery benchmarks',
      ],
    },
    6: {
      title: 'Phase 6: Production-Ready Ecosystem',
      focus: 'Multi-region ground render clusters, intelligent routing, and regulated deployment.',
      deliverables: [
        'Multi-region ground stations with automatic gateway failover',
        'Full DoT / WPC / IN-SPACe / MHA compliance for operational terminals',
        'Prometheus & Grafana observability across gateways and GPU nodes',
        'Global scaling for remote villages, disaster relief zones, and field expeditions',
      ],
    },
  };

  const ORG_DEPARTMENTS = [
    ['1. Research & Innovation', 'Sneakernet Architecture Team · Advanced DTN/MANET, LEO satcom, distributed AI & compression R&D'],
    ['2. Concept & Creative Design', 'UI/UX & Product Development Team · Mobile discovery UX, topology visualization, operator dashboards'],
    ['3. Technical Engineering', 'Wireless Mesh · Satellite Comm · AI & GPU Farm · Job Management · Mobile/Edge · Backend & Cloud · Compression'],
    ['4. Testing, Safety & Quality', 'Cybersecurity & Trust Team · Testing, Safety & Reliability Team · Fault injection, PKI, battery & thermal QA'],
    ['5. Production & Project Mgmt', 'Production & Ops · Chief Systems Architect · Network, AI/GPU, Software, Security, QA & Ops Directors'],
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
    if (up === 'DELIVERED' || up === 'COMPLETED' || up === 'NOMINAL') return 'state-ok';
    if (up === 'FAILED' || up === 'CORRUPTED' || up === 'EXPIRED') return 'state-err';
    if (up.includes('HELD') || up === 'QUEUED' || up === 'PENDING') return 'state-warn';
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
    if (viewName === 'satellite') loadSatellite();
    if (viewName === 'farm') {
      loadCluster();
      loadJobs();
    }
    if (viewName === 'security') renderSecurityView();
  }

  // Navigation handlers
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

  // Workload selector
  document.querySelectorAll('#workload-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.workload = btn.dataset.workload;
      document.querySelectorAll('#workload-selector .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.workload === state.workload);
      });
    });
  });

  // Scenario presets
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

  // --- SVG 5-Hop Orbital & Sneakernet Topology ---
  function renderTopologySvg(mesh) {
    const container = document.getElementById('topology-svg-container');
    if (!mesh || !mesh.nodes_list) return;

    const coords = [
      { x: 95, y: 185, short: 'Remote Phone', link: 'BLE / Wi-Fi Direct' },
      { x: 265, y: 185, short: 'Courier Relay', link: 'Wi-Fi Direct / MANET' },
      { x: 435, y: 185, short: 'Field Gateway', link: 'Ka-Band Uplink' },
      { x: 605, y: 66, short: 'LEO Satellite', link: 'Ka-Band Downlink' },
      { x: 775, y: 185, short: 'Ground GPU Farm', link: '' },
    ];

    const satUp = Boolean(mesh.satellite_link_up);
    const nodes = mesh.nodes_list;

    // Build link lines
    let linksSvg = '';
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      const isSatLink = i === 2 || i === 3;
      const hasTraffic =
        (nodes[i]?.pending_bundles || 0) > 0 || (nodes[i + 1]?.pending_bundles || 0) > 0;
      const strokeColor = isSatLink
        ? satUp
          ? '#f59e0b'
          : '#f87171'
        : hasTraffic
          ? '#f59e0b'
          : '#2d3b54';
      const dash = isSatLink ? '6 5' : hasTraffic ? 'none' : '3 4';
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 + (isSatLink ? -12 : -14);

      linksSvg += `
        <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
          stroke="${strokeColor}" stroke-width="${hasTraffic ? 2.5 : 1.5}"
          stroke-dasharray="${dash}" />
        <text x="${midX}" y="${midY}" text-anchor="middle"
          fill="${isSatLink && !satUp ? '#f87171' : '#8d9cb4'}"
          font-family="IBM Plex Mono, monospace" font-size="10">${esc(a.link)}</text>
      `;
    }

    // Subtle orbital arc behind LEO satellite
    const orbitArc = `
      <path d="M 380 120 Q 605 16 830 120" fill="none" stroke="#1e283a" stroke-width="1" stroke-dasharray="3 5" />
      <text x="605" y="24" text-anchor="middle" fill="${satUp ? '#34d399' : '#f87171'}"
        font-family="IBM Plex Mono, monospace" font-size="10.5">
        LEO ORBIT 550 KM · ${satUp ? 'CONTACT WINDOW OPEN' : 'BLACKOUT (DTN HOLD)'}
      </text>
    `;

    // Build node circles & labels
    let nodesSvg = '';
    nodes.forEach((n, idx) => {
      const c = coords[idx];
      const selected = n.node_id === state.selectedNodeId;
      const hasPending = n.pending_bundles > 0;
      const hasFault = n.corrupted_bundles > 0;
      const ringColor = hasFault
        ? '#f87171'
        : selected
          ? '#f59e0b'
          : hasPending
            ? '#38bdf8'
            : '#334460';

      nodesSvg += `
        <g class="svg-node" data-node-id="${esc(n.node_id)}" style="cursor:pointer;">
          <circle cx="${c.x}" cy="${c.y}" r="${selected ? 25 : 21}"
            fill="#0e131d" stroke="${ringColor}" stroke-width="${selected ? 2.5 : 1.8}" />
          <text x="${c.x}" y="${c.y + 4}" text-anchor="middle"
            fill="${hasFault ? '#f87171' : hasPending ? '#f59e0b' : '#edf2f8'}"
            font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600">
            ${hasPending ? `${n.pending_bundles}Q` : `0${idx + 1}`}
          </text>
          <text x="${c.x}" y="${c.y + 42}" text-anchor="middle"
            fill="#edf2f8" font-family="IBM Plex Sans, sans-serif" font-size="11.5" font-weight="600">
            ${esc(c.short)}
          </text>
          <text x="${c.x}" y="${c.y + 56}" text-anchor="middle"
            fill="#8190a8" font-family="IBM Plex Mono, monospace" font-size="9.5">
            ${esc(n.node_id)}
          </text>
        </g>
      `;
    });

    container.innerHTML = `
      <svg viewBox="0 0 870 258" role="img" aria-label="Five-hop Sneakernet and LEO Satellite Topology">
        <defs>
          <pattern id="grid-bg" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#111826" stroke-width="1" />
          </pattern>
        </defs>
        <rect width="870" height="258" fill="url(#grid-bg)" />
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
    const totalPending = mesh.nodes_list.reduce((s, n) => s + n.pending_bundles, 0);
    const totalFaults = mesh.nodes_list.reduce((s, n) => s + n.corrupted_bundles, 0);
    const deliveredJobs = (mesh.nodes.user.jobs || []).filter((j) => j.state === 'DELIVERED').length;

    kpiEl.innerHTML = `
      <div class="kpi-cell">
        <div class="kpi-label">Mesh Hops Active</div>
        <div class="kpi-value">${mesh.nodes_list.length}<span class="kpi-unit">nodes</span></div>
        <div class="kpi-sub">Tick ${mesh.ticks}</div>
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
    meta.textContent = `${job.job_id} · ${job.state} · ${ratio}`;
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

  function renderMeshView() {
    const mesh = state.mesh;
    if (!mesh) return;

    document.getElementById('mesh-sat-gate').value = String(Boolean(mesh.enforce_satellite_window));
    renderMissionKpis(mesh);
    renderTopologySvg(mesh);

    const strip = document.getElementById('node-strip');
    strip.innerHTML = mesh.nodes_list
      .map((n) => {
        const selected = n.node_id === state.selectedNodeId;
        const faultLabel = n.corrupted_bundles > 0 ? ` · <span class="state-err">${n.corrupted_bundles} fault</span>` : '';
        return `
          <button type="button" class="node-strip-item ${selected ? 'selected' : ''}" data-node-id="${esc(n.node_id)}">
            <div class="node-strip-name">${esc(n.node_id)}</div>
            <div class="node-strip-role">${esc(n.profile.label)}</div>
            <div class="node-strip-stat">Queue ${n.pending_bundles} · Total ${n.total_bundles}${faultLabel}</div>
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
        <span>${esc(selectedNode.profile.location)}</span>
        <span class="meta-sep">·</span>
        <span>${esc(selectedNode.profile.transport)}</span>
        <span class="meta-sep">·</span>
        <span class="mono">Ed25519 ${esc(selectedNode.fingerprint)}</span>
        <span class="meta-sep">·</span>
        <span class="mono">Battery ${selectedNode.profile.battery_pct}%</span>
      `;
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

  // Mission Control actions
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
    const horizonSec = 1800; // 30-minute timeline
    const windows = sat.contact_windows || [];

    let bars = '';
    if (sat.always_on) {
      bars = `<rect x="48" y="34" width="772" height="36" fill="rgba(52,211,153,0.22)" stroke="#34d399" stroke-width="1.5" />
              <text x="434" y="56" text-anchor="middle" fill="#34d399" font-family="IBM Plex Mono, monospace" font-size="11">TERRESTRIAL ALWAYS-ON MODE · CONTINUOUS LINK</text>`;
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
            fill="${active ? 'rgba(245,158,11,0.32)' : 'rgba(56,189,248,0.18)'}"
            stroke="${active ? '#f59e0b' : '#38bdf8'}" stroke-width="1.5" />
          <text x="${(x + width / 2).toFixed(1)}" y="56" text-anchor="middle"
            fill="${active ? '#fbbf24' : '#7dd3fc'}" font-family="IBM Plex Mono, monospace" font-size="9.5">
            ${active ? 'ACTIVE' : `${Math.round(relStart)}s`}
          </text>
        `;
      });
    }

    let ticks = '';
    for (let m = 0; m <= 30; m += 5) {
      const x = 48 + (m / 30) * 772;
      ticks += `
        <line x1="${x}" y1="74" x2="${x}" y2="82" stroke="#2d3b54" />
        <text x="${x}" y="96" text-anchor="middle" fill="#8190a8" font-family="IBM Plex Mono, monospace" font-size="10">T+${m}m</text>
      `;
    }

    el.innerHTML = `
      <svg viewBox="0 0 860 112" role="img" aria-label="LEO Satellite Contact Window Timeline">
        <rect width="860" height="112" fill="#080b12" />
        <text x="48" y="20" fill="#9aa7bd" font-family="IBM Plex Mono, monospace" font-size="10">
          NEXT 30-MINUTE LEO ORBITAL PASS WINDOWS (AMBER = ACTIVE PASS, CYAN = SCHEDULED PASS)
        </text>
        <rect x="48" y="34" width="772" height="36" fill="#0d1320" stroke="#1e283a" />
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

  // --- VIEW 3: GROUND GPU RENDER FARM ---
  async function loadCluster() {
    const res = await fetch('/api/v1/farm/cluster');
    const data = await res.json();
    state.cluster = data;
    document.getElementById('gpu-cluster-cards').innerHTML = data.workers
      .map(
        (w) => `
        <div class="panel">
          <div class="panel-header" style="margin-bottom:10px;padding-bottom:8px;">
            <h3 class="panel-title" style="font-size:0.9rem;">${esc(w.gpu_model)}</h3>
            <span class="mono ${w.status === 'idle' ? 'state-ok' : 'state-warn'}" style="font-size:0.74rem;">
              ${w.status === 'idle' ? '● Ready' : '▲ Rendering'}
            </span>
          </div>
          <div class="meta-line mono">
            <span>${esc(w.worker_id)}</span>
            <span class="meta-sep">·</span>
            <span>${w.vram_gb} GB VRAM</span>
            <span class="meta-sep">·</span>
            <span>${w.cuda_cores.toLocaleString()} CUDA</span>
          </div>
          <div class="meta-line mono" style="margin-top:8px;">
            <span>Completed: ${w.jobs_completed}</span>
            <span class="meta-sep">·</span>
            <span>Load: ${w.utilization_pct}%</span>
            <span class="meta-sep">·</span>
            <span>Temp: ${w.temp_c}°C</span>
          </div>
        </div>
      `
      )
      .join('');
  }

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
          <span>${esc(job.job_id)}</span>
          <span class="meta-sep">·</span>
          <span>${formatBytes(job.metadata?.result_bytes)}</span>
          <span class="meta-sep">·</span>
          <span>SHA-256 ${esc((job.result_hash || '').slice(0, 16))}</span>
        </div>
      `;
    } else {
      box.innerHTML = '<span style="color:var(--text-muted);font-size:0.84rem;">Job not yet rendered.</span>';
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
        return `
          <tr class="clickable" data-job-id="${esc(j.job_id)}">
            <td class="mono">${esc(j.job_id)}</td>
            <td class="mono">${esc(j.job_type)}</td>
            <td class="mono">${esc(j.source_node)}</td>
            <td class="mono ${stateToneClass(j.state)}">${esc(j.state)}</td>
            <td class="mono">${j.width}×${j.height}</td>
            <td class="mono">${esc(ratio)}</td>
            <td>${esc(j.prompt.slice(0, 56))}${j.prompt.length > 56 ? '…' : ''}</td>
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
    const res = await fetch('/api/v1/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        job_type: document.getElementById('api-workload').value,
        prompt: document.getElementById('api-prompt').value,
        width: Number(document.getElementById('api-width').value),
        height: Number(document.getElementById('api-height').value),
        priority: document.getElementById('api-priority').value,
      }),
    });
    const job = await res.json();
    inspectJobInFarm(job);
    loadJobs();
    loadCluster();
  });

  document.getElementById('btn-health-check').addEventListener('click', async () => {
    const res = await fetch('/health');
    document.getElementById('api-response').textContent = JSON.stringify(await res.json(), null, 2);
  });

  // --- VIEW 4: SECURITY, CHUNKING & FAULT INJECTION LAB ---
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

  // --- VIEW 5: ARCHITECTURE & BLUEPRINT ---
  function initArchitectureBlueprint() {
    document.getElementById('stages-grid').innerHTML = STAGES_14.map(
      ([num, title, desc]) => `
        <div class="stage-item">
          <div class="stage-num">Stage ${num}</div>
          <div class="stage-name">${esc(title)}</div>
          <div class="stage-desc">${esc(desc)}</div>
        </div>
      `
    ).join('');

    document.getElementById('org-table-body').innerHTML = ORG_DEPARTMENTS.map(
      ([dept, scope]) => `<tr><td style="font-weight:600;white-space:nowrap;">${esc(dept)}</td><td>${esc(scope)}</td></tr>`
    ).join('');

    function renderPhase(phaseNum) {
      const p = ROADMAP_PHASES[phaseNum];
      document.querySelectorAll('#roadmap-tabs .seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.phase) === Number(phaseNum));
      });
      document.getElementById('roadmap-detail').innerHTML = `
        <div style="margin-bottom:10px;">
          <strong style="font-size:0.98rem;">${esc(p.title)}</strong>
          <div style="color:var(--text-secondary);font-size:0.86rem;margin-top:3px;">${esc(p.focus)}</div>
        </div>
        <div class="stage-grid">
          ${p.deliverables
            .map(
              (d, idx) => `
              <div class="stage-item">
                <div class="stage-num">Milestone ${phaseNum}.${idx + 1}</div>
                <div class="stage-desc" style="color:var(--text-primary);margin-top:4px;">${esc(d)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    }

    document.querySelectorAll('#roadmap-tabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => renderPhase(btn.dataset.phase));
    });
    renderPhase(1);
  }

  // Boot
  initArchitectureBlueprint();
  loadMesh();
})();
