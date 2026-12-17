# SRF-001 Android Client
## Cloud Dynasty · Native BLE + Wi-Fi Direct Mesh Node

This module contains a **production-oriented Kotlin Android application skeleton** that implements:

- BLE advertising & scanning for neighbour discovery
- Wi-Fi Direct (P2P) for high-bandwidth transfers
- Local DTN-style job queue (Room + WorkManager)
- Job packaging compatible with the Python DTN Bundle format
- Result reception and gallery

### Requirements
- Android Studio Hedgehog or newer
- minSdk 26, targetSdk 34
- Devices with BLE + Wi-Fi Direct support

### Build
```bash
cd android-client
./gradlew assembleDebug
```

### Key Packages
- `com.clouddynasty.srf.ble` – BLE discovery & GATT
- `com.clouddynasty.srf.wifidirect` – Wi-Fi Direct group owner / client
- `com.clouddynasty.srf.dtn` – Bundle creation, chunking, persistent queue
- `com.clouddynasty.srf.job` – Job submission UI & state
- `com.clouddynasty.srf.security` – Ed25519 identity (via BouncyCastle or Tink)

### Integration Notes
The Android node speaks the same Bundle JSON schema as the Python `networking/bundle.py`.
A Linux gateway running the Python agent can receive jobs from Android phones over Wi-Fi Direct or a local hotspot and forward them into the render farm.

Real multi-hop MANET routing and full BPv7 are future extensions; this client focuses on reliable single-hop + store-and-forward to a known gateway.
