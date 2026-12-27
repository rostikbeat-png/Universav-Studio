# Universal Studio 0.13 — Project Home

- Startup in both server and offline builds lands on a dedicated, bilingual home. Saved projects are listed, never auto-loaded. No transport, timeline, editor, or CoProducer is mounted there. No project row is created by startup.
- New project explicitly creates a fresh blank session with a distinct ID and available default name. Current edits are flushed before a hosted session is replaced; failure leaves the existing session and recovery controls available. No presets or music templates have been added.
- Home from editor stops playback and keeps the editor session available via Return to editor. Saved projects can be opened individually, previewed, renamed and deleted (server), and the list can be searched. Account and credits, engine status, current project export and snapshots are collapsed away from the main launcher.
- Home imports do not silently append audio to the previous track. Offline saves retain a memory snapshot and expose a JSON recovery button if storage failed, with a browser unload warning for unfinished writes.
- UI checks use isolated Chrome profile and temporary SQLite databases, no user databases, API keys, or outgoing inference calls.

Regression coverage: hosted home/new/resume/switch/reload/no hidden transport and autosave preservation; independent offline startup and reload; 320/390/1440 home widths and six studio widths; original provider/OAuth/project/online library/DSP tests retained.
