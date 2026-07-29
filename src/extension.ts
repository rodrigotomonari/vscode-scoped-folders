import * as vscode from 'vscode';
import { FeatureMap, ScopedFoldersProvider, ScopedItem, relativePathFor } from './scopedFoldersProvider';

const FEATURES_CONFIG_KEY = 'scopedFolders.features';
const NEW_FEATURE_PICK = '$(add) Add new feature…';

export function activate(context: vscode.ExtensionContext): void {
  const provider = new ScopedFoldersProvider(context);
  const treeView = vscode.window.createTreeView('scopedFoldersView', {
    treeDataProvider: provider,
    showCollapseAll: true
  });
  context.subscriptions.push(treeView);

  let watcherDisposables: vscode.Disposable[] = [];

  function updateHeaderAndWatchers(): void {
    const workspaceFolder = provider.getWorkspaceFolder();
    if (!workspaceFolder) {
      treeView.message = 'Open a folder to use Scoped Folders.';
      treeView.description = undefined;
      setWatchers([]);
      return;
    }

    const features = provider.getFeatures();
    if (Object.keys(features).length === 0) {
      treeView.message = 'No features configured yet. Use the gear icon above to add some to settings.json.';
      treeView.description = undefined;
      setWatchers([]);
      return;
    }

    const current = provider.getCurrentFeature();
    if (!current) {
      treeView.message = 'No feature selected. Click the switch icon above to pick one.';
      treeView.description = undefined;
      setWatchers([]);
      return;
    }

    treeView.message = undefined;
    treeView.description = current;
    setWatchers(provider.getCurrentFeatureFolders());
  }

  function setWatchers(folders: string[]): void {
    watcherDisposables.forEach((d) => d.dispose());
    watcherDisposables = [];

    const workspaceFolder = provider.getWorkspaceFolder();
    if (!workspaceFolder) {
      return;
    }

    for (const folder of folders) {
      const pattern = new vscode.RelativePattern(workspaceFolder, `{${folder},${folder}/**}`);
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      const onChange = () => provider.refresh();
      watcher.onDidCreate(onChange);
      watcher.onDidDelete(onChange);
      watcherDisposables.push(watcher);
    }
  }

  async function pickFeature(promptTitle: string): Promise<string | undefined> {
    const features = provider.getFeatures();
    const names = Object.keys(features);
    const picked = await vscode.window.showQuickPick([...names, NEW_FEATURE_PICK], {
      title: promptTitle,
      placeHolder: names.length ? 'Select a feature' : 'No features yet — add one'
    });

    if (!picked) {
      return undefined;
    }

    if (picked !== NEW_FEATURE_PICK) {
      return picked;
    }

    const newName = await vscode.window.showInputBox({
      title: 'New feature name',
      placeHolder: 'e.g. github-importer',
      validateInput: (value) => (features[value] ? 'A feature with this name already exists' : undefined)
    });
    if (!newName) {
      return undefined;
    }

    const updated: FeatureMap = { ...features, [newName]: [] };
    await vscode.workspace
      .getConfiguration()
      .update(FEATURES_CONFIG_KEY, updated, vscode.ConfigurationTarget.Workspace);
    return newName;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('scopedFolders.switchFeature', async () => {
      const chosen = await pickFeature('Switch feature');
      if (chosen) {
        await provider.setCurrentFeature(chosen);
        updateHeaderAndWatchers();
      }
    }),

    vscode.commands.registerCommand('scopedFolders.refresh', () => {
      provider.refresh();
      updateHeaderAndWatchers();
    }),

    vscode.commands.registerCommand('scopedFolders.openSettings', () => {
      vscode.commands.executeCommand('workbench.action.openWorkspaceSettingsFile');
    }),

    vscode.commands.registerCommand('scopedFolders.addFolderToFeature', async (uri: vscode.Uri | undefined) => {
      if (!uri) {
        return;
      }

      let feature = provider.getCurrentFeature();
      if (!feature) {
        feature = await pickFeature('Pick the feature to add this folder to');
        if (!feature) {
          return;
        }
        await provider.setCurrentFeature(feature);
      }

      const relPath = relativePathFor(uri);
      const features = provider.getFeatures();
      const existing = features[feature] ?? [];
      if (existing.includes(relPath)) {
        vscode.window.showInformationMessage(`"${relPath}" is already in "${feature}".`);
        return;
      }

      const updated: FeatureMap = { ...features, [feature]: [...existing, relPath] };
      await vscode.workspace
        .getConfiguration()
        .update(FEATURES_CONFIG_KEY, updated, vscode.ConfigurationTarget.Workspace);

      vscode.window.showInformationMessage(`Added "${relPath}" to "${feature}".`);
    }),

    vscode.commands.registerCommand('scopedFolders.removeFolder', async (item: ScopedItem | undefined) => {
      const feature = provider.getCurrentFeature();
      if (!item?.relPath || !feature) {
        return;
      }

      const features = provider.getFeatures();
      const existing = features[feature] ?? [];
      const updated: FeatureMap = { ...features, [feature]: existing.filter((f) => f !== item.relPath) };
      await vscode.workspace
        .getConfiguration()
        .update(FEATURES_CONFIG_KEY, updated, vscode.ConfigurationTarget.Workspace);
    }),

    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(FEATURES_CONFIG_KEY)) {
        provider.refresh();
        updateHeaderAndWatchers();
      }
    }),

    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      provider.refresh();
      updateHeaderAndWatchers();
    })
  );

  updateHeaderAndWatchers();
}

export function deactivate(): void {}
