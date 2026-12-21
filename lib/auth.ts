import bcrypt from "bcryptjs";
export {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
  getSessionUser,
  requireAuth,
  requireAdmin,
} from "@/lib/session";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
