'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { calendarDate } from '@expense/core/reporting.mjs';
import { createDemoApi } from './demo.mjs';
import { Workspace } from './workspace.jsx';

let cached;
// Kept while the page is open, so a purchase added in the demo stays when the screen changes.
let demoApi;

function Demo({ view }) {
  demoApi ??= createDemoApi(calendarDate());
  const page = ['transactions', 'accounts', 'categories'].includes(view) ? view : 'overview';
  return <Workspace config={{}} page={page} demo={demoApi} />;
}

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
  // Plaid sign-in returns to "/" with its own settings, so only a plain visit shows the demo.
  const landing = !config.live && !view && !search.size;
  if (view === 'demo' || landing) return <Demo view={search.get('view')} />;
  return <Workspace config={config} page={view || 'overview'} live={config.live} />;
}
