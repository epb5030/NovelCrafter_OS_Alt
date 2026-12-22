import { useCallback, useState } from 'react';

/** Loads settings and saves only what was changed. Secret values are never sent to the browser. */
export function useSettings(apiBase: string) {
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [configuredSecrets, setConfiguredSecrets] = useState<Record<string, boolean>>({});
  const [envOverrides, setEnvOverrides] = useState<Record<string, boolean>>({});

  const reload = useCallback(async () => {
    const res = await fetch(`${apiBase}/settings`);
    if (!res.ok) throw new Error('Failed to load settings');
    const data = await res.json();
    setSaved(data.settings);
    setConfiguredSecrets(data.configuredSecrets);
    setEnvOverrides(data.envOverrides);
    setChanges({});
  }, [apiBase]);

  /** Pass undefined to undo a change. */
  const update = (key: string, value: string | undefined) => {
    setChanges(prev => {
      const next = { ...prev };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });
  };

  const save = async () => {
    const res = await fetch(`${apiBase}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes)
    });
    if (!res.ok) throw new Error('Failed to save settings');
    await reload();
  };

  /** Props for a SecretInput bound to the given setting. */
  const secret = (key: string) => ({
    value: changes[key],
    configured: !!configuredSecrets[key],
    fromEnv: !!envOverrides[key],
    onChange: (value: string | undefined) => update(key, value)
  });

  return { settings: { ...saved, ...changes }, update, reload, save, secret };
}
