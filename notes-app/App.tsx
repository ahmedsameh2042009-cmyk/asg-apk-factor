import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, StatusBar, Text, View } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useFonts } from 'expo-font';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { AppProvider, useApp } from './src/store/AppContext';
import { I18nContext, makeI18n } from './src/i18n';
import { ToastHost, Btn, Press, Spinner, IconBtn } from './src/components/ui';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { NotesScreen } from './src/screens/NotesScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { AIScreen } from './src/screens/AIScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { EditorScreen } from './src/screens/EditorScreen';
import { FoldersScreen } from './src/screens/FoldersScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { TemplatesScreen } from './src/screens/TemplatesScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { FavoritesScreen, ArchiveScreen, TrashScreen } from './src/screens/CollectionScreens';
import { NoteBody } from './src/components/NoteBody';
import { decodeShareLink, type SharePayload } from './src/lib/exporters';
import { useI18n } from './src/i18n';
import { radius, space } from './src/theme';
import { ScrollView } from 'react-native';
import { newNote } from './src/lib/noteUtils';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

function TabIcon({ name, color, size }: { name: keyof typeof Ionicons.glyphMap; color: string; size: number }) {
  return <Ionicons name={name} size={size} color={color} />;
}

function MainTabs() {
  const { theme } = useApp();
  const { t, isRTL } = useI18n();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.text3,
        tabBarStyle: {
          backgroundColor: theme.tabBar,
          borderTopColor: theme.border,
          height: Platform.OS === 'web' ? 58 : 84,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600' },
        tabBarIconStyle: { marginTop: 2 },
        tabBarLabel: t(`${route.name === 'Home' ? 'tabHome' : route.name === 'Notes' ? 'tabNotes' : route.name === 'Tasks' ? 'tabTasks' : route.name === 'AI' ? 'tabAI' : 'tabSettings'}` as any),
        tabBarIcon: ({ color, size }) => {
          const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
            Home: isRTL ? 'home' : 'home',
            Notes: 'documents',
            Tasks: 'checkbox',
            AI: 'sparkles',
            Settings: 'settings-outline',
          };
          return <TabIcon name={icons[route.name] || 'ellipse'} color={color} size={21} />;
        },
      })}
    >
      <Tabs.Screen name="Home" component={HomeScreen} />
      <Tabs.Screen name="Notes" component={NotesScreen} initialParams={{ folderId: undefined, title: undefined }} />
      <Tabs.Screen name="Tasks" component={TasksScreen} />
      <Tabs.Screen name="AI" component={AIScreen} />
      <Tabs.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t('settings') }} />
    </Tabs.Navigator>
  );
}

function RootStack() {
  const { theme, user } = useApp();
  const { t } = useI18n();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.bg },
        animation: 'slide_from_right',
        presentation: 'card',
      }}
      initialRouteName={user ? 'Main' : 'Auth'}
    >
      <Stack.Screen name="Auth" component={AuthScreen} />
      <Stack.Screen name="Main" component={MainTabs} />
      <Stack.Screen name="Editor" component={EditorScreen} options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="Folders" component={FoldersScreen} />
      <Stack.Screen name="FolderNotes" component={NotesScreen} />
      <Stack.Screen name="Favorites" component={FavoritesScreen} />
      <Stack.Screen name="Archive" component={ArchiveScreen} />
      <Stack.Screen name="Trash" component={TrashScreen} />
      <Stack.Screen name="Search" component={SearchScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="Templates" component={TemplatesScreen} />
      <Stack.Screen name="History" component={HistoryScreen} />
      <Stack.Screen name="AITab" component={AIScreen} />
      <Stack.Screen name="SettingsTab" component={SettingsScreen} />
    </Stack.Navigator>
  );
}
function SharedNoteOverlay({ payload, onClose, onSave }: { payload: SharePayload; onClose: () => void; onSave: () => void }) {
  const { theme } = useApp();
  const { t, isRTL } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', inset: 0, backgroundColor: theme.bg, paddingTop: insets.top + 10, zIndex: 50 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="share-social" size={16} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>{t('sharedNote')}</Text>
          <Text style={{ color: theme.text3, fontSize: 11.5 }}>{t('sharedNoteSub')}</Text>
        </View>
        <IconBtn icon="close" onPress={onClose} size={19} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 }}>
        <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800', marginBottom: 12, textAlign: isRTL ? 'right' : 'left' }}>
          {payload.note.title || t('untitled')}
        </Text>
        <NoteBody blocks={payload.note.blocks} fontSize={16} />
      </ScrollView>
      <View style={{ position: 'absolute', bottom: insets.bottom + 16, left: space.lg, right: space.lg }}>
        <Btn label={t('importShared')} icon="download" onPress={onSave} block />
      </View>
    </View>
  );
}

function AppShell() {
  const { ready, user, theme, settings, i18n, createNote } = useApp();
  const [shared, setShared] = useState<SharePayload | null>(null);
  const navRef = useRef<any>(null);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const check = () => {
        const payload = decodeShareLink(window.location.hash);
        if (payload) setShared(payload);
      };
      check();
      window.addEventListener('hashchange', check);
      return () => window.removeEventListener('hashchange', check);
    }
    return undefined;
  }, []);

  // global keyboard shortcuts (web)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (key === 'k' || (key === 'f' && !typing)) {
        e.preventDefault();
        navRef.current?.navigate('Search');
      } else if (key === 'n' && !typing) {
        e.preventDefault();
        const note = createNote({}); 
        navRef.current?.navigate('Editor', { noteId: note.id });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createNote]);

  // The stack's initialRouteName is only read on mount, so a sign-in or sign-out
  // while the app is running would leave the user stuck on the auth screen.
  // Follow the session: move to the tabs when a user appears, back to auth when it goes.
  const sessionRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    const id = user?.id ?? null;
    if (sessionRef.current === undefined) {
      sessionRef.current = id;
      return;
    }
    if (sessionRef.current === id) return;
    sessionRef.current = id;
    navRef.current?.resetRoot?.({ index: 0, routes: [{ name: id ? 'Main' : 'Auth' }] });
  }, [ready, user]);

  const navTheme = useMemo(() => {
    const base = theme.isDark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: theme.bg, card: theme.card, text: theme.text, primary: theme.accent, border: theme.border } };
  }, [theme]);

  const saveShared = () => {
    if (!shared) return;
    const src = shared.note;
    const note = createNote({ title: src.title || '', blocks: src.blocks, tags: src.tags || [], cover: src.cover });
    setShared(null);
    if (typeof window !== 'undefined' && window.history) window.history.replaceState(null, '', window.location.pathname);
    navRef.current?.navigate('Editor', { noteId: note.id });
  };

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 62, height: 62, borderRadius: 18, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
          <Ionicons name="create" size={26} color="#fff" />
        </View>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>ASG Notes</Text>
        <Text style={{ color: theme.text3, fontSize: 12.5, marginTop: 4 }}>{i18n.t('loading')}</Text>
      </View>
    );
  }

  return (
    <I18nContext.Provider value={i18n}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <NavigationContainer ref={navRef} theme={navTheme}>
          <RootStack />
        </NavigationContainer>
        {shared ? (
          <SharedNoteOverlay
            payload={shared}
            onClose={() => {
              setShared(null);
              if (typeof window !== 'undefined' && window.history) window.history.replaceState(null, '', window.location.pathname);
            }}
            onSave={saveShared}
          />
        ) : null}
        <ToastHost />
      </View>
      <ExpoStatusBar style={theme.isDark ? 'light' : 'dark'} />
    </I18nContext.Provider>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({ ...Ionicons.font });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}
