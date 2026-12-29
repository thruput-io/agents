import { contextStore } from "./context-store.ts";
import { ledgerPersistence } from "./persistance.ts";
import { surfaceStore } from "./surface-store.ts";

const sessionStores = Object.freeze({
	changes: surfaceStore,
	contexts: contextStore,
	ledgers: ledgerPersistence,
});

export { sessionStores };
