import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneDraft } from '../utils/sceneDraft';

const setup = () => {
  const stored: Record<number, string> = { 1: 'Alpha', 2: 'Bravo', 3: 'Charlie' };
  const loadDelay: Record<number, number> = {};
  const control = { failSaves: false, failLoads: false };
  const onError = vi.fn();
  const save = vi.fn(async (id: number, content: string) => {
    if (control.failSaves) throw new Error('offline');
    stored[id] = content;
    return {};
  });
  const create = () =>
    new SceneDraft({
      load: async id => {
        await new Promise(resolve => setTimeout(resolve, loadDelay[id] ?? 0));
        if (control.failLoads) throw new Error('offline');
        return { content: stored[id] };
      },
      save,
      onOpen: vi.fn(),
      onLoaded: vi.fn(),
      onText: vi.fn(),
      onSaving: vi.fn(),
      onSaved: vi.fn(),
      onError
    });
  const open = async (draft: SceneDraft, id: number) => {
    const opening = draft.open(id);
    await vi.advanceTimersByTimeAsync(0);
    await opening;
  };
  return { stored, loadDelay, control, onError, save, create, open };
};

describe('SceneDraft', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('does not blank a scene that is left before it has loaded', async () => {
    const { stored, loadDelay, save, create, open } = setup();
    const draft = create();
    await open(draft, 1);
    loadDelay[2] = 600;
    void draft.open(2);
    await vi.advanceTimersByTimeAsync(100);
    void draft.open(3);
    await vi.advanceTimersByTimeAsync(1000);

    expect(draft.isLoaded(3)).toBe(true);
    expect(draft.text).toBe('Charlie');
    expect(stored[2]).toBe('Bravo');
    expect(save).not.toHaveBeenCalled();
  });

  it('ignores edits aimed at a scene that is no longer open', async () => {
    const { stored, create, open } = setup();
    const draft = create();
    await open(draft, 1);
    draft.edit(1, 'Alpha AI0');
    await open(draft, 2);

    expect(draft.edit(1, 'Alpha AI0 AI1')).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(draft.text).toBe('Bravo');
    expect(stored).toMatchObject({ 1: 'Alpha AI0', 2: 'Bravo' });
  });

  it('saves pending edits when the editor closes, before a new editor loads', async () => {
    const { create, open } = setup();
    const first = create();
    await open(first, 1);
    first.edit(1, 'Alpha new words');
    first.dispose();

    const second = create();
    await open(second, 1);
    expect(second.text).toBe('Alpha new words');
  });

  it('keeps the scene open and retries when a save fails', async () => {
    const { stored, control, onError, create, open } = setup();
    const draft = create();
    await open(draft, 1);
    draft.edit(1, 'Alpha edited');
    control.failSaves = true;
    await open(draft, 2);

    expect(draft.isLoaded(1)).toBe(true);
    expect(draft.text).toBe('Alpha edited');
    expect(onError).toHaveBeenCalled();

    control.failSaves = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(stored[1]).toBe('Alpha edited');
  });

  it('cannot save over a scene that failed to load', async () => {
    const { stored, control, create, open } = setup();
    const draft = create();
    control.failLoads = true;
    await open(draft, 1);

    expect(draft.edit(1, 'oops')).toBe(false);
    await draft.flush();
    expect(stored[1]).toBe('Alpha');
  });
});
