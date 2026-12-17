import { uiLocale } from "@/i18n";
// The server seeds these names in Chinese (nx_streak_power_up.power_up_name) and the console cannot edit them,
// so a seeded code with its seeded effect always shows the locale name.
const seededPowerUpNames: Record<string, readonly [effectType: string, copyKey: string]> = {
  ROYALTY_BOOST: ['ROUTE_BADGE', 'teamGrowthBadge'],
  STREAK_BADGE: ['ROUTE_BADGE', 'checkInStreakBadge'],
  STAKING_APY: ['ROUTE_BADGE', 'stakingActivityEntry'],
  GENESIS_ALLOWLIST: ['ROUTE_BADGE', 'genesisEligibilityEntry'],
  CHECKIN_BOOST: ['CHECKIN_MULTIPLIER', 'checkInBoost'],
};

export function powerUpNameText(code: string, effectType: string, publishedName: string, copy: Readonly<Record<string, string>>): string {
  const known = Object.prototype.hasOwnProperty.call(seededPowerUpNames, code) ? seededPowerUpNames[code] : undefined;
  // Another effect under a seeded code keeps its published name.
  return known?.[0] === effectType ? copy[known[1]] || publishedName : publishedName;
}

export function powerUpEffectText(effectType: string, rawValue: string | number, locale: string): string {
  // Unknown effects have no safe display interpretation; keep the published name.
  if (String(rawValue).trim() === '') return '';
  const value = Number(rawValue);
  if (!Number.isFinite(value) || value < 0) return '';
  if (effectType !== 'CHECKIN_MULTIPLIER') return '';
  const copy = ({ zh: '签到奖励 ×\u00A0{n}，断签后失效', en: 'Check-in reward ×\u00A0{n}, ends if your streak breaks', vi: 'Phần thưởng điểm danh ×\u00A0{n}, hết hiệu lực khi đứt chuỗi', id: 'Hadiah check-in ×\u00A0{n}, berakhir jika check-in beruntun terputus', ms: 'Ganjaran daftar masuk ×\u00A0{n}, tamat jika rentetan terputus', fil: 'Reward sa check-in ×\u00A0{n}, mawawala kapag naputol ang streak', ru: 'Награда за отметку ×\u00A0{n}, сгорает при прерывании серии', kk: 'Белгі сыйақысы ×\u00A0{n}, серия үзілсе, тоқтайды', uz: 'Belgilanish mukofoti ×\u00A0{n}, seriya uzilsa tugaydi' })[uiLocale(locale)];
  return copy.replace('{n}', String(value));
}
