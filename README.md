# Scoped Folders

A VS Code extension that adds a "Scoped Folders" view to the Explorer, showing only the files and folders relevant to the feature you're currently working on — useful in large repositories (e.g. GitLab's Rails monorepo) where most of the tree is noise for any given task.

## Installation

This extension isn't published to the Marketplace. You can either install a built package into your normal VS Code, or run it from source for development.

### Install locally (.vsix)

```bash
npm install
npm run package
code --install-extension scoped-folders-0.0.1.vsix
```

Reload VS Code afterwards and it'll show up under "Scoped Folders" in your Extensions list, just like a Marketplace install.

### Run from source (for development)

1. Clone the repo and run `npm install`.
2. Open the folder in VS Code.
3. Press `F5` to launch an Extension Development Host with the extension loaded.

See [CLAUDE.md](CLAUDE.md) for toolchain notes (Node version, TypeScript config).

## How it works

1. Configure features and their folders/files in your workspace `settings.json`:

   ```json
   "scopedFolders.features": {
     "github-importer": [
       "app/services/github",
       "lib/import/github"
     ],
     "ci-pipelines": [
       "app/models/ci",
       "lib/gitlab/ci"
     ]
   }
   ```

   Paths are relative to the workspace root and can point to either folders or individual files.

2. Open the **Scoped Folders** section in the Explorer sidebar. Its title bar has three buttons:
   - **Switch Feature** (⇄) — quick-pick a feature to view, or add a new one.
   - **Refresh** — manually re-scan the current feature's folders.
   - **Edit settings.json** (⚙) — jump straight to the workspace settings file.

   The currently selected feature name is shown as the view's description, next to the title.

3. Entries that share a common path prefix are grouped, similar to VS Code's own "compact folders" behavior — e.g. `app/worker/bulk_imports` and `app/worker/github_import` render nested under a single `app/worker` node.

4. **Add to a feature**: right-click any file or folder in the normal Explorer tree and choose "Add to scoped folders list". It's added to whichever feature is currently selected (you'll be prompted to pick or create one if none is selected yet).

5. **Remove from a feature**: right-click a top-level entry inside the Scoped Folders view and choose "Remove from Current Feature".

The currently selected feature is remembered per-workspace (VS Code workspace state), while the feature-to-folder mapping itself lives in `settings.json` so it can be committed and shared with a team if desired.

## Development

Requires Node.js (this project pins `node@22.22.3` via [mise](https://mise.jdx.dev/), see `mise.toml`).

```bash
npm run compile   # one-off build
npm run watch     # rebuild on change
```
