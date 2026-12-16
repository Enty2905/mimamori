import { browserStorage } from './browserStorage';

/** Web fallback for expo-secure-store backed by browser storage. */
export async function getItemAsync(key: string): Promise<string | null> {
  return browserStorage.getItem(key);
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  browserStorage.setItem(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  browserStorage.removeItem(key);
}
