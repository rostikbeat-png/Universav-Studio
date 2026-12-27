# Legacy executable inventory

The launch and configuration scripts below live in [`../legacy/`](../legacy/). They are legacy/device-specific entry points and are not the primary maintained workflow.

| File | Purpose |
| --- | --- |
| `Start.cmd` | Opens the bundled offline Studio HTML. |
| `Start-Local.cmd` | Starts the local Node server and opens it. |
| `Start-VST3.cmd` | Prepares the optional local VST3 Python environment and starts the local server. |
| `Start-Free-Local.cmd` | PowerShell wrapper for the generic free-local AI server. |
| `Start-Free-Local.ps1` | Loads free provider keys and starts the local server. |
| `Start-Google.cmd` | Wrapper for the device-specific Google/free-engine launcher. |
| `Start-Google-Free.ps1` | Device-specific Google OAuth, canonical database and free-engine launcher. |
| `Configure-Free-Engines.cmd` | Wrapper for interactive free-engine key setup. |
| `Configure-Free-Engines.ps1` | Interactively stores DPAPI-encrypted provider keys. |
| `Load-Free-Keys.ps1` | Loads stored provider keys into the Studio process environment. |

## Context notes

- `Start-Google-Free.ps1` is machine/device-specific and may contain fixed local paths or OAuth/database assumptions.
- Key setup/loading scripts handle credentials locally; never duplicate plaintext keys into AI context or documentation.
- Relative launcher paths have been updated for the `legacy/` location to resolve project resources from the repository root.
