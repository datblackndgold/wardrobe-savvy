import React, {
  createContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
} from 'react';
// --- Hybrid import (fix for all TypeScript/Expo/Node16 setups):
import AsyncStorageModule from '@react-native-async-storage/async-storage';
// @ts-ignore
const AsyncStorage = AsyncStorageModule.default ?? AsyncStorageModule;

type GamificationData = {
  streakCount: number;
  lastLoginDate: string; // YYYY-MM-DD
  badges: string[];
};

type GamificationContextProps = GamificationData & {
  awardBadge: (badgeName: string) => void;
};

const STORAGE_KEY = '@gamificationData';

export const GamificationContext = createContext<GamificationContextProps>({
  streakCount: 0,
  lastLoginDate: '',
  badges: [],
  awardBadge: () => {},
});

export function GamificationProvider({ children }: { children: ReactNode }) {
  const [streakCount, setStreakCount] = useState<number>(0);
  const [lastLoginDate, setLastLoginDate] = useState<string>('');
  const [badges, setBadges] = useState<string[]>([]);

  // Utility to get today's date as "YYYY-MM-DD"
  const todayKey = (): string => {
    const d = new Date();
    return `${d.getFullYear()}-${(d.getMonth() + 1)
      .toString()
      .padStart(2, '0')}-${d
      .getDate()
      .toString()
      .padStart(2, '0')}`;
  };

  // Load persisted data on mount
  useEffect(() => {
    (async () => {
      try {
        const json = await AsyncStorage.getItem(STORAGE_KEY);
        if (json) {
          const data: GamificationData = JSON.parse(json);
          setStreakCount(data.streakCount);
          setLastLoginDate(data.lastLoginDate);
          setBadges(data.badges);
        }
      } catch (err) {
        console.warn('Failed to load gamification data:', err);
      }
    })();
  }, []);

  // On app open, update streak
  useEffect(() => {
    const today = todayKey();
    if (lastLoginDate === today) {
      return; // already recorded today
    }
    const yesterday = new Date(new Date().getTime() - 86400000);
    const yKey = `${yesterday.getFullYear()}-${(yesterday.getMonth() + 1)
      .toString()
      .padStart(2, '0')}-${yesterday.getDate().toString().padStart(2, '0')}`;

    let newStreak = 1;
    if (lastLoginDate === yKey) {
      newStreak = streakCount + 1;
    }
    setStreakCount(newStreak);
    setLastLoginDate(today);

    // Persist updated data
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ streakCount: newStreak, lastLoginDate: today, badges })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastLoginDate]);

  // Award a badge if not already earned
  const awardBadge = useCallback(
    (badgeName: string) => {
      if (!badges.includes(badgeName)) {
        const updated = [...badges, badgeName];
        setBadges(updated);
        AsyncStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ streakCount, lastLoginDate, badges: updated })
        );
      }
    },
    [badges, streakCount, lastLoginDate]
  );

  return (
    <GamificationContext.Provider
      value={{ streakCount, lastLoginDate, badges, awardBadge }}
    >
      {children}
    </GamificationContext.Provider>
  );
}
