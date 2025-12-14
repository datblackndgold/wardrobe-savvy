// src/utils/panelWeather.ts
import * as Location from "expo-location";
import { fetchWeather } from "./weather.ts";
import type { SimpleForecast, NormalizedRule } from "./suggestions.ts";

/**
 * DEV: pass forceRule to simulate any weather without changing your phone’s location.
 * e.g., getPanelForecast({ forceRule: "rain", fakeTempF: 55 })
 */
export async function getPanelForecast(
  opts?: {
    forceRule?: NormalizedRule;
    fakeTempF?: number;
    fakeTempC?: number;
    nextDays?: number;
  }
): Promise<SimpleForecast | null> {
  // Dev override
  if (opts?.forceRule) {
    const tempF = typeof opts.fakeTempF === "number" ? opts.fakeTempF : undefined;
    const tempC = typeof opts.fakeTempC === "number" ? opts.fakeTempC : undefined;
    return {
      rule: opts.forceRule,
      nextDays: opts.nextDays ?? 3,
      tempF,
      tempC,
      severity: undefined,
    };
  }

  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return null;

    const pos = await Location.getCurrentPositionAsync({});
    const { main, tempF, tempC } = await fetchWeather({
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
    });

    // `rule` can be a free-form string; suggestions.ts will normalize it.
    return {
      rule: String(main || "mild").toLowerCase(),
      nextDays: 3,
      tempF,
      tempC,
      severity: undefined,
    };
  } catch {
    return null;
  }
}
