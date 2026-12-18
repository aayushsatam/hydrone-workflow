import { Inter, Sora } from 'next/font/google';
import { ThemedToaster } from '@/components/themed-toaster';
import './globals.css';

// Inter: made for screens, with clear letter shapes at every size.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

// Sora: a geometric display face for headlines (used on the sign-in page).
const sora = Sora({ subsets: ['latin'], variable: '--font-display', display: 'swap' });

export const metadata = { title: 'Hydrone Workflow' };

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${sora.variable}`}
    >
      <body className="min-h-screen bg-background text-foreground">
        {children}
        <ThemedToaster />
      </body>
    </html>
  );
}
