import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Source_Serif_4 } from "next/font/google";
import "./globals.css";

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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
