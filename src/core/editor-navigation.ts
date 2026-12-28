export type PanelLayout = 'both' | 'top' | 'bottom';

export type EditorNavigationState = {
  tab: string;
  pane: string;
  bar: number;
  scope: string;
  panelState: PanelLayout;
};

export function createEditorNavigation(initial: Partial<EditorNavigationState> = {}) {
  const state: EditorNavigationState = {
    tab: initial.tab ?? 'studio',
    pane: initial.pane ?? 'notes',
    bar: initial.bar ?? 0,
    scope: initial.scope ?? 'all',
    panelState: initial.panelState ?? 'both',
  };

  return {
    get tab() { return state.tab; },
    set tab(value: string) { state.tab = value; },
    get pane() { return state.pane; },
    set pane(value: string) { state.pane = value; },
    get bar() { return state.bar; },
    set bar(value: number) { state.bar = value; },
    get scope() { return state.scope; },
    set scope(value: string) { state.scope = value; },
    get panelState() { return state.panelState; },
    set panelState(value: PanelLayout) { state.panelState = value; },
    update(next: Partial<EditorNavigationState>) {
      if (next.tab !== undefined) state.tab = next.tab;
      if (next.pane !== undefined) state.pane = next.pane;
      if (next.bar !== undefined) state.bar = next.bar;
      if (next.scope !== undefined) state.scope = next.scope;
      if (next.panelState !== undefined) state.panelState = next.panelState;
    },
  };
}
