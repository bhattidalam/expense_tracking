'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { calendarDate } from '@expense/core/reporting.mjs';
import { Preview } from './preview/preview.jsx';
import { Workspace } from './workspace.jsx';

let cached;

// Chooses the demo or the signed-in workspace once the runtime settings arrive.
export function Entry({ view }) {
  const search = useSearchParams();
  const [config, setConfig] = useState(cached);
  useEffect(() => {
    if (cached) return;
    fetch('/api/config', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('config'))))
      .then((value) => {
        cached = value;
        setConfig(value);
      })
      .catch(() => setConfig({ url: '', key: '', live: false }));
  }, []);
  if (!config) return null;
  const landing = !config.live && !view && [...search.keys()].every((key) => ['tab', 'period'].includes(key));
  if (view === 'demo' || landing) return <Preview today={calendarDate()} />;
  return <Workspace config={config} page={view || 'overview'} live={config.live} />;
}
