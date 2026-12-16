import { Platform } from 'react-native';

type AudioModule = typeof import('expo-audio');
type AudioPlayer = import('expo-audio').AudioPlayer;

let loopPlayer: AudioPlayer | null = null;
let loopActive = false;
let loopSeq = 0;
let webLoopTimer: ReturnType<typeof setInterval> | null = null;
let webAudioCtx: AudioContext | null = null;
let webUnlockBound = false;

function getAudioModule(): AudioModule | null {
  if (process.env.JEST_WORKER_ID) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-audio') as AudioModule;
  } catch {
    return null;
  }
}

function getWebAudioContext(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const globalAny = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = globalAny.AudioContext ?? globalAny.webkitAudioContext;
  if (!Ctor) return null;
  if (!webAudioCtx) {
    webAudioCtx = new Ctor();
  }
  if (!webUnlockBound) {
    webUnlockBound = true;
    const unlock = () => {
      if (webAudioCtx && webAudioCtx.state === 'suspended') {
        void webAudioCtx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }
  if (webAudioCtx.state === 'suspended') {
    void webAudioCtx.resume().catch(() => {});
  }
  return webAudioCtx;
}

function playWebNotes(notes: Array<{ freq: number; delay: number; duration: number; volume: number }>) {
  const ctx = getWebAudioContext();
  if (!ctx) return;
  try {
    const base = ctx.currentTime + 0.02;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, base + note.delay);
      gain.gain.setValueAtTime(0.001, base + note.delay);
      gain.gain.linearRampToValueAtTime(note.volume, base + note.delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, base + note.delay + note.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(base + note.delay);
      osc.stop(base + note.delay + note.duration + 0.03);
    }
  } catch {
    /* Web Audio autoplay/hardware guard */
  }
}

async function playOneShotNativeAsset(asset: number, volume = 1) {
  const audio = getAudioModule();
  if (!audio) return;
  try {
    await audio.setAudioModeAsync({ playsInSilentMode: true });
  } catch {
    /* Safe guard when audio session fails */
  }
  let player: AudioPlayer | null = null;
  try {
    player = audio.createAudioPlayer(asset);
    player.muted = false;
    player.volume = volume;
    player.loop = false;
    player.play();
    setTimeout(() => {
      try {
        player?.remove();
      } catch {
        /* already released */
      }
    }, 3000);
  } catch {
    try {
      player?.remove();
    } catch {
      /* ignore */
    }
  }
}

export async function playMessageSound(): Promise<void> {
  if (process.env.JEST_WORKER_ID) return;
  if (Platform.OS === 'web') {
    playWebNotes([
      { freq: 1046.5, delay: 0, duration: 0.18, volume: 0.22 },
      { freq: 1318.51, delay: 0.16, duration: 0.3, volume: 0.25 },
    ]);
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const asset = require('../../../assets/sounds/message_chime.wav') as number;
  await playOneShotNativeAsset(asset, 0.95);
}

export async function playAlertSound(urgent = false): Promise<void> {
  if (process.env.JEST_WORKER_ID) return;
  if (Platform.OS === 'web') {
    const pattern = urgent
      ? [
          { freq: 880, delay: 0, duration: 0.2, volume: 0.35 },
          { freq: 739.99, delay: 0.24, duration: 0.2, volume: 0.32 },
          { freq: 880, delay: 0.48, duration: 0.25, volume: 0.38 },
          { freq: 880, delay: 0.85, duration: 0.25, volume: 0.38 },
        ]
      : [
          { freq: 783.99, delay: 0, duration: 0.22, volume: 0.28 },
          { freq: 659.25, delay: 0.26, duration: 0.3, volume: 0.28 },
        ];
    playWebNotes(pattern);
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const asset = require('../../../assets/sounds/alert_tone.wav') as number;
  await playOneShotNativeAsset(asset, urgent ? 1 : 0.9);
  if (urgent) {
    setTimeout(() => {
      void playOneShotNativeAsset(asset, 1);
    }, 1200);
  }
}

export async function startReminderLoopSound(): Promise<void> {
  if (process.env.JEST_WORKER_ID || loopActive) return;
  const currentSeq = ++loopSeq;

  if (Platform.OS === 'web') {
    loopActive = true;
    const playBell = () =>
      playWebNotes([
        { freq: 659.25, delay: 0, duration: 0.25, volume: 0.3 },
        { freq: 783.99, delay: 0.22, duration: 0.28, volume: 0.32 },
        { freq: 987.77, delay: 0.46, duration: 0.45, volume: 0.34 },
      ]);
    playBell();
    if (!webLoopTimer) {
      webLoopTimer = setInterval(playBell, 2400);
    }
    return;
  }

  const audio = getAudioModule();
  if (!audio) return;

  try {
    await audio.setAudioModeAsync({ playsInSilentMode: true });
  } catch {
    /* Safe guard on unsupported environments */
  }
  if (currentSeq !== loopSeq) return;

  try {
    if (!loopPlayer) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const chimeAsset = require('../../../assets/sounds/reminder_chime.wav') as number;
      loopPlayer = audio.createAudioPlayer(chimeAsset);
    }
    if (currentSeq !== loopSeq) return;
    loopPlayer.muted = false;
    loopPlayer.volume = 1;
    loopPlayer.loop = true;
    loopPlayer.play();
    loopActive = currentSeq === loopSeq;
  } catch {
    loopActive = false;
  }
}

export function stopReminderLoopSound(): void {
  loopSeq += 1;
  loopActive = false;
  if (webLoopTimer) {
    clearInterval(webLoopTimer);
    webLoopTimer = null;
  }
  try {
    if (loopPlayer) {
      loopPlayer.muted = true;
      loopPlayer.volume = 0;
      loopPlayer.loop = false;
      loopPlayer.pause();
      loopPlayer.seekTo(0).catch(() => {});
      loopPlayer.remove();
      loopPlayer = null;
    }
  } catch {
    loopPlayer = null;
  }
}
