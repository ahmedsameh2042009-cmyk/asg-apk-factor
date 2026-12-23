import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { Priority, Task } from '../types';
import { dueLabel, startOfDay } from '../lib/util';
import { priorityOrder } from '../lib/noteUtils';
import { radius, space } from '../theme';
import { Btn, Chip, EmptyState, Field, IconBtn, Press, Segmented, Sheet, useRTL } from '../components/ui';
import { ensureNotification, notificationPermissionGranted } from '../lib/reminders';

const PRIORITIES: Priority[] = ['low', 'medium', 'high'];

export function TasksScreen({ navigation }: NativeStackScreenProps<any>) {
  const { data, createTask, updateTask, toggleTask, deleteTask, toast, t: _ } = useApp();
  const { t, isRTL, lang } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'all' | 'upcoming' | 'overdue' | 'completed'>('all');
  const [editing, setEditing] = useState<Task | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDue, setDraftDue] = useState<string>('');
  const [draftPriority, setDraftPriority] = useState<Priority>('medium');
  const [draftReminder, setDraftReminder] = useState(true);
  const [quickAdd, setQuickAdd] = useState('');
  const [permGranted, setPermGranted] = useState<boolean | null>(null);

  const tasks = useMemo(() => Object.values(data.tasks), [data.tasks]);
  const today = startOfDay(Date.now());

  useEffect(() => {
    notificationPermissionGranted().then(setPermGranted);
  }, []);

  const filtered = useMemo(() => {
    const list = tasks.filter((x) => (tab === 'completed' ? x.done : !x.done));
    if (tab === 'upcoming') return list.filter((x) => !x.dueAt || x.dueAt >= today).sort((a, b) => (a.dueAt || Infinity) - (b.dueAt || Infinity));
    if (tab === 'overdue') return list.filter((x) => x.dueAt && x.dueAt < today).sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
    return list.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority] || (a.dueAt || Infinity) - (b.dueAt || Infinity));
  }, [tasks, tab, today]);

  const openEdit = (task: Task) => {
    setEditing(task);
    setDraftTitle(task.title);
    setDraftDue(task.dueAt ? toLocalInput(task.dueAt) : '');
    setDraftPriority(task.priority);
    setDraftReminder(task.reminder);
  };

  const saveEdit = () => {
    if (!editing) return;
    updateTask(editing.id, {
      title: draftTitle.trim() || editing.title,
      dueAt: draftDue ? fromLocalInput(draftDue) : null,
      priority: draftPriority,
      reminder: draftReminder && !!draftDue,
    });
    if (draftReminder && draftDue && permGranted === false) ensurePermission();
    toast(t('save'), 'success');
    setEditing(null);
  };

  const ensurePermission = async () => {
    const ok = await ensureNotification();
    setPermGranted(ok);
    if (!ok) toast(t('reminderDenied'), 'error');
    else toast(t('notificationsEnabled'), 'success');
  };

  const addQuick = () => {
    const title = quickAdd.trim();
    if (!title) return;
    createTask({ title });
    setQuickAdd('');
    toast(t('taskDone') === 'Done' ? t('add') : t('add'), 'success');
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }}>{t('tasksTitle')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{tasks.filter((x) => !x.done).length} {t('allTasks')} · {tasks.filter((x) => x.done).length} {t('completed')}</Text>
        </View>
        {permGranted === false ? (
          <IconBtn icon="notifications" size={19} color={theme.warning} onPress={ensurePermission} />
        ) : (
          <IconBtn icon="notifications" size={19} onPress={ensurePermission} />
        )}
      </View>

      <View style={{ paddingHorizontal: space.lg, marginBottom: 10 }}>
        <Field value={quickAdd} onChangeText={setQuickAdd} placeholder={t('addTaskPlaceholder')} icon="add" returnKeyType="done" onSubmitEditing={addQuick} />
      </View>

      <Segmented
        value={tab}
        onChange={setTab}
        style={{ paddingHorizontal: space.lg, marginBottom: 12 }}
        options={[
          { value: 'all' as const, label: t('allTasks'), icon: 'list' },
          { value: 'upcoming' as const, label: t('upcoming'), icon: 'calendar' },
          { value: 'overdue' as const, label: t('overdue'), icon: 'alert-circle' },
          { value: 'completed' as const, label: t('completed'), icon: 'checkmark-circle' },
        ]}
      />

      {filtered.length ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, gap: 8, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          {filtered.map((task) => {
            const overdue = !task.done && task.dueAt && task.dueAt < today;
            const note = task.noteId ? data.notes[task.noteId] : undefined;
            return (
              <Press key={task.id} onPress={() => openEdit(task)} scale={0.99}>
                <View style={{
                  backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1,
                  borderColor: overdue ? theme.warning : theme.border, padding: space.md, gap: 8,
                }}>
                  <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 }}>
                    <Press onPress={() => { toggleTask(task.id); }} scale={0.85}>
                      <View style={{
                        width: 22, height: 22, borderRadius: 7, borderWidth: 2,
                        borderColor: task.done ? theme.success : theme.borderStrong,
                        backgroundColor: task.done ? theme.success : 'transparent',
                        alignItems: 'center', justifyContent: 'center',
                      }}>
                        {task.done ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                      </View>
                    </Press>
                    <Text style={{
                      flex: 1, color: task.done ? theme.text3 : theme.text, fontSize: 15, fontWeight: '600',
                      textDecorationLine: task.done ? 'line-through' : 'none',
                      textAlign: isRTL ? 'right' : 'left',
                    }} numberOfLines={2}>{task.title}</Text>
                    <View style={{ backgroundColor: priorityBg(task.priority, theme), borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 }}>
                      <Text style={{ color: priorityColor(task.priority, theme), fontSize: 10.5, fontWeight: '700' }}>{t(task.priority)}</Text>
                    </View>
                  </View>
                  {(task.dueAt || note || task.reminder) ? (
                    <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {task.dueAt ? (
                        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}>
                          <Ionicons name="calendar" size={12} color={overdue ? theme.warning : theme.text3} />
                          <Text style={{ color: overdue ? theme.warning : theme.text3, fontSize: 11.5, fontWeight: overdue ? '700' : '500' }}>{dueLabel(task.dueAt, lang, t)}</Text>
                        </View>
                      ) : null}
                      {task.reminder ? (
                        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}>
                          <Ionicons name="notifications" size={12} color={theme.text3} />
                        </View>
                      ) : null}
                      {note ? (
                        <Press onPress={() => navigation.navigate('Editor', { noteId: note.id })} scale={0.95}>
                          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 4, backgroundColor: theme.cardAlt, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 }}>
                            <Ionicons name="document-text" size={11} color={theme.text3} />
                            <Text style={{ color: theme.text3, fontSize: 11 }} numberOfLines={1}>{note.title || t('untitled')}</Text>
                          </View>
                        </Press>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </Press>
            );
          })}
        </ScrollView>
      ) : (
        <EmptyState icon="checkbox" title={t('noTasks')} subtitle={t('noTasksSub')} />
      )}

      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={t('edit')}>
        <View style={{ gap: 12 }}>
          <Field label={t('taskTitle')} value={draftTitle} onChangeText={setDraftTitle} placeholder={t('taskTitle')} />
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600', marginBottom: 6, textAlign: isRTL ? 'right' : 'left' }}>{t('setDateTime')}</Text>
            <inputDateTime value={draftDue} onChange={setDraftDue} theme={theme} />
          </View>
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600', marginBottom: 6, textAlign: isRTL ? 'right' : 'left' }}>{t('priority')}</Text>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 8 }}>
              {PRIORITIES.map((p) => (
                <Chip key={p} label={t(p)} active={draftPriority === p} onPress={() => setDraftPriority(p)} style={{ flex: 1, alignItems: 'center' }} />
              ))}
            </View>
          </View>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="notifications" size={16} color={theme.text2} />
              <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '600' }}>{t('reminderOn')}</Text>
            </View>
            <Press onPress={() => setDraftReminder(!draftReminder)} scale={0.9}>
              <View style={{
                width: 50, height: 29, borderRadius: 15, padding: 2,
                backgroundColor: draftReminder ? theme.success : theme.cardAlt,
                flexDirection: isRTL ? 'row-reverse' : 'row', justifyContent: draftReminder ? 'flex-end' : 'flex-start',
              }}>
                <View style={{ width: 25, height: 25, borderRadius: 13, backgroundColor: '#fff', ...(!theme.isDark ? { shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } } : {}) }} />
              </View>
            </Press>
          </View>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10, paddingTop: 6 }}>
            <Btn label={t('save')} icon="checkmark" onPress={saveEdit} block />
            <Btn label={t('delete')} variant="danger" icon="trash" onPress={() => { if (editing) { deleteTask(editing.id); setEditing(null); } }} block />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

