export {
  getRoseApiBasePath,
  getRoseTranscribeEndpoint,
} from "./endpoints";

export {
  cleanTextForSpeech,
  isSpeechSynthesisSupported,
  isSpeechRecognitionSupported,
  isMediaRecorderSupported,
  getBestFemaleVoice,
  speakText,
  stopSpeaking,
  createSpeechRecognition,
  transcribeAudioBlob,
  createFasterWhisperRecorder,
  createClientWhisperRecorder,
} from "./speechService";
export type {
  SpeakOptions,
  SpeechRecognitionController,
  SpeechRecognitionOptions,
  TranscribeAudioOptions,
  TranscribeAudioResult,
  FasterWhisperRecorderOptions,
  ClientWhisperRecorderOptions,
} from "./speechService";

export {
  createNewConversation,
  loadConversations,
  saveConversations,
  generateConversationTitle,
} from "./conversations";

export {
  getRoseUsage,
  checkAndIncrementRoseUsage,
  calculateRoseTurnCost,
  ROSE_PHOTO_USAGE_MULTIPLIER,
  ROSE_MAX_IMAGES_PER_MESSAGE,
  getRoleLimits,
  currentWeek,
  currentDay,
  roseDailyLimitGuest,
  roseWeeklyLimitGuest,
  roseDailyLimitUser,
  roseWeeklyLimitUser,
} from "./usage";

export {
  prepareImageAttachment,
  MAX_RAW_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  IMAGE_QUALITY,
} from "./image-attachment";
