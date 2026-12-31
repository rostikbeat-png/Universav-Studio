import type { EngineSummary } from './producer';

export type Role = 'owner' | 'editor' | 'listener';
export type HomeSection = 'mine' | 'shared' | 'trash';
export type ProjectAction = 'open' | 'preview' | 'copy' | 'json' | 'rename' | 'trash';
export type ExportKind = 'wav' | 'midi' | 'json';

interface Facts { key: string; meter: string; bpm: number; duration: string }

// `lanes`: one string of 128 marks for a track, 1 where the track sounds.
export interface ProjectCard extends Facts {
  id: string; name: string; tracks: number; updated: string; lanes: string[];
  current: boolean; unsaved: boolean; playing: boolean;
  shared: boolean; role: Role; ownerName: string; members: number;
}
export interface TemplateCard extends Facts {
  id: string; title: string; generated: boolean; playing: boolean; lanes: string[];
  bars: number; sections: { start: number; bars: number }[];
}
export interface TrashRow { id: string; name: string; removed: string; expires: string }
export interface Session { current: boolean; started: string; google: boolean; device: string }
export interface MixCheck { lufs: number; peak: number; clip: number; duration: number }
type Progress = (text: string, done: number, total: number) => void;

export interface HomeActions {
  authView(): { publicSite: boolean; register: boolean; outcome: string };
  authMode(register: boolean): void;
  // What to open after the sign-in: a dialog of the page, or nothing.
  signInFor(next?: 'new' | 'delete'): void;
  signIn(values: { email: string; password: string; name?: string }): Promise<void>;
  googleEnabled(): Promise<boolean>;
  googleSignIn(): Promise<string>;

  // null: the page works offline, there is no account.
  accountName(): string | null;
  openAccount(): void;
  // `fresh`: the user signed in some minutes ago, so an account without a password may be removed.
  accountView(): { name: string; email: string; tab: string; password: boolean; fresh: boolean; sessions: Session[] };
  accountLanguage(): void;
  renameUser(name: string): Promise<void>;
  endSessions(): Promise<void>;
  changePassword(old: string, password: string): Promise<void>;
  deleteAccount(email: string, password?: string): Promise<void>;
  // Downloads one ZIP and returns the number of projects in it.
  exportEverything(progress: (done: number, total: number) => void): Promise<number>;
  logout(): void;
  rescueProject(id: string, discard: boolean): void;
  creditsView(): {
    daily: number; remaining: number; reset: string; cost: number;
    shared: { remaining: number; limit: number; reset: string } | null;
    provider?: string; reason: string; disabled: boolean;
    engines: EngineSummary;
  };
  storageView(): { used: number; capacity: number; usedMB: string; capacityMB: string; count: number };
  analyzeArrangement(): void;

  homeView(): {
    hosted: boolean; section: HomeSection; search: string; sort: string; compact: boolean;
    mine: number; shared: number; hasEditor: boolean; rows: ProjectCard[];
    trash: TrashRow[]; trashState: 'loading' | 'ready' | 'error';
    listState: 'loading' | 'ready' | 'error'; pending: { id: string; name: string }[]; storage: string;
  };
  searchProjects(value: string): void;
  sortProjects(value: string): void;
  switchProjectView(): void;
  // The promises of the actions below never reject: a failure is shown to the user.
  showSection(section: HomeSection): Promise<void>;
  refreshProjects(): Promise<void>;
  projectAction(id: string, action: ProjectAction): Promise<void>;
  trashAction(id: string, purge: boolean): Promise<void>;
  renamingName(): string;
  saveProjectName(name: string): Promise<void>;
  newProject(): Promise<void>;
  showTemplates(): void;
  templatesView(): TemplateCard[];
  playTemplate(id: string): void;
  useTemplate(id: string): Promise<void>;
  returnToEditor(): void;
  openStems(): void;
  importFiles(): void;

  openShare(id?: string): Promise<void>;
  // `members` is null when only a copy can be given away: offline, not saved yet, or a project of somebody else.
  shareDialog(): {
    hosted: boolean; listed: boolean; id?: string; role?: Role; ownerName?: string;
    members: { name: string; email: string; role: Role }[] | null;
  };
  changeShare(op: 'invite' | 'role' | 'revoke', email: string, role?: Role): Promise<void>;
  leaveProject(id: string): Promise<void>;
  copyOpenProject(): Promise<void>;

  projectHistory(): { name: string; log: string; labels: string[] };
  saveProject(): void;
  snapshot(): void;
  duplicate(): void;
  restoreHistory(index: number): void;

  exportView(): { name: string; credits: string; tracks: { index: number; name: string; audio: boolean; empty: boolean }[] };
  // `alive` turns false when the dialog is closed: the result is dropped then.
  exportFiles(order: { kind: ExportKind; tracks: number[] | null; bits: number; name: string },
    progress: Progress, alive: () => boolean): Promise<MixCheck | null>;
  checkMix(progress: Progress, alive: () => boolean): Promise<MixCheck | null>;
  projectFile(): void;
  saveCredits(): void;
}
