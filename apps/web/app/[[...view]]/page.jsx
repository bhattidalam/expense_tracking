import { notFound } from 'next/navigation';
import { Workspace } from '../../components/workspace.jsx';
import { Preview } from '../../components/preview/preview.jsx';
import { calendarDate } from '@expense/core/reporting.mjs';
import { publicConfig } from '@expense/core/supabase/client.mjs';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }) {
  const { view = [] } = await params;
  const live = process.env.PLAID_ENV === 'production';
  const query = await searchParams;
  const landing = !live && !view.length && Object.keys(query).every(key => ['tab', 'period'].includes(key));
  if (landing || (view.length === 1 && view[0] === 'demo')) return <Preview today={calendarDate()} />;
  const selected = view[0] || 'overview';
  if (view.length > 1 || !['overview', 'transactions', 'accounts', 'categories'].includes(selected)) notFound();
  return <Workspace config={publicConfig()} page={selected} live={live} />;
}
