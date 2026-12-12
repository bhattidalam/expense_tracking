import { notFound } from 'next/navigation';
import { Workspace } from '../../components/workspace.jsx';
import { publicConfig } from '../../lib/supabase/client.mjs';

export const dynamic = 'force-dynamic';

export default async function Page({ params }) {
  const { view = [] } = await params;
  const selected = view[0] || 'overview';
  if (view.length > 1 || !['overview', 'transactions', 'accounts', 'categories'].includes(selected)) notFound();
  return <Workspace config={publicConfig()} page={selected} live={process.env.PLAID_ENV === 'production'} />;
}
