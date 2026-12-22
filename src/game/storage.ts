/** localStorage can throw in private windows and sandboxed frames. Never let it. */
export function read(key: string): string | null {
  try {
    return window.localStorage.getItem(`adder.${key}`);
  } catch {
    return null;
  }
}

export function write(key: string, value: string) {
  try {
    window.localStorage.setItem(`adder.${key}`, value);
  } catch {
    // Not saved. The game still works for this visit.
  }
}
