import { useState } from 'react';
import { C, RADIUS, SPACE, TAP, TYPE, FIELD_EDGE } from '../theme.js';
import { S } from '../i18n/strings.js';
import { getAppName, setAppName, APP_NAME_MAX } from '../state/appName.js';
/**
 * «App name»: one field and Save; blank + Save goes back to the default (state/appName.js).
 * Its own file because two screens show it: Settings, and Setup — so the name can be set in
 * Safari BEFORE «Add to Home Screen», which is the moment iOS reads it (Fable audit 2026-12-13).
 * Setup must not import the lazily loaded SettingsSheet.
 */
export default function AppNameRow({ style }) {
  const [name, setName] = useState(() => getAppName() || '');
  const save = () => { setAppName(name); window.location.reload(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}
      style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: SPACE.gap, ...style }}>
      <label htmlFor="app-name" style={{ fontSize: TYPE.row, color: C.ink }}>{S.settingsAppName}</label>
      <div style={{ display: 'flex', gap: SPACE.gap }}>
        <input id="app-name" value={name} maxLength={APP_NAME_MAX} placeholder={S.appName}
          dir="auto" autoComplete="off" autoCapitalize="words" onChange={(e) => setName(e.target.value)}
          style={{ flex: 1, minWidth: 0, minHeight: TAP, boxSizing: 'border-box', padding: '0 14px', borderRadius: RADIUS.row,
            border: `1.5px solid ${FIELD_EDGE}`, background: C.card, color: C.ink, fontSize: TYPE.body }} />
        <button type="submit"
          style={{ minHeight: TAP, padding: '0 18px', borderRadius: RADIUS.capsule, background: 'transparent',
            border: `1px solid ${C.line}`, color: C.ink, fontSize: TYPE.label, fontWeight: 700 }}>
          {S.settingsAppNameSave}
        </button>
      </div>
    </form>
  );
}
