import * as SecureStore from '../../core/storage/secureKeyStore';

export function emergencyPhone(value?: string | null) {
  const normalized = value?.normalize('NFKC').trim().replace(/[\s().-]/g, '') ?? '';
  return /^\+?\d{7,15}$/.test(normalized) ? normalized : null;
}

const key = (owner: number) => 'mimamori.emergency-phone.' + owner;

export async function readEmergencyPhone(owner: number) {
  return emergencyPhone(await SecureStore.getItemAsync(key(owner)));
}

export async function cacheEmergencyPhone(owner: number, number: string | null) {
  if (number) await SecureStore.setItemAsync(key(owner), number);
  else await SecureStore.deleteItemAsync(key(owner));
}
