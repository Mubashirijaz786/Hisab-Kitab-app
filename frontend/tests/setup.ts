const storageMap: Record<string, string> = {};
const mockStorage = {
  getItem: (k: string) => storageMap[k] || null,
  setItem: (k: string, v: string) => { storageMap[k] = v; },
  removeItem: (k: string) => { delete storageMap[k]; },
  clear: () => {},
};

(globalThis as any).window = globalThis;
(globalThis as any).localStorage = mockStorage;
Object.defineProperty(globalThis, 'window', { value: globalThis, writable: true, configurable: true });
Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, writable: true, configurable: true });
