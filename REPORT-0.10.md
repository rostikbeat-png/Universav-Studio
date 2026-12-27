# Universal Studio 0.10 — CoProducer studio tools

This is a continuation of Universal Studio 0.9. It preserves the arrangement-first workspace, English/Ukrainian interface, Google account integration, project JSON compatibility, the local/online CC0 sample library and creation-first workflow. No gallery templates or startup music. The local browser, not the server, edits musical content.

## New working functions
- Original track planning, or one original drums, bass, chords, lead, atmosphere or percussion part into a new lane or a compatible unlocked empty range. Existing material is never overwritten. The local musical engine follows project tempo/key; imported harmonic material is not reconstructed.
- Local bilingual commands and a structured tool chooser: tempo, key, swing; track addition; clip move, copy and split; time quantization, transpose, velocity, humanizing and octave variations of existing notes; mixer gain/pan/mute/solo; built-in effects; master gain/rack and section gain automation.
- Immutable previews, explicit approval, one normal editor Undo, lock and stale snapshot checks, one-use plans. Audio/MIDI source preservation and bounds/collision checks.
- Audio analysis of imported audio clip, track, section or rendered mix: measured duration, sample peak/RMS, near-full-scale counts, conservative tempo, key/chord/pitch/timbre estimates and MIDI statistics. Whole-scope render limited to 90 seconds; section render does not include tails from previous sections. Output sample peak is not true peak or LUFS. The existing mix QC in export estimates integrated loudness at 48 kHz.
- Mono/dual-mono pitch-to-MIDI conversion up to 30 seconds; original audio preserved, review approximate pitches/onsets before approval. Reject uncertain/polyphonic input.
- Mathematical stereo mid/side extraction into two muted new audio lanes, explicit preview, cancellation and undo; this is not neural vocal or instrument separation.
- Existing licensed sample browsing, manual import, microphone recording, and mix/track/stem export callable from Studio tools. WAV output supports 48 kHz stereo 16/24-bit PCM or 32-bit IEEE float, default 24 bit. MIDI, project JSON and WAV stem ZIP retained. Stem rendering includes individual master effects and does not guarantee additive reconstruction.
- Optional GPT structured action planner via dedicated OpenAI API, owner Google session, enabled models, explicit paid consent and studio quota. Sends prompt and bounded numeric metadata, never raw notes/audio/track names/files. Validated server plan and stale-token approval, validated local transactional application. **Real GPT API disabled by default; no real API call or payment performed.** Local commands are not GPT.

## How to start
Unpacked generic release: Start-Local.cmd starts the loopback server and a new local database; Start.cmd opens offline. On this installed PC, use the separate preconfigured local launcher to preserve existing Google and the canonical database. Never distribute credentials or database. Open CoProducer → Studio tools (Інструменти). Choose a form or a command (e.g. tempo 128; 3 gain 75); prepare preview, inspect and apply. The model selector is only active when the owner has explicitly configured authorized API access.

## Verification
- Node and Python build parity, syntax checks, source modules separated from bundled sound pack.
- Server: ai.mjs, provider.mjs, ollama.mjs, openai.mjs, oauth.mjs, local.mjs, online-library.mjs, actions-api.mjs. Test-only databases and mocked external providers; no paid or actual AI requests.
- Local action tests: actual project model and commit/undo/redo, exact snapshot, lock, cancellation, forged and stale plans, collisions, effect/master/mixer/automation and constraints.
- Actual isolated Chrome tests: legacy authentication, Google/OIDC mocks, projects, editing, import, online catalog, CoProducer creation and studio controls, approval/reject/undo, role-specific composition stub, optional GPT mock consent/quota/token approval, WAV/ZIP export and browser decoding of 24/32-bit WAV, audio signal tools and waveform/synthetic tests, silent MediaRecorder, responsive layouts.
- Audio-only synthetic calibration: 440 Hz, 120 BPM pulses, clipping/silence, one chord classification, rejection of polyphonic pitch-to-MIDI, stereo midpoint reconstruction max deviation <0.0002. No protected music fetched or reconstructed. No real song generated in tests.
- Remaining limitations: no true neural vocal/instrument separation, polyphonic audio transcription, automatic professional mastering, or subjective musical quality validation. Real API credentials/billing not configured; private local site only.
