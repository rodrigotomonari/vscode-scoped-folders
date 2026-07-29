# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

A VS Code extension ("Scoped Folders") that adds a tree view to the Explorer showing only the files/folders relevant to whichever "feature" the user has currently selected. The mapping of feature name → folder/file paths lives in the user's workspace `scopedFolders.features` setting; the extension itself just reads that config and renders it.

## Layout

- `src/extension.ts` — activation entry point: registers the tree view, all commands (`scopedFolders.switchFeature`, `.refresh`, `.addFolderToFeature`, `.removeFolder`, `.openSettings`), the view header (title/description/message), and per-feature file-system watchers.
- `src/scopedFoldersProvider.ts` — the `TreeDataProvider`. Builds a trie from the current feature's configured paths and compacts shared, unconfigured path segments into grouping nodes (mirrors VS Code's "compact folders"). Configured leaf nodes and any deeper filesystem entries are read live from disk via `vscode.workspace.fs`.
- `package.json` contributes: the `scopedFolders.features` configuration schema, the Explorer view (`scopedFoldersView`), commands, and menus (view title buttons, Explorer right-click, tree item right-click).

## Key design points to preserve

- **Settings are the source of truth.** The extension never invents its own storage format for feature→folder mappings — always read/write through `vscode.workspace.getConfiguration().update('scopedFolders.features', ..., vscode.ConfigurationTarget.Workspace)` so changes land in the workspace's `.vscode/settings.json`.
- **Current feature is not a setting.** It's stored in `context.workspaceState` (see `CURRENT_FEATURE_STATE_KEY` in `scopedFoldersProvider.ts`) since it's ephemeral per-workspace UI state, not shared config.
- **File watchers are scoped**, not global. `setWatchers` in `extension.ts` only watches the current feature's configured paths (pattern `{path,path/**}`), because this extension targets very large repositories (e.g. the GitLab Rails monorepo) where a workspace-wide watcher would be wasteful.
- **Root-level compaction (`compactTrieNode`) only applies to the top level** of the tree (the configured paths themselves). Once you descend into a configured folder, its contents render as a plain, unmodified filesystem listing.
- Only `contextValue == 'scopedFolders.rootFolder'` items (exact configured entries) get the "Remove from Current Feature" context menu — grouping nodes (`scopedFolders.virtualFolder`) and plain nested filesystem entries (`scopedFolders.folder` / `scopedFolders.file`) do not.
- `scopedFolders.addFolderToFeature` works on both files and folders (no `explorerResourceIsFolder` restriction in `package.json`'s `explorer/context` menu) — keep it that way.

## Toolchain

- Node is managed via [mise](https://mise.jdx.dev/) (`mise.toml` pins `node@22.22.3`). If `node`/`npm` aren't on `PATH` in a shell, run `eval "$(mise activate zsh)"` first.
- TypeScript is pinned to `^6.0.3`. Note: TS 6 stopped auto-including `@types/*` packages by default — `tsconfig.json` explicitly lists `"types": ["node", "vscode"]`; don't remove that or compilation breaks with `TS2591` errors.
- `npm run compile` / `npm run watch` build via `tsc`. There is no test suite yet.
- Debugging: F5 in VS Code launches an Extension Development Host (`.vscode/launch.json` + `tasks.json`, pre-launch task runs `npm: watch`).
- `npm run package` runs `vsce package` to build a `.vsix` for local install (this extension isn't published to the Marketplace). `.vscodeignore` keeps `src/`, `.vscode/`, `.claude/`, and other dev-only files out of the package — update it if new dev-only files/folders are added.

## Conventions

- No linter/formatter is configured — match existing style (2-space indent, semicolons, single quotes) by eye.
- Keep command titles and menu wording in `package.json` in sync with what the commands actually do — this file has already drifted once (`addFolderToFeature`'s title changed from "Add Folder to Current Feature" to "Add to scoped folders list" to reflect that it now accepts files too).
