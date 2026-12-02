/**
 * The only code that touches LINE (@evex-dev/linejs, an unofficial client). It signs in, reads the
 * friend list and receives messages; it never sends a message or marks one as read.
 */
import "server-only";
import type { BaseClient } from "@evex-dev/linejs/base";
import type { BaseStorage } from "@evex-dev/linejs/storage";
import { describeLibraryLog } from "./describe";
import { handleEvent, packSync, unpackSync, type IncomingEvent, type IncomingMessage } from "./events";
import { isRecorded, saveMessage, unsendMessage } from "./records";
import type { Driver, LoginEvents } from "./runner";
import { sessionClear, sessionDelete, sessionGet, sessionSet } from "./store";

export type LineDevice = "ANDROIDSECONDARY" | "IOSIPAD";

const TOKEN = "authToken";
const SYNC = "sync";
const CONTACT_BATCH = 100;
type Value = Parameters<BaseStorage["set"]>[1];

/**
 * The library ships as ES modules only, and tsx runs this project's files as CommonJS: it has to be
 * loaded with import().
 */
const library = () => Promise.all([import("@evex-dev/linejs/base"), import("@evex-dev/linejs/storage")]);

/**
 * LINE's extra-encrypted gateway answers 404 to account and message calls (evex-dev/linejs#280, open
 * since 2026-11-18), which fails every sign-in. Off, they go straight to LINE over HTTPS. Look at
 * that issue again when upgrading the library.
 */
export const clientOptions = (device: LineDevice, storage: BaseStorage) => ({ device, storage, legy: { encrypted: false } });

export function createDriver(key: Buffer, device: LineDevice): Driver & { contacts(): Promise<{ mid: string; name: string }[]> } {
  /** Bumped by stop(): a login that is still running may then no longer write anything. */
  let generation = 0;
  let client: BaseClient | null = null;

  const signedIn = () => {
    if (!client) throw new Error("not signed in to LINE");
    return client;
  };

  function dbStorage(Base: typeof BaseStorage): BaseStorage {
    const mine = generation;
    const current = () => mine === generation;
    return new (class extends Base {
      async set(name: string, value: Value) {
        if (current()) await sessionSet(key, name, value);
      }
      async get(name: string) {
        return (await sessionGet(key, name)) as Value | undefined;
      }
      async delete(name: string) {
        if (current()) await sessionDelete(name);
      }
      async clear() {
        if (current()) await sessionClear();
      }
      async migrate(): Promise<void> {
        throw new Error("moving the session elsewhere is not supported");
      }
    })();
  }

  async function signIn(authenticate: (base: BaseClient, storage: BaseStorage) => Promise<void>) {
    const mine = generation;
    const [{ BaseClient }, { BaseStorage }] = await library();
    if (mine !== generation) throw new Error("cancelled");
    const storage = dbStorage(BaseStorage);
    const base = new BaseClient(clientOptions(device, storage));
    base.on("update:authtoken", (token) => {
      base.authToken = token;
      void storage.set(TOKEN, token).catch(() => console.error("[line] could not save the new token"));
    });
    await authenticate(base, storage);
    await storage.set(TOKEN, base.authToken!);
    if (mine === generation) client = base;
    return { displayName: base.profile?.displayName ?? "" };
  }

  return {
    hasToken: async () => typeof (await sessionGet(key, TOKEN)) === "string",
    loginWithQr: (events: LoginEvents) =>
      signIn(async (base) => {
        base.on("qrcall", (url) => events.onQr(url));
        base.on("pincall", (pin) => events.onPin(pin));
        await base.loginProcess.withQrCode({});
        await base.loginProcess.ready();
      }),
    loginWithToken: () =>
      signIn(async (base, storage) => {
        base.authToken = String(await storage.get(TOKEN));
        await base.loginProcess.ready();
      }),
    stop() {
      generation++;
      const base = client;
      client = null;
      if (!base) return;
      base.poll.stopLegyPusher();
      base.push.opStream.close();
    },
    listen(onLost) {
      const base = signedIn();
      const mine = generation;
      // A receiving connection that breaks is otherwise silent.
      base.on("log", ({ type, data }) => {
        const trouble = mine === generation ? describeLibraryLog(type, data) : null;
        if (trouble) console.warn(`[line] library: ${trouble}`);
      });
      const receive = async () => {
        console.info("[line] receiving messages");
        let first = true;
        const resume = unpackSync(await sessionGet(key, SYNC));
        if (resume) base.poll.sync.talk = resume as typeof base.poll.sync.talk;
        // A web stream; Node lets it be read with for await, which the library's types do not say.
        for await (const raw of base.poll.listenTalkEvents() as unknown as AsyncIterable<unknown>) {
          if (mine !== generation) return;
          const event = raw as unknown as IncomingEvent & { revision: number | bigint };
          // Once per connection, to tell "LINE sends nothing" from "nothing worth keeping".
          if (first) console.info("[line] first event arrived from LINE");
          first = false;
          await handleEvent(
            event,
            {
              isRecorded,
              decrypt: async (m) => (await base.e2ee.decryptE2EEMessage(m as never)) as unknown as IncomingMessage,
              save: saveMessage,
              unsend: unsendMessage,
            },
            base.profile!.mid,
          );
          // Moved on only once the event is dealt with: after a failure LINE sends it again.
          const { globalRev = 0, individualRev = 0 } = base.poll.sync.talk;
          if (mine === generation) await sessionSet(key, SYNC, packSync({ revision: event.revision, globalRev, individualRev }));
        }
        throw new Error("LINE stopped sending events");
      };
      void receive().catch((error: unknown) => {
        if (mine === generation) onLost(error);
      });
    },
    async ping() {
      await signedIn().talk.noop();
    },
    async contacts() {
      const base = signedIn();
      const mids = (await base.talk.getAllContactIds({ syncReason: "INTERNAL" })) as string[];
      const found: { mid: string; name: string }[] = [];
      for (let i = 0; i < mids.length; i += CONTACT_BATCH) {
        const { contacts } = await base.talk.getContactsV2({ mids: mids.slice(i, i + CONTACT_BATCH) });
        for (const [mid, entry] of Object.entries(contacts)) {
          found.push({ mid, name: entry.contact.displayNameOverridden || entry.contact.displayName || "" });
        }
      }
      // A list read for a client that has since been dropped must not replace the current one.
      if (client !== base) throw new Error("signed out while reading contacts");
      return found;
    },
  };
}
