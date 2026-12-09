// Payloads and events are JSON strings; src/lib/native-chrome.ts owns their shape.
export function probeNativeChrome(): string
export function listenNativeChrome(callback: (event: string) => void): void
export function mountNativeChrome(payload: string): void
export function updateNativeChrome(payload: string): void
export function unmountNativeChrome(host: string): void
