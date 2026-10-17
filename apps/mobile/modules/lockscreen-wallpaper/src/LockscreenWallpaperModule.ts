import { requireOptionalNativeModule } from 'expo';

export type WallpaperTarget = 'lock' | 'both' | 'home';

interface LockscreenWallpaperNative {
  /** Resolves true when the system accepted the image. */
  setWallpaper(uri: string, target: WallpaperTarget): Promise<boolean>;
  getScreenSize(): { width: number; height: number };
}

const native = requireOptionalNativeModule<LockscreenWallpaperNative>('LockscreenWallpaper');

function missing(): never {
  throw new Error('The lock-screen module is only in the Android development or preview build, not Expo Go.');
}

/** Android only. In Expo Go or on another platform every call throws. */
export const LockscreenWallpaper = {
  available: native !== null,
  setWallpaper: (uri: string, target: WallpaperTarget) => (native ? native.setWallpaper(uri, target) : missing()),
  getScreenSize: () => (native ? native.getScreenSize() : missing()),
};
