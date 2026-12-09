import { useEffect, useState } from "react";
import { apiFetch } from "./api";

export interface WeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
}

export const PHILIPPINES_CITIES: WeatherLocation[] = [
  { name: "Manila", latitude: 14.5995, longitude: 120.9842 },
  { name: "Iloilo City", latitude: 10.7202, longitude: 122.5621 },
  { name: "Cebu City", latitude: 10.3157, longitude: 123.8854 },
  { name: "Davao City", latitude: 7.1907, longitude: 125.4553 },
  { name: "Baguio", latitude: 16.4023, longitude: 120.5960 },
];

export type WeatherAdvisoryLevel = "none" | "caution" | "warning";
export type WeatherAdvisoryReason = "none" | "rain" | "thunderstorm" | "heat";

export interface WeatherData {
  condition:
    | "cloudy"
    | "rainy"
    | "rain"
    | "showers"
    | "drizzle"
    | "thunderstorm"
    | "clear"
    | "unavailable"
    | (string & {});
  rainChance: number;
  heatFlag: boolean;
  apparentTempC?: number | null;
  advisoryLevel?: WeatherAdvisoryLevel;
  advisoryReason?: WeatherAdvisoryReason;
  suggestedSetting: "indoor" | "outdoor" | "either";
  hint: string | null;
  provenance: {
    source: string;
    attribution: string;
    license: string;
  };
}

/** Returns whether current weather indicates elevated or extreme heat. */
export function isHeatWeather(data?: WeatherData | null): boolean {
  if (!data) return false;
  return data.advisoryReason === "heat" || (Boolean(data.heatFlag) && data.advisoryReason !== "rain" && data.advisoryReason !== "thunderstorm");
}

/** Returns whether current weather indicates rain, showers, drizzle, or storms. */
export function isRainyWeather(data?: WeatherData | null): boolean {
  if (!data) return false;
  if (data.advisoryReason === "rain" || data.advisoryReason === "thunderstorm") return true;
  if (isHeatWeather(data)) return false;
  return (
    data.condition === "rainy" ||
    data.condition === "rain" ||
    data.condition === "showers" ||
    data.condition === "drizzle" ||
    data.condition === "thunderstorm" ||
    (data.rainChance !== undefined && data.rainChance >= 50) ||
    (data.hint?.toLowerCase().includes("rain") ?? false)
  );
}

/** Returns whether weather carries a severe storm or extreme heat advisory. */
export function isSevereWeather(data?: WeatherData | null): boolean {
  if (!data) return false;
  return data.advisoryLevel === "warning" || data.condition === "thunderstorm";
}

/** Returns whether weather suggests indoor play (rain, storm, or high heat). */
export function isIndoorRecommended(data?: WeatherData | null): boolean {
  if (!data) return false;
  return data.suggestedSetting === "indoor" || isRainyWeather(data) || isHeatWeather(data);
}

const WEATHER_CITY_KEY = "ls.weatherCity";

export function getSavedCity(): string {
  try {
    return localStorage.getItem(WEATHER_CITY_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveCity(cityName: string): void {
  try {
    if (cityName) {
      localStorage.setItem(WEATHER_CITY_KEY, cityName);
    } else {
      localStorage.removeItem(WEATHER_CITY_KEY);
    }
  } catch {
    /* storage disabled */
  }
}

export async function fetchWeather(cityLocation?: WeatherLocation): Promise<WeatherData | null> {
  try {
    const params = new URLSearchParams();
    if (cityLocation) {
      params.set("latitude", cityLocation.latitude.toString());
      params.set("longitude", cityLocation.longitude.toString());
    }
    const qs = params.toString();
    const res = await apiFetch(`/api/v1/catalog/weather${qs ? `?${qs}` : ""}`);
    if (!res.ok) return null;
    const data = (await res.json()) as WeatherData;
    if (data.condition === "unavailable") return null;
    return data;
  } catch {
    return null;
  }
}

export function useWeather() {
  const [cityName, setCityName] = useState<string>(getSavedCity);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!cityName) return;

    const cityLoc = PHILIPPINES_CITIES.find((c) => c.name.toLowerCase() === cityName.toLowerCase());
    if (!cityLoc) return;

    let current = true;

    fetchWeather(cityLoc)
      .then((data) => {
        if (!current) return;
        setWeather(data);
      })
      .catch(() => {
        if (current) setWeather(null);
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
    };
  }, [cityName]);

  function updateCity(newCity: string) {
    saveCity(newCity);
    setCityName(newCity);
    if (!newCity) setWeather(null);
  }

  return { cityName, updateCity, weather, loading };
}
