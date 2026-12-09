export type TabId = 'seo' | 'media' | 'studio' | 'chat' | 'audio' | 'history' | 'profile';

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  username: string;
  defaultLanguage: string;
  photoURL?: string;
  provider?: string;
  emailVerified?: boolean;
  createdAt: number;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SeoSections {
  titles: string[];
  description: string;
  hashtags: string[];
  keywords: string[];
  rawText: string;
}

export type HistoryType = 'seo' | 'media' | 'studio' | 'chat' | 'audio' | 'transcript' | 'image';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
  timestamp: number;
}

export interface HistoryItem {
  id: string;
  userId: string;
  type: HistoryType;
  title: string;
  subtitle: string;
  language?: string;
  createdAt: number;
  seo?: SeoSections;
  sources?: GroundingSource[];
  studioMarkdown?: string;
  chatMessages?: ChatMessage[];
  audioBase64?: string;
  audioMimeType?: string;
  audioVoice?: string;
  audioText?: string;
  transcriptText?: string;
  imageUrl?: string;
}

export interface LanguageOption {
  value: string;
  label: string;
  native: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { value: 'English', label: 'English', native: 'English' },
  { value: 'Hindi', label: 'Hindi', native: 'हिन्दी' },
  { value: 'Urdu', label: 'Urdu', native: 'اردو' },
  { value: 'Arabic', label: 'Arabic', native: 'العربية' },
  { value: 'Spanish', label: 'Spanish', native: 'Español' },
  { value: 'French', label: 'French', native: 'Français' },
  { value: 'German', label: 'German', native: 'Deutsch' },
  { value: 'Portuguese', label: 'Portuguese', native: 'Português' },
  { value: 'Indonesian', label: 'Indonesian', native: 'Bahasa Indonesia' },
  { value: 'Turkish', label: 'Turkish', native: 'Türkçe' },
  { value: 'Bengali', label: 'Bengali', native: 'বাংলা' },
  { value: 'Russian', label: 'Russian', native: 'Русский' },
  { value: 'Japanese', label: 'Japanese', native: '日本語' },
  { value: 'Korean', label: 'Korean', native: '한국어' },
  { value: 'Italian', label: 'Italian', native: 'Italiano' },
  { value: 'Dutch', label: 'Dutch', native: 'Nederlands' },
  { value: 'Vietnamese', label: 'Vietnamese', native: 'Tiếng Việt' },
  { value: 'Tagalog', label: 'Tagalog', native: 'Filipino' },
];

export const TTS_VOICES = [
  { id: 'Kore', label: 'Kore', tone: 'Clear & balanced female narrator' },
  { id: 'Puck', label: 'Puck', tone: 'Upbeat & energetic creator' },
  { id: 'Charon', label: 'Charon', tone: 'Deep & authoritative documentary' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Warm & cinematic storyteller' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Bright & conversational host' },
] as const;
