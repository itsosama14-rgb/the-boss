import { isStandaloneApkRuntime } from '../lib/supabase';

const STARTUP_PERMISSION_KEY = 'manager_startup_permissions_requested_v1';

/**
 * Automatically checks and (on Android/Capacitor APK runtime) prompts for
 * camera and media/file access permissions on initial launch so barcode scanning
 * and receipt/CSV workflows work immediately without extra friction.
 */
export async function requestAppStartupPermissions(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (navigator.permissions?.query) {
      await navigator.permissions.query({ name: 'camera' as PermissionName }).catch(() => undefined);
    }

    if (!isStandaloneApkRuntime()) return;
    if (window.localStorage.getItem(STARTUP_PERMISSION_KEY) === '1') return;
    window.localStorage.setItem(STARTUP_PERMISSION_KEY, '1');

    if (navigator.mediaDevices?.getUserMedia) {
      const stream = await navigator.mediaDevices
        .getUserMedia({ video: { facingMode: 'environment' } })
        .catch(() => null);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    }
  } catch {
    // Never block app startup if permission APIs are unavailable
  }
}

/**
 * Plays a short crisp confirmation tone + haptic vibration on automatic barcode capture.
 */
export function playBarcodeSuccessFeedback(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(60);
    }
  } catch {
    // Ignore vibration errors
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1396.9, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 250);
  } catch {
    // Ignore audio policy restrictions cleanly
  }
}
