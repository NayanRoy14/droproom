import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { ContentGuard } from '@/components/ContentGuard';

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-sans",
  display: "swap",
  weight: "100 900",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-mono",
  display: "swap",
  weight: "100 900",
  preload: false,
});

// Serif for headings only (greeting, dialog titles, status screens).
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["400"], variable: "--font-serif", display: "swap" });

export const metadata: Metadata = {
  title: "DropXYZ — temporary rooms for files and chat",
  description: "Create a temporary room to pass files and messages between people and devices. Rooms close within two hours.",
  // Icons, the home-screen icon and the link-preview image come from the files in this folder
  // (icon.svg, apple-icon.png, opengraph-image.png, manifest.ts).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://dropxyz.vercel.app"),
  openGraph: { title: "DropXYZ", description: "Share files. No sign-up. Rooms delete themselves after two hours.", siteName: "DropXYZ", type: "website" },
  twitter: { card: "summary_large_image", title: "DropXYZ", description: "Share files. No sign-up. Rooms delete themselves after two hours." },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f6" },
    { media: "(prefers-color-scheme: dark)", color: "#262624" },
  ],
};

// Applies the saved theme before first paint so the page never flashes.
const themeScript = `try{var t=localStorage.getItem('droproom_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

// A tab left open across a deploy asks for code files that no longer exist. Reload once
// to pick up the new version instead of crashing (guarded so it can never loop).
const staleBuildScript = `(function(){function r(m){if(!/ChunkLoadError|Loading chunk|Loading CSS chunk/.test(m||''))return;try{var k='dropxyz_stale_reload',l=+sessionStorage.getItem(k)||0;if(Date.now()-l<15000)return;sessionStorage.setItem(k,String(Date.now()))}catch(e){}location.reload()}addEventListener('error',function(e){r((e.error&&(e.error.name+' '+e.error.message))||e.message)},true);addEventListener('unhandledrejection',function(e){var x=e.reason;r(x&&(x.name+' '+x.message))})})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: staleBuildScript }} />
      </head>
      <body><ContentGuard />{children}</body>
    </html>
  );
}
