import * as path from 'path';
import * as vscode from 'vscode';

const FEATURES_CONFIG_KEY = 'scopedFolders.features';
const CURRENT_FEATURE_STATE_KEY = 'scopedFolders.currentFeature';

export type FeatureMap = Record<string, string[]>;

export class ScopedItem extends vscode.TreeItem {
  /** Relative path (from the workspace root) of an entry that exists in settings.json. Undefined for virtual grouping nodes and plain filesystem children. */
  public relPath?: string;
  /** Precomputed children of a virtual grouping node (a shared path prefix with no settings.json entry of its own). */
  public virtualChildren?: ScopedItem[];

  constructor(label: string, resourceUri: vscode.Uri, collapsibleState: vscode.TreeItemCollapsibleState) {
    super(label, collapsibleState);
    this.resourceUri = resourceUri;
  }
}

/** A node in the trie built from every configured path, one entry per path segment. */
interface TrieNode {
  name: string;
  segmentPath: string;
  children: Map<string, TrieNode>;
  isConfigured: boolean;
}

function buildTrie(paths: string[]): TrieNode {
  const root: TrieNode = { name: '', segmentPath: '', children: new Map(), isConfigured: false };
  for (const relPath of paths) {
    let node = root;
    let built = '';
    for (const segment of relPath.split('/').filter(Boolean)) {
      built = built ? `${built}/${segment}` : segment;
      let child = node.children.get(segment);
      if (!child) {
        child = { name: segment, segmentPath: built, children: new Map(), isConfigured: false };
        node.children.set(segment, child);
      }
      node = child;
    }
    node.isConfigured = true;
  }
  return root;
}

function sortedChildren(node: TrieNode): TrieNode[] {
  return [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Walks a run of single-child, unconfigured segments (e.g. "app" -> "worker") and collapses
 * them into one grouping node, the way VS Code's "compact folders" does for the Explorer.
 * Stops as soon as a segment is itself a configured entry, or the path branches.
 */
async function compactTrieNode(
  node: TrieNode,
  workspaceFolder: vscode.WorkspaceFolder,
  isDirectory: (uri: vscode.Uri) => Promise<boolean>
): Promise<ScopedItem> {
  let current = node;
  let label = current.name;

  while (!current.isConfigured && current.children.size === 1) {
    const [onlyChild] = current.children.values();
    current = onlyChild;
    label = `${label}/${current.name}`;
  }

  const uri = vscode.Uri.joinPath(workspaceFolder.uri, current.segmentPath);

  if (current.isConfigured) {
    const collapsibleState = (await isDirectory(uri))
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None;
    const item = new ScopedItem(label, uri, collapsibleState);
    item.relPath = current.segmentPath;
    item.contextValue = 'scopedFolders.rootFolder';
    if (collapsibleState === vscode.TreeItemCollapsibleState.None) {
      item.command = { command: 'vscode.open', title: 'Open', arguments: [uri] };
    }
    return item;
  }

  const item = new ScopedItem(label, uri, vscode.TreeItemCollapsibleState.Collapsed);
  item.contextValue = 'scopedFolders.virtualFolder';
  item.virtualChildren = await Promise.all(
    sortedChildren(current).map((child) => compactTrieNode(child, workspaceFolder, isDirectory))
  );
  return item;
}

function createFsChildItem(name: string, uri: vscode.Uri, type: vscode.FileType): ScopedItem {
  const collapsibleState =
    type === vscode.FileType.Directory ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None;
  const item = new ScopedItem(name, uri, collapsibleState);
  item.contextValue = collapsibleState === vscode.TreeItemCollapsibleState.None ? 'scopedFolders.file' : 'scopedFolders.folder';
  if (collapsibleState === vscode.TreeItemCollapsibleState.None) {
    item.command = { command: 'vscode.open', title: 'Open', arguments: [uri] };
  }
  return item;
}

export class ScopedFoldersProvider implements vscode.TreeDataProvider<ScopedItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<ScopedItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
    return vscode.workspace.workspaceFolders?.[0];
  }

  getFeatures(): FeatureMap {
    return vscode.workspace.getConfiguration().get<FeatureMap>(FEATURES_CONFIG_KEY) ?? {};
  }

  getCurrentFeature(): string | undefined {
    const current = this.context.workspaceState.get<string>(CURRENT_FEATURE_STATE_KEY);
    const features = this.getFeatures();
    if (current && current in features) {
      return current;
    }
    return undefined;
  }

  async setCurrentFeature(name: string | undefined): Promise<void> {
    await this.context.workspaceState.update(CURRENT_FEATURE_STATE_KEY, name);
    this.refresh();
  }

  getCurrentFeatureFolders(): string[] {
    const feature = this.getCurrentFeature();
    if (!feature) {
      return [];
    }
    return this.getFeatures()[feature] ?? [];
  }

  getTreeItem(element: ScopedItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: ScopedItem): Promise<ScopedItem[]> {
    const workspaceFolder = this.getWorkspaceFolder();
    if (!workspaceFolder) {
      return [];
    }

    if (element?.virtualChildren) {
      return element.virtualChildren;
    }

    if (!element) {
      const trie = buildTrie(this.getCurrentFeatureFolders());
      const isDirectory = (uri: vscode.Uri) => this.isDirectory(uri);
      return Promise.all(sortedChildren(trie).map((node) => compactTrieNode(node, workspaceFolder, isDirectory)));
    }

    if (!element.resourceUri) {
      return [];
    }

    let entries: [string, vscode.FileType][];
    try {
      entries = await vscode.workspace.fs.readDirectory(element.resourceUri);
    } catch {
      return [];
    }

    entries.sort(([nameA, typeA], [nameB, typeB]) => {
      if (typeA === typeB) {
        return nameA.localeCompare(nameB);
      }
      return typeA === vscode.FileType.Directory ? -1 : 1;
    });

    return entries.map(([name, type]) => createFsChildItem(name, vscode.Uri.joinPath(element.resourceUri!, name), type));
  }

  private async isDirectory(uri: vscode.Uri): Promise<boolean> {
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      return stat.type === vscode.FileType.Directory;
    } catch {
      return true;
    }
  }
}

export function relativePathFor(uri: vscode.Uri): string {
  return vscode.workspace.asRelativePath(uri, false).split(path.sep).join('/');
}
