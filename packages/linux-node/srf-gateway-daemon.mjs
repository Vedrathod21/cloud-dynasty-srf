#!/usr/bin/env node
/**
 * SRF-001 Milestone 2 & 3 — Standalone Linux DTN Relay / Gateway Daemon
 * Runs on Ubuntu LTS mini PCs (Node.js 22+, zero external dependencies) using built-in
 * SQLite WAL persistence (`node:sqlite`) and HTTP/LAN peer synchronization.
 *
 * Usage:
 *   SRF_NODE_ID=sat-gateway-01 SRF_PORT=9420 node srf-gateway-daemon.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const NODE_ID = process.env.SRF_NODE_ID || 'linux-relay-01';
const PORT = Number(process.env.SRF_PORT) || 9420;
const DB_PATH = process.env.SRF_DB_PATH || path.resolve(process.cwd(), `${NODE_ID}.sqlite`);

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS bundles (
    bundle_id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at REAL NOT NULL,
    bundle_json TEXT NOT NULL
  );
`);

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM bundles').get();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', node_id: NODE_ID, sqlite_wal: true, queued_bundles: count.cnt }));
    return;
  }

  if (req.method === 'GET' && req.url === '/bundles') {
    const rows = db.prepare('SELECT bundle_json FROM bundles ORDER BY created_at ASC').all();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ node_id: NODE_ID, bundles: rows.map((r) => JSON.parse(String(r.bundle_json))) }));
    return;
  }

  if (req.method === 'POST' && req.url === '/bundles') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const b = JSON.parse(body);
        if (!b.bundle_id || !b.job_id) throw new Error('bundle_id and job_id required');
        db.prepare(
          `INSERT INTO bundles (bundle_id, job_id, status, created_at, bundle_json)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(bundle_id) DO UPDATE SET status=excluded.status, bundle_json=excluded.bundle_json`
        ).run(b.bundle_id, b.job_id, b.status || 'pending', b.created_at || Date.now() / 1000, JSON.stringify(b));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ stored: true, bundle_id: b.bundle_id, node_id: NODE_ID }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[SRF-001 Linux Daemon] ${NODE_ID} listening on :${PORT} (SQLite WAL: ${DB_PATH})`);
});
