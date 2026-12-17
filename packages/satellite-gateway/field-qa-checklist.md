# SRF-001 Milestone 9 · Field Trial, Thermal, Battery & RF Safety QA Protocol

## 1. Pre-Deployment Zero-RF Compliance Sign-Off
- [ ] Confirm DoT GMPCS or Captive VSAT CUG authorisation certificate is on file.
- [ ] Confirm WPC SACFA siting clearance, WOL, and Equipment Type Approval (ETA) for modem/antenna.
- [ ] Confirm IN-SPACe constellation authorisation and MHA Indian gateway compliance.
- [ ] Confirm NOCC carrier plan approval prior to unlocking `rf_tx_enabled` on the field gateway.

## 2. Multi-Hour LEO Blackout & Priority AOS Verification (Milestone 8)
- [ ] Close satellite pass window for 4 hours while enqueuing LOW, NORMAL, and HIGH priority BPv7 bundles.
- [ ] Verify satcom modem drops from 42 W active power to <= 6 W sleep mode during blackout.
- [ ] Verify zero dropped bundles in `data/srf-dtn.sqlite` (SQLite3 WAL) across cold gateway power cycle.
- [ ] Open AOS window and confirm strict priority drain order: `HIGH -> NORMAL -> LOW`.

## 3. High-Altitude Environmental & Power Stress Test (Spiti Valley 4,270 m Profile)
- [ ] Cold-soak IP66 gateway enclosure at `-15°C` for 12 hours; confirm 12 W BMS heater keeps LiFePO4 pack >= `+5°C` before solar charging begins.
- [ ] Run 72-hour zero-solar autonomy simulation at `620 Wh/day` load; confirm graceful SQLite WAL shutdown triggers cleanly at 15% SOC with zero database corruption.
- [ ] Verify summer peak internal enclosure temperature remains <= `65°C` under passive aluminum heatsink and solar radiation shield.

## 4. End-to-End 10-Target Acceptance Gate
- [ ] All 10/10 Core Acceptance Tests passing (`POST /api/v1/tests/acceptance`).
- [ ] All 6/6 M1–M3 Field Tests passing (`POST /api/v1/tests/m1-m3`).
- [ ] All 8/8 M4–M7 Render Farm Tests passing (`POST /api/v1/tests/m4-m7`).
- [ ] All 8/8 M8–M9 Satellite & Compliance Tests passing (`POST /api/v1/tests/m8-m9`).
