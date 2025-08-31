// src/utils/weather.ts
import axios from 'axios';
import Constants from 'expo-constants';

type WeatherResult = {
  main: string;   // e.g., "Clear", "Clouds", "Rain"
  tempF: number;  // Fahrenheit
  tempC: number;  // Celsius
};

// --- Prefer env/runtime config over hardcoding ---
// 1) EXPO_PUBLIC_OPENWEATHER_API_KEY in your env (EAS/Expo runtime)
// 2) app.json -> expo.extra.OPENWEATHER_API_KEY
// 3) LAST RESORT: hardcoded (avoid in production)
const KEY_FROM_ENV = process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY;
const KEY_FROM_EXTRA = (Constants?.expoConfig?.extra as any)?.OPENWEATHER_API_KEY;
const FALLBACK_KEY = '7aab1a9daf2ab1b8ae377fd9792959fd'; // <- replace/remove in prod

const OPENWEATHER_API_KEY = KEY_FROM_ENV || KEY_FROM_EXTRA || FALLBACK_KEY;

// Simple in-memory cache (resets on app restart)
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const weatherCache: Record<string, { when: number; value: WeatherResult }> = {};

// Normalize user input: add country if missing, trim spaces
function normalizeQuery(city: string): string {
  let q = (city || '').trim();
  if (!q) throw new Error('Please enter a city name.');
  // Append ",US" if no ",CC" country code present (two letters)
  if (!/,[A-Za-z]{2}$/.test(q)) q += ',US';
  return q;
}

// Convert Celsius to Fahrenheit locally (avoid second API call)
function cToF(c: number): number {
  return c * 9 / 5 + 32;
}

export async function fetchWeather(city: string): Promise<WeatherResult> {
  const query = normalizeQuery(city);

  // Cache hit?
  const cached = weatherCache[query];
  const now = Date.now();
  if (cached && (now - cached.when) < CACHE_TTL_MS) {
    return cached.value;
  }

  if (!OPENWEATHER_API_KEY) {
    throw new Error('Missing OpenWeather API key. Set EXPO_PUBLIC_OPENWEATHER_API_KEY.');
  }

  const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(
    query
  )}&appid=${OPENWEATHER_API_KEY}&units=metric`;

  try {
    const resp = await axios.get(url, { timeout: 8000 });

    const weatherArray = resp?.data?.weather;
    const main: string =
      Array.isArray(weatherArray) && weatherArray[0]?.main
        ? String(weatherArray[0].main)
        : 'Unknown';

    const tempCraw = resp?.data?.main?.temp;
    if (typeof tempCraw !== 'number') {
      throw new Error('Weather data missing temperature.');
    }

    const tempC = tempCraw;
    const tempF = cToF(tempC);

    const result: WeatherResult = { main, tempF, tempC };

    // Save to cache
    weatherCache[query] = { when: now, value: result };

    return result;
  } catch (err: any) {
    // Axios/network error handling
    const status = err?.response?.status;
    if (status === 401) {
      throw new Error('Invalid OpenWeather API key.');
    }
    if (status === 404) {
      throw new Error('City not found or weather unavailable.');
    }
    if (err?.code === 'ECONNABORTED') {
      throw new Error('Weather request timed out. Try again.');
    }
    throw new Error('Failed to fetch weather.');
  }
}
