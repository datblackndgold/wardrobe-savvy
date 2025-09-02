// src/utils/weather.ts
import axios from "axios";
import { getOpenWeatherKey } from "./getOpenWeatherKey";

export type WeatherResult = {
  main: string;   // "Clear", "Clouds", "Rain", etc.
  tempF: number;
  tempC: number;
};

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const weatherCache: Record<string, { when: number; value: WeatherResult }> = {};

// Normalize user input: trims spaces and adds default ",US" if no country provided
function normalizeQuery(city: string): string {
  let q = (city || "").trim();
  if (!q) throw new Error("Please enter a city name.");
  if (!/,[A-Za-z]{2}$/.test(q)) q += ",US";
  return q;
}

function cToF(c: number): number {
  return c * 9 / 5 + 32;
}

export async function fetchWeather(city: string): Promise<WeatherResult> {
  const query = normalizeQuery(city);

  // cache check
  const cached = weatherCache[query];
  const now = Date.now();
  if (cached && now - cached.when < CACHE_TTL_MS) {
    return cached.value;
  }

  const key = getOpenWeatherKey();
  if (!key || key.trim().length < 8) {
    throw new Error(
      "Missing OpenWeather API key. Ensure EXPO_PUBLIC_OPENWEATHER_API_KEY is set (plaintext) in your EAS env or .env, and mapped in app.config.js extra."
    );
  }

  const url =
    `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(query)}` +
    `&appid=${key}&units=metric`;

  try {
    const resp = await axios.get(url, { timeout: 8000 });

    const main = Array.isArray(resp?.data?.weather) && resp.data.weather[0]?.main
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

    // save to cache
    weatherCache[query] = { when: now, value: result };

    return result;
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 401) {
      throw new Error("Invalid OpenWeather API key (401).");
    }
    if (status === 404) {
      throw new Error("City not found or weather unavailable.");
    }
    if (err?.code === "ECONNABORTED") {
      throw new Error("Weather request timed out. Try again.");
    }
    throw new Error("Failed to fetch weather.");
  }
}
