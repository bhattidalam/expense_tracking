import { Urbanist } from 'next/font/google';
import './app.css';

const font = Urbanist({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--font' });

export const metadata = {
  title: 'Expense Tracking',
  description: 'Review expenses across chequing, savings and credit card accounts.',
};

export const viewport = { themeColor: '#efefed', viewportFit: 'cover' };

export default function RootLayout({ children }) {
  return <html lang="en-CA" data-type="software" className={font.variable}>
    <head><meta name="page-type" content="software" /><meta name="site-kind" content="software" /></head>
    <body>{children}</body>
  </html>;
}
