import { type Href, router, usePathname } from 'expo-router';
import { useCallback } from 'react';

/** Back, or home when the screen was opened directly (web refresh, deep link). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * Open a page from anywhere. When the Now Playing / Queue modals are up they are dismissed first,
 * so the page appears in the tab stack underneath instead of on top of the player.
 */
export function useGoTo() {
  const pathname = usePathname();
  return useCallback(
    (href: Href) => {
      if (pathname === '/now-playing' || pathname === '/queue') router.dismissAll();
      router.push(href);
    },
    [pathname],
  );
}
