export enum SlideType {
  HOOK = 'HOOK',
  EXPLANATION = 'EXPLANATION',
  EXERCISE = 'EXERCISE',
  SUMMARY = 'SUMMARY'
}

export interface Slide {
  id: number;
  type: SlideType;
  title: string;
  content: string;
  waltObjectives?: string;
  vocabularyCorner?: string[];
  keyLearningPoints?: string[];
  isHandsOn?: boolean;
  methodology: string;
  textbookRef: string;
  speakerNotes: string;
  timeEstimate: string;
  illustrationUrl?: string;
  illustrationPrompt?: string;
}

export interface VisualTheme {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontFamily: 'serif' | 'sans';
  layoutStyle: 'modern' | 'classic' | 'minimal';
}

export interface GenerationStatus {
  step: string;
  progress: number;
  isComplete: boolean;
  error?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
