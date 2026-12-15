import { create } from 'zustand';
import { Network } from '@capacitor/network';
import { isNative } from '../platform';

interface NetState {
  online: boolean;
  set: (online: boolean) => void;
}

export const useNetwork = create<NetState>((set) => ({
  online: navigator.onLine,
  set: (online) => set({ online }),
}));

let wired = false;

/** Starts the single platform-level connectivity listener (call once at boot). */
export function watchConnectivity() {
  if (wired) return;
  wired = true;
  const push = (online: boolean) => {
    const prev = useNetwork.getState().online;
    if (prev === online) return;
    useNetwork.getState().set(online);
    if (!isNative) {
      import('./toastStore').then(({ toast }) => {
        if (online) toast.success('Back online', 'Your work will keep syncing.');
        else toast.warning('You are offline', 'Answers are kept on this device until you reconnect.');
      });
    }
  };
  window.addEventListener('online', () => push(true));
  window.addEventListener('offline', () => push(false));
  if (isNative) {
    void Network.getStatus().then((status) => useNetwork.getState().set(status.connected));
    void Network.addListener('networkStatusChange', (status) => push(status.connected));
  }
}
