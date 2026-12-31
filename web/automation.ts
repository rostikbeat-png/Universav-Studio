export type AutomationParam = 'vol' | 'pan' | `fx:${number}`;
export interface AutomationPoint { s: number; v: number }

// Positions are steps: 16 in a bar.
export interface AutomationView {
  points: readonly AutomationPoint[];
  total: number;
  min: number;
  max: number;
  // What the control holds without a curve.
  rest: number;
  name: string;
  owner: string;
  locked: boolean;
  snap: number;
  // Where the keyboard adds a point.
  cursor: number;
}

export interface AutomationActions {
  // `track` is -1 for the master, `fx:2` is the amount of the third effect of the rack. Null: no such control.
  automationView(track: number, param: AutomationParam): AutomationView | null;
  automationParams(track: number): { param: AutomationParam; name: string; used: boolean }[];
  automationText(track: number, param: AutomationParam, value: number): string;
  // Saves the whole curve as one step of undo. An empty list removes it.
  setAutomation(track: number, param: AutomationParam, points: readonly AutomationPoint[]): void;
  openAutomation(track: number, param?: AutomationParam): void;
  automationDialog(): { track: number; param: AutomationParam };
  chooseAutomation(param: AutomationParam): void;
}
