/**
 * Owns the text being edited and the scene it belongs to.
 *
 * Text is only ever saved to the scene it was loaded from: nothing can be saved
 * while a scene is still loading, and edits aimed at another scene are ignored.
 */
export interface SceneDraftHandlers {
  load: (sceneId: number) => Promise<{ content: string; lastSavedAt?: string }>;
  save: (sceneId: number, content: string) => Promise<{ lastSavedAt?: string }>;
  onOpen: (sceneId: number) => void;
  onLoaded: (sceneId: number, content: string, lastSavedAt?: string) => void;
  onText: (content: string) => void;
  onSaving: (saving: boolean) => void;
  onSaved: (lastSavedAt?: string) => void;
  onError: (message: string) => void;
}

const AUTOSAVE_DELAY_MS = 1500;
const RETRY_DELAY_MS = 5000;

// Shared by all drafts, so a reopened editor waits for the previous one's last save.
let saveQueue: Promise<unknown> = Promise.resolve();

export class SceneDraft {
  private handlers: SceneDraftHandlers;
  private loadedSceneId: number | null = null;
  private content = '';
  private dirty = false;
  private active = true;
  private openRequest = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(handlers: SceneDraftHandlers) {
    this.handlers = handlers;
  }

  get text(): string {
    return this.content;
  }

  isLoaded(sceneId: number): boolean {
    return this.loadedSceneId === sceneId;
  }

  /** Saves the current scene, then loads another. Stays put if the save fails. */
  async open(sceneId: number): Promise<void> {
    const request = ++this.openRequest;
    if (this.isLoaded(sceneId)) return;

    const saved = await this.flush();
    if (!saved || request !== this.openRequest) return;

    this.loadedSceneId = null;
    this.content = '';
    this.notify(h => h.onOpen(sceneId));

    try {
      const { content, lastSavedAt } = await this.handlers.load(sceneId);
      if (request !== this.openRequest) return;
      this.loadedSceneId = sceneId;
      this.content = content;
      this.notify(h => h.onLoaded(sceneId, content, lastSavedAt));
    } catch (err) {
      console.error('Failed to load scene:', err);
      if (request !== this.openRequest) return;
      this.notify(h => h.onError('Could not load this scene. Select it again to retry.'));
    }
  }

  /** Changes the text and schedules an autosave. Returns false if the scene is not loaded. */
  edit(sceneId: number, content: string): boolean {
    if (!this.isLoaded(sceneId)) return false;
    this.content = content;
    this.dirty = true;
    this.notify(h => {
      h.onText(content);
      h.onSaving(true);
    });
    this.schedule(AUTOSAVE_DELAY_MS);
    return true;
  }

  /** Takes over text the server has already stored, such as a restored snapshot. */
  accept(sceneId: number, content: string): void {
    if (!this.isLoaded(sceneId)) return;
    clearTimeout(this.timer);
    this.content = content;
    this.dirty = false;
    this.notify(h => {
      h.onText(content);
      h.onSaving(false);
    });
  }

  /** Saves pending edits now. Resolves to false if they could not be saved. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    const result = saveQueue.then(() => this.saveUntilClean());
    saveQueue = result;
    return result;
  }

  activate(): void {
    this.active = true;
  }

  /** Call when the editor closes: saves pending edits and stops UI updates. */
  dispose(): void {
    this.active = false;
    this.openRequest++;
    void this.flush();
  }

  private async saveUntilClean(): Promise<boolean> {
    while (this.dirty && this.loadedSceneId !== null) {
      this.dirty = false;
      try {
        const { lastSavedAt } = await this.handlers.save(this.loadedSceneId, this.content);
        this.notify(h => h.onSaved(lastSavedAt));
      } catch (err) {
        console.error('Failed to save scene:', err);
        this.dirty = true;
        this.notify(h => {
          h.onSaving(false);
          h.onError('Not saved. Your changes are still here and saving will be retried.');
        });
        if (this.active) this.schedule(RETRY_DELAY_MS);
        return false;
      }
    }
    this.notify(h => h.onSaving(false));
    return true;
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private notify(callback: (handlers: SceneDraftHandlers) => void): void {
    if (this.active) callback(this.handlers);
  }
}
