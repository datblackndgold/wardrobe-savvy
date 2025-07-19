// src/utils/weather.ts
import axios from 'axios';

const OPENWEATHER_API_KEY = '7aab1a9daf2ab1b8ae377fd9792959fd'; // <-- Use env variable for production!

export async function fetchWeather(city: string) {
  let query = city.trim();
  if (!query.match(/,[A-Za-z]{2}$/)) query += ',US';
  // Get imperial (Fahrenheit)
  const urlF = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(
    query
  )}&appid=${OPENWEATHER_API_KEY}&units=imperial`;
  // Get metric (Celsius)
  const urlC = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(
    query
  )}&appid=${OPENWEATHER_API_KEY}&units=metric`;

  try {
    // Fetch both in parallel
    const [respF, respC] = await Promise.all([
      axios.get(urlF),
      axios.get(urlC)
    ]);
    const main = respF.data.weather[0].main as string;
    const tempF = respF.data.main.temp as number;
    const tempC = respC.data.main.temp as number;
    return { main, tempF, tempC };
  } catch (err: any) {
    if (err?.response?.status === 404) {
      throw new Error('City not found or weather unavailable');
    }
    throw new Error('Failed to fetch weather');
  }
}
