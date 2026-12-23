import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function AccessDeniedCard({
  title = "Authorization Required",
  message = "Your account does not currently have permission to view or perform actions in this module. Contact your Superadmin to update your authorizations.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <Card className="border-amber-200 bg-amber-50/70 max-w-xl mx-auto mt-8">
      <CardContent className="space-y-3 py-6">
        <div className="flex items-center gap-2.5 text-amber-900">
          <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0" />
          <h2 className="text-base font-bold">{title}</h2>
        </div>
        <p className="text-sm text-amber-800">{message}</p>
        <div>
          <Link href="/dashboard">
            <Button variant="outline" size="sm">
              Back to Dashboard
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
