import { Suspense } from 'react';
import { Entry } from '../../components/entry.jsx';

export const dynamicParams = false;

export function generateStaticParams() {
  return [[], ['overview'], ['transactions'], ['accounts'], ['categories'], ['demo']].map((view) => ({ view }));
}

export default async function Page({ params }) {
  const { view = [] } = await params;
  return <Suspense><Entry view={view[0] || ''} /></Suspense>;
}
