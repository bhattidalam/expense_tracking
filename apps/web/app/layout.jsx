import '../public/src/styles.css';
import './workspace.css';

export const metadata = {
  title: 'Expense Tracking',
  description: 'Review expenses across chequing and credit card accounts.',
};

export const viewport = { themeColor: '#000000', viewportFit: 'cover' };

export default function RootLayout({ children }) {
  return <html lang="en-CA" data-type="software">
    <head><meta name="page-type" content="software" /><meta name="site-kind" content="software" /></head>
    <body>{children}</body>
  </html>;
}
