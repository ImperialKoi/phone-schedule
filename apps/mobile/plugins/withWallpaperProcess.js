// The animated wallpaper runs in its own process (":wallpaper", see
// modules/lockscreen-wallpaper). Android creates the Application class in every
// process, and Expo's loads React Native and starts every Expo module there.
// The wallpaper uses none of it, so this skips it: that memory would otherwise
// be held for as long as the wallpaper is set.
const { withMainApplication } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

const isWallpaperProcess =
  'if (android.os.Build.VERSION.SDK_INT >= 28 && getProcessName().endsWith(":wallpaper")) return';

/** Adds the early return after `super.<method>(…)`. Throws if Expo's template no longer has that line. */
function skip(contents, method, anchor) {
  return mergeContents({
    src: contents,
    newSrc: `    ${isWallpaperProcess}`,
    tag: `wallpaper-process-${method}`,
    anchor,
    offset: 1,
    comment: '//',
  }).contents;
}

module.exports = function withWallpaperProcess(config) {
  return withMainApplication(config, (c) => {
    if (c.modResults.language !== 'kt') throw new Error('withWallpaperProcess expects a Kotlin MainApplication');
    let contents = skip(c.modResults.contents, 'onCreate', /super\.onCreate\(\)/);
    contents = skip(contents, 'onConfigurationChanged', /super\.onConfigurationChanged\(newConfig\)/);
    c.modResults.contents = contents;
    return c;
  });
};
