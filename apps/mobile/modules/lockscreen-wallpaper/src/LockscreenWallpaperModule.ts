import { requireOptionalNativeModule } from 'expo';

export type WallpaperTarget = 'lock' | 'both' | 'home';

export interface LiveStatus {
  /** The animated wallpaper is set on the home screen. */
  home: boolean;
  /** …and on the lock screen, which has no picture of its own over it. Some phones claim this and still don't show it. */
  lock: boolean;
  /** Why the last scene couldn't be drawn, if it couldn't. */
  error: string | null;
}

interface LockscreenWallpaperNative {
  /** Resolves true when the system accepted the image. */
  setWallpaper(uri: string, target: WallpaperTarget): Promise<boolean>;
  getScreenSize(): { width: number; height: number };
  /** Hands the animated wallpaper its scene and list, as `{ scene, list, listOnHome }`. It redraws by itself. */
  saveLive(json: string): Promise<void>;
  getLiveStatus(): LiveStatus;
  /** Opens Android's preview of the animated wallpaper, where the person turns it on. */
  openLivePreview(): Promise<void>;
  /** Removes the lock screen's own picture, so it shows the home screen's wallpaper. */
  clearLockPicture(): Promise<void>;
  /** Saves one frame of what `saveLive` was given as a JPEG. */
  renderStill(uri: string, width: number, height: number): Promise<void>;
}

const native = requireOptionalNativeModule<LockscreenWallpaperNative>('LockscreenWallpaper');

function missing(): never {
  throw new Error('The lock-screen module is only in the Android development or preview build, not Expo Go.');
}

/** Android only. In Expo Go or on another platform every call throws. */
export const LockscreenWallpaper = {
  available: native !== null,
  setWallpaper: (uri: string, target: WallpaperTarget) => (native ? native.setWallpaper(uri, target) : missing()),
  /** Upright, even when the background task runs during a landscape video or game. */
  getScreenSize: () => {
    if (!native) return missing();
    const { width, height } = native.getScreenSize();
    return { width: Math.min(width, height), height: Math.max(width, height) };
  },
  saveLive: (json: string) => (native ? native.saveLive(json) : missing()),
  getLiveStatus: (): LiveStatus => (native ? native.getLiveStatus() : { home: false, lock: false, error: null }),
  openLivePreview: () => (native ? native.openLivePreview() : missing()),
  clearLockPicture: () => (native ? native.clearLockPicture() : missing()),
  renderStill: (uri: string, width: number, height: number) => (native ? native.renderStill(uri, width, height) : missing()),
};
