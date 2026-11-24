import { useSyncExternalStore } from 'react';

type SetStateInternal<T> = (
  updater: Partial<T> | ((prev: T) => Partial<T> | void)
) => void;

type GetStateInternal<T> = () => T;

export function createStore<T extends object>(
  initializer: (set: SetStateInternal<T>, get: GetStateInternal<T>) => T
) {
  let state: T;
  const listeners = new Set<() => void>();

  const get: GetStateInternal<T> = () => state;

  const set: SetStateInternal<T> = (updater) => {
    const partial =
      typeof updater === 'function' ? updater(state) : updater;
    if (partial) {
      state = { ...state, ...partial };
      listeners.forEach((listener) => listener());
    }
  };

  state = initializer(set, get);

  function useStore(): T;
  function useStore<U>(selector: (s: T) => U): U;
  function useStore<U>(selector?: (s: T) => U): U | T {
    return useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => (selector ? selector(state) : state)
    );
  }

  useStore.getState = get;
  useStore.setState = set;
  useStore.subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return useStore;
}
