// Isolated preview override. Never import this module from production src.
import { fixture as reviewFixture } from './design-review-fixture.mjs';

/**
 * If demoFixture already customizes the platform response, preserve that work:
 *   return withDemoShareChannels(data, state);
 * Otherwise call before demoFixture's fallback:
 *   const share = demoShareOverride(url, locale, state, request);
 *   if (share !== undefined) return share;
 *
 * Only GET /api/config/platform is handled. The launch preset uses the
 * initial platform settings, other presets keep their base and download data.
 * Copy and poster are local actions; system is filtered by actual client
 * support. No external-channel send or share-event receipt is simulated.
 * Empty data exercises recovery. HTTP error/latency injection belongs to the
 * preview server (include this GET in its error/loading route selection).
 */
export function demoShareOverride(url, locale, state, request) {
  if (url.pathname !== '/api/config/platform' || (request?.method?.() ?? 'GET') !== 'GET') return undefined;
  const platform = reviewFixture(url, locale, state, request);
  return withDemoShareChannels(platform, state);
}

export function withDemoShareChannels(platform, state) {
  const localChannels = [
    { key: 'copy', intentType: 'copy', enabled: true },
    { key: 'poster', intentType: 'poster', enabled: true },
    { key: 'system', intentType: 'system', enabled: true },
  ];
  if (state.launchPreview === true) {
    // 20261121_lc2_fin.sql seeds the channel order before a share URL or installer is published.
    const textTemplate = 'Join UVEL with my invitation: {link}';
    return {
      ...platform,
      share: {
        baseUrl: '',
        appDownload: { officialUrl: '', iosUrl: '', androidUrl: '', apkUrl: '', version: '',
          releaseNotes: { zh: '', en: '', vi: '' }, source: 'unavailable' },
        channels: [
          { key: 'zalo', intentType: 'scheme', textTemplate, androidPackage: 'com.zing.zalo', iosScheme: 'zalo://', enabled: true },
          { key: 'telegram', intentType: 'web', textTemplate, urlTemplate: 'https://t.me/share/url?url={link}&text={text}', enabled: true },
          { key: 'whatsapp', intentType: 'web', textTemplate, urlTemplate: 'https://wa.me/?text={text}', enabled: true },
          { key: 'messenger', intentType: 'scheme', textTemplate, androidPackage: 'com.facebook.orca', iosScheme: 'fb-messenger://', enabled: true },
          { key: 'sms', intentType: 'web', textTemplate, urlTemplate: 'sms:?body={text}', enabled: true },
          { key: 'x', intentType: 'web', textTemplate, urlTemplate: 'https://twitter.com/intent/tweet?text={text}', enabled: true },
          ...localChannels,
        ],
      },
    };
  }
  return { ...platform, share: { ...platform.share, channels: state.dataState === 'empty' ? [] : localChannels } };
}
