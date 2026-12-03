import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { SessionScreen } from '../components/SessionScreen';
import { player } from '../player/store';
import { sessionStore } from '../session/store';

export default function SessionRoute() {
  // Snapshot once: this screen owns the session for its whole lifetime.
  const [active] = useState(() => sessionStore.get().active);
  const [name] = useState(() => sessionStore.effectiveName());

  useEffect(() => {
    // the session plays its own audio: stop the main player and release the lock screen
    player.yieldToSession();
    if (!active) {
      router.replace('/together');
      return;
    }
    // Leaving by any route (Leave button, OS back) ends the session; useSession disconnects on unmount.
    return () => sessionStore.clear(active.transport);
  }, [active]);

  if (!active) return null;
  return <SessionScreen active={active} name={name} onLeave={() => router.replace('/together')} />;
}
