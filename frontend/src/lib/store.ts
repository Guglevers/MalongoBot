import { useSyncExternalStore } from "react"

/** A tiny observable value usable from React (useValue) and from plain modules. */
export class Observable<T> {
  private listeners = new Set<() => void>()
  private value: T

  constructor(initial: T) {
    this.value = initial
  }

  get = (): T => this.value

  set(next: T) {
    this.value = next
    this.listeners.forEach((l) => l())
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export function useValue<T>(obs: Observable<T>): T {
  return useSyncExternalStore(obs.subscribe, obs.get)
}
