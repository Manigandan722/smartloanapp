import { getSessionUser } from "@/lib/auth";
import { listUsers } from "@/actions/users";
import { UsersClient } from "@/components/users/UsersClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const user = await getSessionUser();
  if (!user || user.role !== "superadmin") {
    return (
      <AccessDeniedCard
        title="Superadmin Access Required"
        message="Only a Superadmin account can create users and manage user authorizations."
      />
    );
  }

  const users = await listUsers();
  return <UsersClient initialUsers={users} currentUserId={user.id} />;
}
