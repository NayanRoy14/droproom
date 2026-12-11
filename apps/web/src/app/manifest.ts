import type { MetadataRoute } from 'next';

// Lets phones add DropXYZ to the home screen like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DropXYZ',
    short_name: 'DropXYZ',
    description: 'Share files with no sign-up. Rooms delete themselves after two hours.',
    start_url: '/',
    display: 'standalone',
    background_color: '#faf9f6',
    theme_color: '#faf9f6',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
