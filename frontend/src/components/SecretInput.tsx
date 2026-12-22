import React from 'react';

interface SecretInputProps {
  /** Unsaved value: undefined means unchanged, an empty string means remove the stored one. */
  value: string | undefined;
  configured: boolean;
  fromEnv: boolean;
  onChange: (value: string | undefined) => void;
  placeholder: string;
  style?: React.CSSProperties;
}

export const SecretInput: React.FC<SecretInputProps> = ({ value, configured, fromEnv, onChange, placeholder, style }) => {
  const removing = value === '';
  let hint = placeholder;
  if (fromEnv) hint = 'Set by an environment variable';
  else if (removing) hint = 'Will be removed when you save';
  else if (configured) hint = 'Saved. Type to replace it';

  return (
    <div style={{ display: 'flex', gap: '6px' }}>
      <input
        type="password"
        value={value || ''}
        onChange={(e) => onChange(e.target.value || undefined)}
        className="input"
        placeholder={hint}
        autoComplete="off"
        disabled={fromEnv}
        style={{ flex: 1, minWidth: 0, ...style }}
      />
      {configured && !fromEnv && (
        <button
          type="button"
          className="btn btn-secondary"
          style={{ fontSize: '11px', padding: '4px 8px' }}
          onClick={() => onChange(removing ? undefined : '')}
        >
          {removing ? 'Undo' : 'Remove'}
        </button>
      )}
    </div>
  );
};
