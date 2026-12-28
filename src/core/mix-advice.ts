// Plain advice from measured numbers. Every rule names its limit, the page shows both.
export interface SoundLevels {
  scope: 'clip' | 'track' | 'mix';
  // Null when the signal is silent or shorter than one loudness block (0.4 s).
  lufs: number | null;
  // Sample peak in dBFS. For a track or the mix it is taken before the output protection, which would hide an overload.
  peak: number | null;
  crest: number | null;
  low: number | null; mid: number | null; high: number | null;
  tempo: { bpm: number; confidence: number } | null;
  projectBpm: number;
}
type AdviceId = 'silent' | 'over' | 'low' | 'high' | 'dull' | 'squashed' | 'loud' | 'quiet' | 'tempo' | 'tight' | 'peakOk' | 'balanceOk' | 'short';
export interface MixAdvice { id: AdviceId; value: number; limit: number }

// The limits for low and high are the ones of masteringRule(). Its 4% for missing highs fits a gentle EQ,
// not a warning: ordinary songs of the studio have about 1%. -14 LUFS is the streaming target of the mastering.
export const adviceLimits = { peak: 0, headroom: -1, low: 78, high: 60, dull: 1, crest: 7, loud: -9, quiet: -20, stream: -14, sure: .75 };

export function mixAdvice(m: SoundLevels): MixAdvice[] {
  const limits = adviceLimits, problems: MixAdvice[] = [], calm: MixAdvice[] = [];
  if (m.peak === null) return [{ id: 'silent', value: 0, limit: 0 }];
  const add = (id: AdviceId, value: number, limit: number) => problems.push({ id, value, limit });
  if (m.peak > limits.peak) add('over', m.peak, limits.peak);
  if (m.low !== null && m.low > limits.low) add('low', m.low, limits.low);
  if (m.high !== null && m.high > limits.high) add('high', m.high, limits.high);
  if (m.scope === 'mix') {
    if (m.crest !== null && m.crest < limits.crest) add('squashed', m.crest, limits.crest);
    if (m.lufs !== null && m.lufs > limits.loud) add('loud', m.lufs, limits.loud);
    if (m.lufs !== null && m.lufs < limits.quiet) add('quiet', m.lufs, limits.quiet);
    if (m.high !== null && m.high < limits.dull) add('dull', m.high, limits.dull);
  }
  // Half and double tempo fit the grid too. A weak estimate gives no advice.
  if (m.scope === 'clip' && m.tempo && m.tempo.confidence >= limits.sure &&
      ![.5, 1, 2].some(k => Math.abs(m.tempo!.bpm / m.projectBpm / k - 1) < .03)) add('tempo', m.tempo.bpm, m.projectBpm);
  if (m.peak <= limits.peak && m.peak > limits.headroom) add('tight', m.peak, limits.headroom);
  if (m.lufs === null) calm.push({ id: 'short', value: .4, limit: .4 });
  if (m.peak <= limits.headroom) calm.push({ id: 'peakOk', value: m.peak, limit: limits.headroom });
  if (m.low !== null && !problems.some(a => ['low', 'high', 'dull'].includes(a.id))) calm.push({ id: 'balanceOk', value: m.low, limit: limits.low });
  return [...problems.slice(0, 3), ...calm.slice(0, Math.max(0, 2 - problems.length))];
}
