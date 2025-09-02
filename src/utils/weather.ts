// src/utils/weather.ts
import axios from "axios";
import { getOpenWeatherKey } from "./getOpenWeatherKey";

export type WeatherResult = {
  main: string; // "Clear", "Clouds", "Rain", etc.
  tempF: number;
  tempC: number;
};

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const weatherCache: Record<string, { when: number; value: WeatherResult }> = {};

function cToF(c: number): number {
  return (c * 9) / 5 + 32;
}

function cacheKey(input: { city?: string; lat?: number; lon?: number }): string {
  if (typeof input.lat === "number" && typeof input.lon === "number") {
    return `lat=${input.lat.toFixed(3)}&lon=${input.lon.toFixed(3)}`;
  }
  return `city=${(input.city || "").trim().toLowerCase()}`;
}

/**
 * Fetch current weather using the FREE endpoint /data/2.5/weather.
 * Provide either { city } OR { lat, lon }. Units default to 'metric' internally.
 */
export async function fetchWeather(input: {
  city?: string;
  lat?: number;
  lon?: number;
}): Promise<WeatherResult> {
  // ---- Read API key
  const key = getOpenWeatherKey();
  if (!key || key.trim().length < 8) {
    throw new Error(
      "Missing OpenWeather API key. Ensure EXPO_PUBLIC_OPENWEATHER_API_KEY is set in EAS/Expo and mapped in app.config.ts extra."
    );
  }

  // ---- Build URL
  let url: string;
  if (typeof input.lat === "number" && typeof input.lon === "number") {
    url =
      `https://api.openweathermap.org/data/2.5/weather?lat=${input.lat}` +
      `&lon=${input.lon}&units=metric&appid=${encodeURIComponent(key)}`;
  } else if (input.city && input.city.trim()) {
    // Do NOT force ",US" — let the user type country if they want, and encode safely
    const q = encodeURIComponent(input.city.trim());
    url =
      `https://api.openweathermap.org/data/2.5/weather?q=${q}` +
      `&units=metric&appid=${encodeURIComponent(key)}`;
  } else {
    throw new Error("Provide either a city or latitude/longitude.");
  }

  // ---- Cache
  const ck = cacheKey(input);
  const now = Date.now();
  const cached = weatherCache[ck];
  if (cached && now - cached.when < CACHE_TTL_MS) {
    return cached.value;
  }

  // ---- Safe diagnostics
  console.log(
    "[weather] url=",
    url.replace(key, "***"),
    "key=",
    key.slice(0, 4) + "…"
  );

  try {
    const resp = await axios.get(url, { timeout: 8000 });

    const main =
      Array.isArray(resp?.data?.weather) && resp.data.weather[0]?.main
        ? String(resp.data.weather[0].main)
        : "Unknown";

    const tempCraw = resp?.data?.main?.temp;
    if (typeof tempCraw !== "number") {
      throw new Error("Weather data missing temperature.");
    }

    const result: WeatherResult = {
      main,
      tempC: tempCraw,
      tempF: cToF(tempCraw),
    };

    weatherCache[ck] = { when: now, value: result };
    return result;
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 401) throw new Error("Invalid OpenWeather API key (401).");
    if (status === 404) throw new Error("City not found or weather unavailable.");
    if (err?.code === "ECONNABORTED") throw new Error("Weather request timed out.");
    throw new Error("Failed to fetch weather.");
  }
}
