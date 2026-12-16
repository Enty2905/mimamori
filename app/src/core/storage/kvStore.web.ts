import { browserStorage } from './browserStorage';

/** Web implementation of the key-value store matching expo-sqlite/kv-store. */
const kvStore = {
  getItemSync(key: string): string | null {
    return browserStorage.getItem(key);
  },
  setItemSync(key: string, value: string): void {
    browserStorage.setItem(key, value);
  },
  async getItem(key: string): Promise<string | null> {
    return browserStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    browserStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    browserStorage.removeItem(key);
  },
};

export default kvStore;
