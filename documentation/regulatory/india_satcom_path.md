# India Satellite Communication Regulatory Path
## SRF-001 · Cloud Dynasty Research Note (December 2026)

**Status:** Research summary only. Not legal advice. Real RF transmission requires formal authorisations.

---

### 1. Key Authorities

| Body | Role |
|------|------|
| **DoT** (Department of Telecommunications) | Service authorisations, Unified Licence / new Authorisation regime under Telecommunications Act 2023 |
| **WPC Wing** (DoT) | Frequency assignment, SACFA clearance, Wireless Operating Licence, Equipment Type Approval (ETA) |
| **IN-SPACe** | Authorisation of space activities / non-Indian constellations / certain ground stations |
| **MHA / Security agencies** | Security clearance & compliance demonstration (lawful interception, gateway location, data routing) |
| **TRAI** | Recommendations on authorisation frameworks and spectrum assignment (Nov 2026 SCN recommendations) |
| **NOCC** | Carrier plan approval |

---

### 2. Current Authorisation Landscape (as of late 2026)

**Commercial GMPCS (Global Mobile Personal Communication by Satellite)** under Unified Licence has been issued to three Indian-incorporated entities:
- OneWeb India Communications Pvt Ltd
- Jio Satellite Communications Ltd
- Starlink Satellite Communications Pvt Ltd

**Commercial VSAT CUG** authorisations exist for 11 entities (including the above plus Nelco, Hughes, BSNL, Avantel, Inmarsat India, etc.).

New **Telecommunications (Authorisation for Provision of Principal Telecommunication Services) Rules, 2026** (notified June 2026) replace the older licensing model with an authorisation-based framework.

TRAI (Nov 2026) recommended a separate **Satellite Communication Network Provider Authorisation** (SCN) under which network capacity can be offered as a service to authorised service providers, but the SCN holder itself would not serve end-users directly.

**Important:** Even after holding a GMPCS / VSAT authorisation and IN-SPACe constellation authorisation, **commercial service has not started** for the three major LEO players because final security clearance and commercial spectrum assignment remain pending (as of Dec 2026 reporting).

---

### 3. Practical Path for an SRF-001 Research / Captive Gateway

For a **non-commercial research prototype** that only uses an authorised commercial satellite service as a backhaul (i.e. the project does **not** itself become a satellite operator):

1. **Do not transmit on any satellite frequency yourself.**  
   Use a commercially authorised satellite broadband service (once available) or a licensed Captive VSAT / CUG service.

2. **Captive VSAT / CUG route** (if building private closed-user connectivity):
   - Apply for Captive VSAT Service Authorisation or Commercial VSAT CUG via DoT Saral Sanchar / eServices.
   - Obtain space segment from DoS/NSIL or an IN-SPACe-authorised capacity provider.
   - Separate frequency assignment + SACFA from WPC.
   - Annual fees and compliance conditions apply.

3. **Ground station / gateway**:
   - IN-SPACe authorisation may be required depending on whether the station is for own use, GSaaS, or supports a foreign constellation.
   - WPC frequency assignment and SACFA are mandatory for the radio equipment.
   - Equipment Type Approval (ETA) / MTCTE as applicable.

4. **Security**:
   - Expect requirements for Indian gateway location, lawful interception capability, and security agency review before any operational traffic.

5. **Experimental / trial spectrum**:
   - WPC accepts applications for experimental / technology-trial licences via Saral Sanchar. Useful for controlled lab testing of terminals, but not for public service.

---

### 4. Recommended Sequence for SRF-001

| Phase | Action | Authority |
|-------|--------|-----------|
| Now | Keep all satellite work inside the **software emulator** | — |
| Near-term | Engage an already-authorised Indian satcom service provider (once commercial) as pure IP backhaul | Commercial contract |
| If private CUG needed | Captive / Commercial VSAT CUG authorisation + WPC frequency + space segment | DoT + WPC + capacity provider |
| Gateway hardware | ETA / SACFA / possible IN-SPACe ground-station authorisation | WPC / IN-SPACe |
| Any public offering | Full service authorisation + security clearance + spectrum | DoT + MHA + WPC |

---

### 5. Explicit Constraints for This Prototype

- The included **Satellite Link Emulator** is pure software. It models latency, loss, bandwidth and contact windows only.
- No real RF, no satellite modem, no spectrum use is performed or authorised by this research package.
- Any future real terminal integration **must** follow the authorisation path above and obtain all required clearances before transmission.

---

*Sources consulted include DoT eServices portals, TRAI recommendations (Nov 2026), IN-SPACe authorisation lists, Lok Sabha replies, and contemporary reporting on Starlink / OneWeb / Jio Satellite status (2025–2026). Always verify the latest position with the competent authorities before acting.*
