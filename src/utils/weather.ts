// src/utils/weather.ts
import axios from "axios";
import { getOpenWeatherKey } from "./getOpenWeatherKey";

export type WeatherResult = {
  main: string; // "Clear", "Clouds", "Rain", etc.
  tempF: number;
  tempC: number;
};

export type GeoResult = {
  name: string;
  lat: number;
  lon: number;
  country: string; // ISO 3166-1 alpha-2 (e.g., "US", "BR", "JP")
  state?: string;
};

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const weatherCache: Record<string, { when: number; value: WeatherResult }> = {};

function cToF(c: number): number {
  return (c * 9) / 5 + 32;
}
function fToC(f: number): number {
  return ((f - 32) * 5) / 9;
}

function cacheKey(input: {
  city?: string;
  lat?: number;
  lon?: number;
  units?: "metric" | "imperial";
  lang?: string;
}): string {
  const units = input.units || "metric";
  const lang = input.lang || "en";
  if (typeof input.lat === "number" && typeof input.lon === "number") {
    return `lat=${input.lat.toFixed(3)}&lon=${input.lon.toFixed(3)}&u=${units}&l=${lang}`;
  }
  return `city=${(input.city || "").trim().toLowerCase()}&u=${units}&l=${lang}`;
}

function readKey(): string {
  const key = getOpenWeatherKey();
  // Guard against accidentally passing the literal "$EXPO_PUBLIC_..."
  if (!key || key.trim().length < 8 || key.includes("$EXPO_PUBLIC_")) {
    throw new Error(
      "Missing OpenWeather API key. Set EXPO_PUBLIC_OPENWEATHER_API_KEY in EAS/Expo and map it in app.config.ts (extra)."
    );
  }
  return key;
}

/**
 * Worldwide city search using OpenWeather Geocoding API.
 * Use this to show a disambiguation list (e.g., "Paris, FR" vs "Paris, US").
 */
export async function searchCityWorldwide(
  query: string,
  limit = 5
): Promise<GeoResult[]> {
  const key = readKey();
  const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(
    query.trim()
  )}&limit=${limit}&appid=${encodeURIComponent(key)}`;

  try {
    const resp = await axios.get(url, { timeout: 8000 });
    const data = Array.isArray(resp.data) ? resp.data : [];
    return data.map((x: any) => ({
      name: String(x.name ?? ""),
      lat: Number(x.lat),
      lon: Number(x.lon),
      country: String(x.country ?? ""),
      state: x.state ? String(x.state) : undefined,
    })) as GeoResult[];
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 401) throw new Error("Invalid OpenWeather API key (401).");
    if (err?.code === "ECONNABORTED") throw new Error("Geocoding request timed out.");
    throw new Error("Failed to search city worldwide.");
  }
}

/**
 * Fetch current weather by coordinates (global, reliable).
 * Defaults to metric + English, but you can pass units/lang.
 */
export async function fetchWeatherByLatLon(input: {
  lat: number;
  lon: number;
  units?: "metric" | "imperial";
  lang?: string;
}): Promise<WeatherResult> {
  const key = readKey();
  const units = input.units || "metric";
  const lang = input.lang || "en";

  // Cache
  const ck = cacheKey(input);
  const now = Date.now();
  const cached = weatherCache[ck];
  if (cached && now - cached.when < CACHE_TTL_MS) return cached.value;

  const url =
    `https://api.openweathermap.org/data/2.5/weather?lat=${input.lat}` +
    `&lon=${input.lon}&units=${units}&lang=${encodeURIComponent(lang)}` +
    `&appid=${encodeURIComponent(key)}`;

  // Safe diagnostics
  console.log("[weather] url=", url.replace(key, "***"), "key=", key.slice(0, 4) + "…");

  try {
    const resp = await axios.get(url, { timeout: 8000 });

    const main =
      Array.isArray(resp?.data?.weather) && resp.data.weather[0]?.main
        ? String(resp.data.weather[0].main)
        : "Unknown";

    const temp = resp?.data?.main?.temp;
    if (typeof temp !== "number") {
      throw new Error("Weather data missing temperature.");
    }

    // Normalize to both C and F regardless of requested units
    const tempC = units === "metric" ? temp : fToC(temp);
    const result: WeatherResult = {
      main,
      tempC,
      tempF: cToF(tempC),
    };

    weatherCache[ck] = { when: now, value: result };
    return result;
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 401) throw new Error("Invalid OpenWeather API key (401).");
    if (status === 404) throw new Error("Weather not found for coordinates (404).");
    if (err?.code === "ECONNABORTED") throw new Error("Weather request timed out.");
    throw new Error("Failed to fetch weather.");
  }
}

/**
 * Backward-compatible entry point.
 * - If { lat, lon } provided → fetch by coordinates (global).
 * - If { city } provided → FIRST geocode worldwide, then fetch by coordinates.
 *   (This removes U.S. bias and supports non-Latin names.)
 *
 * Optional:
 *  - units: "metric" | "imperial" (default "metric")
 *  - lang: OpenWeather language code, e.g., "en", "fr", "pt", "ja"
 */
export async function fetchWeather(input: {
  city?: string;
  lat?: number;
  lon?: number;
  units?: "metric" | "imperial";
  lang?: string;
}): Promise<WeatherResult> {
  // If coordinates supplied, just go straight to weather
  if (typeof input.lat === "number" && typeof input.lon === "number") {
    return fetchWeatherByLatLon({
      lat: input.lat,
      lon: input.lon,
      units: input.units,
      lang: input.lang,
    });
  }

  // If only city provided, geocode globally then fetch by lat/lon
  if (input.city && input.city.trim()) {
    const list = await searchCityWorldwide(input.city.trim(), 1);
    if (!list.length) {
      throw new Error("City not found worldwide.");
    }
    const best = list[0];
    return fetchWeatherByLatLon({
      lat: best.lat,
      lon: best.lon,
      units: input.units,
      lang: input.lang,
    });
  }

  throw new Error("Provide either a city or latitude/longitude.");
}
