import { connectDB } from "@/lib/mongodb";
import { Settings, type ISettings } from "@/models/Settings";

export async function getBusinessSettings(): Promise<ISettings> {
  await connectDB();
  let doc = await Settings.findOne({ singletonKey: "default" });
  if (!doc) {
    doc = await Settings.create({ singletonKey: "default" });
  }
  return doc;
}