function priorityColor(p: Priority, theme: any) {
  if (p === 'high') return theme.danger;
  if (p === 'medium') return theme.warning;
  return theme.text2;
}
function priorityBg(p: Priority, theme: any) {
  if (p === 'high') return theme.dangerSoft;
  if (p === 'medium') return theme.warningSoft;
  return theme.cardAlt;
}

function toLocalInput(ts: number): string {
  const d = new Date(ts - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}
function fromLocalInput(v: string): number {
  return new Date(v).getTime();
}

function inputDateTime({ value, onChange, theme }: { value: string; onChange: (v: string) => void; theme: any }) {
  const RN = require('react-native');
  const isWeb = RN.Platform.OS === 'web';
  if (isWeb) {
    const el = document.createElement('input');
    return (
      <View style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12, height: 48, justifyContent: 'center', paddingHorizontal: 12 }}>
        <RN.TextInput
          value={value}
          onChangeText={onChange}
          placeholder="YYYY-MM-DD HH:MM"
          placeholderTextColor={theme.text3}
          style={{ color: theme.text, fontSize: 15, paddingVertical: 0 }}
        />
      </View>
    );
  }
  return (
    <RN.TextInput
      value={value}
      onChangeText={onChange}
      placeholder="2026-01-01 14:30"
      placeholderTextColor={theme.text3}
      style={{
        backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12,
        height: 48, paddingHorizontal: 12, color: theme.text, fontSize: 15,
      }}
    />
  );
}
