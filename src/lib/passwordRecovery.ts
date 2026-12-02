let recovering = false;
const listeners = new Set<() => void>();
export const recoverySnapshot = () => recovering;
export const subscribeRecovery = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function setPasswordRecovery(value: boolean) {
  recovering = value;
  listeners.forEach(listener => listener());
}
