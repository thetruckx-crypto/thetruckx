const SOUND_ENABLED_KEY = 'thetruckx_admin_sound_enabled';
const NOTIFICATION_AUDIO_URL = '/sounds/notification.mp3';

let sharedAudio: HTMLAudioElement | null = null;

export function isAdminSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_ENABLED_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setAdminSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function playWebAudioFallbackChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.exponentialRampToValueAtTime(1174.66, now + 0.12);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.36);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore Web Audio errors
  }
}

/**
 * Plays the admin notification alert chime when new notifications or messages arrive.
 * Uses the bundled /sounds/notification.mp3 with a Web Audio API chime fallback.
 */
export function playAdminNotificationSound(force = false): void {
  if (!force && !isAdminSoundEnabled()) return;

  try {
    if (!sharedAudio) {
      sharedAudio = new Audio(NOTIFICATION_AUDIO_URL);
      sharedAudio.preload = 'auto';
      sharedAudio.volume = 0.85;
    }
    sharedAudio.currentTime = 0;
    const playPromise = sharedAudio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        playWebAudioFallbackChime();
      });
    }
  } catch {
    playWebAudioFallbackChime();
  }
}
