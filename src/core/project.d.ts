// Section positions and lengths are measured in bars.
export interface Section {
  id: 'i' | 'v' | 'h' | 'd' | 'b' | 'f';
  start: number;
  bars: number;
  plain?: boolean;
  title?: string;
}

export type SectionTime = Readonly<Pick<Section, 'start' | 'bars'>>;
export type ProjectTime = Readonly<Pick<Project, 'bpm'> & { sections: readonly SectionTime[] }>;

// Start and duration use sixteenth notes. Audio trim offsets use seconds.
export interface Note {
  n: number;
  s: number;
  d: number;
  v: number;
  muted?: boolean;
  glide?: number;
  src?: string | null;
  from?: number;
  to?: number;
  shift?: number;
  rev?: boolean;
  sync?: boolean;
  fadeIn?: number;
  fadeOut?: number;
}

type Waveform = 'sine' | 'square' | 'triangle' | 'sawtooth';

export interface Track {
  kind: number;
  name: string;
  inst: 'synth' | 'fm' | 'drum' | 'sample' | 'audio';
  notes: Note[];
  takes: Note[];
  vol: number;
  pan: number;
  mute?: boolean;
  solo?: boolean;
  lock?: boolean;
  wave: Waveform;
  second: Waveform;
  cut?: number;
  detune?: number;
  attack?: number;
  release?: number;
  duck?: number;
  mix?: number;
  sample?: string | null;
  soundProfile?: 'trap-drums' | 'trap-808' | 'upright-multisample' | 'trap-pluck' | 'trap-pad' | 'trap-percussion';
  map: Record<string, string>;
  // Saved MIDI clips in bars. Files made before clips existed have none, see trackRegions().
  regions?: { start: number; bars: number }[];
  auto: Record<string, number>;
  // `smooth` selects the look-ahead limiter. A `limit` without it is the hard clip of older projects.
  // `auto` marks a card made by the automatic mix or the master: the next run replaces it.
  rack: { id: string; v: number; on: boolean; gains?: number[]; smooth?: boolean; auto?: boolean }[];
}

// Editable v2 document. Samples are referenced by ID in the editor.
export interface Project {
  v: 2;
  id: string;
  name: string;
  bpm: number;
  key: number;
  mode: 'major' | 'minor';
  swing: number;
  sections: Section[];
  tracks: Track[];
  master: {
    vol: number;
    pan?: number;
    cut?: number;
    rack: Track['rack'];
    processing?: {
      enabled: boolean;
      target: 'stream' | 'dynamic' | 'punch';
      low: number;
      mid: number;
      high: number;
      ratio: number;
      threshold: number;
      gain: number;
    };
  };
  seed: number;
  style: number;
  groove: number;
  variant: number;
  scheme: number;
  harm: number;
  form: number;
  kit: number;
  dna: number[];
  lyrics: Record<string, string>;
  log: string[];
  memo?: string;
}

// projectData() embeds referenced user samples for JSON export and server saves.
export interface ProjectFile extends Project {
  assets: {
    id: string;
    cat: string;
    name: string;
    n: number;
    bpm: number;
    audio: string;
  }[];
}
