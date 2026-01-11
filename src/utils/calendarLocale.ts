// src/utils/calendarLocale.ts
import { LocaleConfig } from "react-native-calendars";

/**
 * Fix duplicate React keys in react-native-calendars weekday header.
 * Single-letter labels like ["S","M","T","W","T","F","S"] can cause duplicate keys ("T", "S").
 * Use unique short labels instead.
 */
LocaleConfig.locales["en"] = {
  monthNames: [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December",
  ],
  monthNamesShort: [
    "Jan","Feb","Mar","Apr","May","Jun",
    "Jul","Aug","Sep","Oct","Nov","Dec",
  ],
  dayNames: ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],
  dayNamesShort: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"], // ✅ unique
  today: "Today",
};

LocaleConfig.defaultLocale = "en";
