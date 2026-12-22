import { connectDB } from "@/lib/mongodb";
import { Settings, type ISettings } from "@/models/Settings";

declare global {
  // eslint-disable-next-line no-var
  var _settingsCache:
    | {
        data: ISettings | null;
        expiresAt: number;
      }
    | undefined;
}

const SETTINGS_TTL_MS = 60_000;

export function invalidateSettingsCache() {
  if (global._settingsCache) {
    global._settingsCache = { data: null, expiresAt: 0 };
  }
}

export async function getBusinessSettings(): Promise<ISettings> {
  const now = Date.now();
  if (global._settingsCache?.data && global._settingsCache.expiresAt > now) {
    return global._settingsCache.data;
  }

  await connectDB();
  let doc = await Settings.findOne({ singletonKey: "default" }).lean<ISettings | null>();
  if (!doc) {
    const created = await Settings.create({ singletonKey: "default" });
    doc = created.toObject() as ISettings;
  }

  global._settingsCache = {
    data: doc,
    expiresAt: now + SETTINGS_TTL_MS,
  };
  return doc;
}
