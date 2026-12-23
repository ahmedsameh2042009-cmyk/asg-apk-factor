import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const KEY = 'asg.gemini.key';

/** Secrets never appear in UI in full and are stored with the most secure API available. */
export async function saveSecret(value: string): Promise<void> {
  const trimmed = value.trim();
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(KEY, trimmed);
    return;
  }
  try {
    await SecureStore.setItemAsync(KEY, trimmed, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  } catch {
    await AsyncStorage.setItem(KEY, trimmed);
  }
}

export async function loadSecret(): Promise<string> {
  if (Platform.OS === 'web') return (await AsyncStorage.getItem(KEY)) || '';
  try {
    return (await SecureStore.getItemAsync(KEY)) || '';
  } catch {
    return (await AsyncStorage.getItem(KEY)) || '';
  }
}

export async function deleteSecret(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(KEY);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    /* ignore */
  }
  await AsyncStorage.removeItem(KEY);
}

export function maskSecret(value: string): string {
  const v = value.trim();
  if (!v) return '';
  if (v.length <= 10) return '••••••••';
  return `${v.slice(0, 6)}${'•'.repeat(Math.min(18, v.length - 8))}${v.slice(-2)}`;
}
