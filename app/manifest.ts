import type { MetadataRoute } from 'next';
import { DEFAULT_DESCRIPTION, SITE_CREATOR, SITE_HANDLE, SITE_ICON, SITE_ICON_192, SITE_NAME } from '@/lib/seo';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} by ${SITE_CREATOR} · ${SITE_HANDLE}`,
    short_name: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    // Installed app opens the khata directly; browser visits still hit `/` marketing.
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'browser'],
    orientation: 'portrait-primary',
    background_color: '#fafafa',
    theme_color: '#0095f6',
    categories: ['finance', 'productivity'],
    icons: [
      {
        src: SITE_ICON_192,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: SITE_ICON,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: SITE_ICON,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
