import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

function normalizeTag(tag: string) {
  return tag.trim().toLowerCase().replace(/_/g, '-');
}

function primaryLanguage(tag: string) {
  return normalizeTag(tag).split('-')[0] || 'en';
}

export function resolveSpeechLocale(locale: string) {
  const normalized = normalizeTag(locale);
  const primary = primaryLanguage(normalized);
  if (primary === 'hi') return 'hi-IN';
  if (primary === 'bn') return 'bn-IN';
  if (primary === 'en') return 'en-US';
  return normalized || 'en-US';
}

function pickVoice(voices: Speech.Voice[], targetLocale: string) {
  const target = normalizeTag(targetLocale);
  const primary = primaryLanguage(target);
  const sameLanguage = voices.filter((voice) => primaryLanguage(voice.language) === primary);
  if (!sameLanguage.length) return undefined;
  return (
    sameLanguage.find((voice) => normalizeTag(voice.language) === target)
    ?? sameLanguage.find((voice) => normalizeTag(voice.language).startsWith(`${target}-`))
    ?? sameLanguage.find((voice) => normalizeTag(voice.language) === primary)
    ?? sameLanguage.find((voice) => voice.quality === Speech.VoiceQuality.Enhanced)
    ?? sameLanguage[0]
  );
}

export async function speakInLocale(text: string, locale: string, options: Speech.SpeechOptions = {}) {
  const targetLocale = resolveSpeechLocale(locale);
  let voice: Speech.Voice | undefined;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    voice = pickVoice(voices, targetLocale);
  } catch {
    // Fall back to the language code if the voice list is unavailable.
  }
  const language = Platform.OS === 'android' ? primaryLanguage(targetLocale) : targetLocale;
  Speech.speak(text, {
    ...options,
    language,
    ...(voice ? { voice: voice.identifier } : {}),
  });
}
