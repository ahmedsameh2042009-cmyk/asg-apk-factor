declare const require: ((id: string) => unknown) & {
  (id: 'expo-notifications'): typeof import('expo-notifications');
  (id: 'expo-print'): typeof import('expo-print');
  (id: 'expo-sharing'): typeof import('expo-sharing');
  (id: 'expo-file-system'): typeof import('expo-file-system');
  (id: 'expo-document-picker'): typeof import('expo-document-picker');
};

export {};
