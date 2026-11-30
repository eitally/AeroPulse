export type MeetReadyTextScale = 'standard' | 'large';

export const TEXT_SCALE_STORAGE_KEY = 'meetready_text_scale';

export function getSavedTextScale(): MeetReadyTextScale {
  if (typeof window === 'undefined') return 'standard';
  try {
    return window.localStorage.getItem(TEXT_SCALE_STORAGE_KEY) === 'large'
      ? 'large'
      : 'standard';
  } catch {
    return 'standard';
  }
}

export function applyTextScaleToDocument(scale: MeetReadyTextScale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('ap-text-large', scale === 'large');
}

export function setSavedTextScale(scale: MeetReadyTextScale): void {
  applyTextScaleToDocument(scale);
  if (typeof window === 'undefined') return;
  try {
    if (scale === 'large') {
      window.localStorage.setItem(TEXT_SCALE_STORAGE_KEY, 'large');
    } else {
      window.localStorage.removeItem(TEXT_SCALE_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

export function hydrateSavedTextScale(): MeetReadyTextScale {
  const scale = getSavedTextScale();
  applyTextScaleToDocument(scale);
  return scale;
}
