---
"toolfab": minor
---

Store personal toolfab state in a shared user directory across supported hosts.
Toolfab uses an absolute `XDG_CONFIG_HOME` first, then an absolute `APPDATA`
on Windows, and otherwise `~/.config`. It stores state in the `toolfab`
subdirectory and installs approved personal scripts under `use-only-toolfab-to-run/`.
Re-draft and approve personal tools from the previous location with `--user`.
