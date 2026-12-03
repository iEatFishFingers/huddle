import { useCurrentToast, toast } from '../ui/toast';
import { Toast } from './Toast';

/** Renders the app-wide toast queue (see ui/toast.ts); mount once in the root layout. */
export function GlobalToast({ bottomOffset }: { bottomOffset?: number }) {
  return <Toast toast={useCurrentToast()} onHidden={toast.shift} bottomOffset={bottomOffset} />;
}
