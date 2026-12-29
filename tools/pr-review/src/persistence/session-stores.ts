import { contextStore } from "./context-store.ts";
import { ledgerPersistence } from "./persistance.ts";
import { surfaceStore } from "./surface-store.ts";
import { threadStore } from "./thread-store.ts";

const sessionStores = Object.freeze({
	changes: surfaceStore,
	contexts: contextStore,
	ledgers: ledgerPersistence,
	threads: threadStore,
});

export { sessionStores };
