import * as Notifications from 'expo-notifications';

export type ReminderTask = { id: string; title: string; course?: string | null; reminder_at?: string | null; done: boolean };
export type ReminderClass = { id: string; title: string; day: string; start_time: string; location?: string | null; reminder_minutes_before?: number | null };

const DAY_NUMBERS: Record<string, number> = { Sunday: 1, Monday: 2, Tuesday: 3, Wednesday: 4, Thursday: 5, Friday: 6, Saturday: 7 };

export async function ensureReminderPermission() {
  if (process.env.EXPO_OS === 'android') {
    await Notifications.setNotificationChannelAsync('study-reminders-v2', {
      name: 'Study reminders', importance: Notifications.AndroidImportance.HIGH, sound: 'default', vibrationPattern: [0, 250, 150, 250], lightColor: '#0f766e',
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted || requested.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

async function cancelEntityReminders(entityType: 'task' | 'class', entityId: string) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((item) => item.content.data?.entityType === entityType && item.content.data?.entityId === entityId).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}

export async function scheduleTaskReminder(task: ReminderTask) {
  await cancelEntityReminders('task', task.id);
  if (task.done || !task.reminder_at) return;
  const date = new Date(task.reminder_at);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return;
  if (!(await ensureReminderPermission())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: task.course ? `Assignment · ${task.course}` : 'Assignment reminder', body: `“${task.title}” is due.`, data: { entityType: 'task', entityId: task.id }, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(process.env.EXPO_OS === 'android' ? { channelId: 'study-reminders-v2' } : {}) },
  });
}

export async function scheduleClassReminder(event: ReminderClass) {
  await cancelEntityReminders('class', event.id);
  if (event.reminder_minutes_before == null) return;
  if (!(await ensureReminderPermission())) return;
  const [hourText, minuteText] = event.start_time.split(':');
  const startMinutes = Number(hourText) * 60 + Number(minuteText);
  const reminderTotal = startMinutes - event.reminder_minutes_before;
  const dayOffset = Math.floor(reminderTotal / 1440);
  const minuteOfDay = ((reminderTotal % 1440) + 1440) % 1440;
  const weekday = ((DAY_NUMBERS[event.day] - 1 + dayOffset + 7) % 7) + 1;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Class coming up', body: `${event.title}${event.location ? ` · ${event.location}` : ''} starts in ${event.reminder_minutes_before} minutes.`, data: { entityType: 'class', entityId: event.id }, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday, hour: Math.floor(minuteOfDay / 60), minute: minuteOfDay % 60, ...(process.env.EXPO_OS === 'android' ? { channelId: 'study-reminders-v2' } : {}) },
  });
}

export async function cancelEntityReminder(entityType: 'task' | 'class', entityId: string) {
  await cancelEntityReminders(entityType, entityId);
}

export async function syncReminders(tasks: ReminderTask[], classes: ReminderClass[]) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const activeIds = new Set([
    ...tasks.filter((task) => !task.done && task.reminder_at && new Date(task.reminder_at).getTime() > Date.now()).map((task) => `task:${task.id}`),
    ...classes.filter((event) => event.reminder_minutes_before != null).map((event) => `class:${event.id}`),
  ]);
  await Promise.all(scheduled.filter((item) => {
    const type = item.content.data?.entityType;
    const id = item.content.data?.entityId;
    return (type === 'task' || type === 'class') && !activeIds.has(`${type}:${id}`);
  }).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  for (const task of tasks) await scheduleTaskReminder(task);
  for (const event of classes) await scheduleClassReminder(event);
}
