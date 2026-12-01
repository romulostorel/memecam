/**
 * Image bytes, in the extension origin's IndexedDB. Only extension contexts
 * (pages and the service worker) can open it; a content script would get the
 * host page's database instead, which is why call tabs ask the service worker.
 */

const DATABASE = 'memecam';
const STORE = 'media';

export interface StoredMedia {
  readonly id: string;
  /** What is transmitted, already normalised at import. */
  readonly image: Blob;
  /** Small preview for the meme grid. */
  readonly thumbnail: Blob;
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    };
  });
}

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(STORE, { keyPath: 'id' });
  };
  return settled(request);
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await settled(run(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

export async function putMedia(media: StoredMedia): Promise<void> {
  await withStore('readwrite', (store) => store.put(media));
}

export async function getMedia(id: string): Promise<StoredMedia | null> {
  const found = await withStore<StoredMedia | undefined>('readonly', (store) => store.get(id));
  return found ?? null;
}

export async function getAllMedia(): Promise<readonly StoredMedia[]> {
  return withStore<StoredMedia[]>('readonly', (store) => store.getAll());
}

export async function deleteMedia(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id));
}
