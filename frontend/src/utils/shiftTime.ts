export interface ShiftTimingConfig {
  collectionShift?: 'MORNING' | 'EVENING' | 'BOTH';
  morningShiftStart?: string;
  morningShiftEnd?: string;
  eveningShiftStart?: string;
  eveningShiftEnd?: string;
}

export const DEFAULT_SHIFT_TIMINGS = {
  morningShiftStart: '06:00',
  morningShiftEnd: '12:00',
  eveningShiftStart: '16:00',
  eveningShiftEnd: '21:00',
} as const;

export interface ResolvedShiftInfo {
  shift: 'MORNING' | 'EVENING';
  isWithinWindow: boolean;
  windowStart: string;
  windowEnd: string;
}

function parseMinutes(hhmm: string | undefined, fallback: string): number {
  const value = hhmm && /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : fallback;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function isMinutesInRange(nowMin: number, startMin: number, endMin: number): boolean {
  if (startMin <= endMin) {
    return nowMin >= startMin && nowMin <= endMin;
  }
  // Overnight wraparound (e.g. 20:00 to 04:00)
  return nowMin >= startMin || nowMin <= endMin;
}

export function formatTime12h(hhmm: string): string {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

export function resolveAutoShift(
  config: ShiftTimingConfig | null | undefined,
  now: Date = new Date()
): ResolvedShiftInfo {
  const mStartStr = config?.morningShiftStart || DEFAULT_SHIFT_TIMINGS.morningShiftStart;
  const mEndStr = config?.morningShiftEnd || DEFAULT_SHIFT_TIMINGS.morningShiftEnd;
  const eStartStr = config?.eveningShiftStart || DEFAULT_SHIFT_TIMINGS.eveningShiftStart;
  const eEndStr = config?.eveningShiftEnd || DEFAULT_SHIFT_TIMINGS.eveningShiftEnd;

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const mStart = parseMinutes(mStartStr, DEFAULT_SHIFT_TIMINGS.morningShiftStart);
  const mEnd = parseMinutes(mEndStr, DEFAULT_SHIFT_TIMINGS.morningShiftEnd);
  const eStart = parseMinutes(eStartStr, DEFAULT_SHIFT_TIMINGS.eveningShiftStart);
  const eEnd = parseMinutes(eEndStr, DEFAULT_SHIFT_TIMINGS.eveningShiftEnd);

  if (config?.collectionShift === 'MORNING') {
    return {
      shift: 'MORNING',
      isWithinWindow: isMinutesInRange(nowMin, mStart, mEnd),
      windowStart: mStartStr,
      windowEnd: mEndStr,
    };
  }

  if (config?.collectionShift === 'EVENING') {
    return {
      shift: 'EVENING',
      isWithinWindow: isMinutesInRange(nowMin, eStart, eEnd),
      windowStart: eStartStr,
      windowEnd: eEndStr,
    };
  }

  if (isMinutesInRange(nowMin, mStart, mEnd)) {
    return {
      shift: 'MORNING',
      isWithinWindow: true,
      windowStart: mStartStr,
      windowEnd: mEndStr,
    };
  }

  if (isMinutesInRange(nowMin, eStart, eEnd)) {
    return {
      shift: 'EVENING',
      isWithinWindow: true,
      windowStart: eStartStr,
      windowEnd: eEndStr,
    };
  }

  // Deterministic fallback when current time is outside both configured shift windows
  const fallbackShift: 'MORNING' | 'EVENING' =
    mStart <= eStart
      ? nowMin >= mStart && nowMin < eStart
        ? 'MORNING'
        : 'EVENING'
      : nowMin < 12 * 60
        ? 'MORNING'
        : 'EVENING';

  return {
    shift: fallbackShift,
    isWithinWindow: false,
    windowStart: fallbackShift === 'MORNING' ? mStartStr : eStartStr,
    windowEnd: fallbackShift === 'MORNING' ? mEndStr : eEndStr,
  };
}
