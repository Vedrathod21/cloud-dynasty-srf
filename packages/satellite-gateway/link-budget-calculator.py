#!/usr/bin/env python3
"""
SRF-001 Ka/Ku-Band LEO Satellite Link Budget & Pass Capacity Calculator (Milestone 8)
Calculates slant range, Free-Space Path Loss (FSPL), rain-fade margin, ACM MODCOD derating,
and maximum megabytes transferable per LEO orbital pass window.
"""

import argparse
import json
import math

EARTH_RADIUS_KM = 6371.0


def compute_link_budget(
    altitude_km: float = 550.0,
    elevation_deg: float = 35.0,
    freq_down_ghz: float = 19.5,
    freq_up_ghz: float = 29.0,
    weather: str = "clear",
    uplink_kbps: float = 200.0,
    downlink_kbps: float = 800.0,
    pass_duration_sec: int = 420,
) -> dict:
    el_rad = math.radians(max(10.0, min(90.0, elevation_deg)))
    slant_km = (
        math.sqrt((EARTH_RADIUS_KM + altitude_km) ** 2 - (EARTH_RADIUS_KM * math.cos(el_rad)) ** 2)
        - EARTH_RADIUS_KM * math.sin(el_rad)
    )
    fspl_down = 92.45 + 20.0 * math.log10(slant_km) + 20.0 * math.log10(freq_down_ghz)
    fspl_up = 92.45 + 20.0 * math.log10(slant_km) + 20.0 * math.log10(freq_up_ghz)

    rain_fade_map = {"clear": 0.4, "light_rain": 3.2, "monsoon_storm": 9.8}
    rain_fade_db = rain_fade_map.get(weather, 0.4)
    range_penalty_db = 20.0 * math.log10(slant_km / 890.0)
    margin_db = round(15.5 - range_penalty_db - rain_fade_db, 2)

    if margin_db < 2.0:
        modcod, derating = "QPSK 1/3", 0.35
    elif margin_db < 6.0:
        modcod, derating = "QPSK 1/2", 0.58
    elif margin_db < 11.0:
        modcod, derating = "8PSK 2/3", 0.82
    else:
        modcod, derating = "16APSK 3/4", 1.0

    eff_up = max(16, int(round(uplink_kbps * derating)))
    eff_down = max(32, int(round(downlink_kbps * derating)))

    return {
        "altitude_km": altitude_km,
        "elevation_deg": elevation_deg,
        "slant_range_km": round(slant_km, 1),
        "weather": weather,
        "fspl_downlink_db": round(fspl_down, 1),
        "fspl_uplink_db": round(fspl_up, 1),
        "rain_fade_db": rain_fade_db,
        "effective_margin_db": margin_db,
        "modcod": modcod,
        "effective_uplink_kbps": eff_up,
        "effective_downlink_kbps": eff_down,
        "max_uplink_mb_per_pass": round((eff_up * pass_duration_sec) / 8.0 / 1024.0, 2),
        "max_downlink_mb_per_pass": round((eff_down * pass_duration_sec) / 8.0 / 1024.0, 2),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SRF-001 LEO Link Budget Calculator")
    parser.add_argument("--altitude", type=float, default=550.0)
    parser.add_argument("--elevation", type=float, default=35.0)
    parser.add_argument("--weather", choices=["clear", "light_rain", "monsoon_storm"], default="clear")
    parser.add_argument("--pass-sec", type=int, default=420)
    args = parser.parse_args()
    print(json.dumps(compute_link_budget(args.altitude, args.elevation, weather=args.weather, pass_duration_sec=args.pass_sec), indent=2))
