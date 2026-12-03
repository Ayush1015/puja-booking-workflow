import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { Outbox } from "@/components/Outbox";

export const dynamic = "force-dynamic";

// The full mock WhatsApp outbox is an admin view; devotees see their own
// messages on their page.
export default async function Page() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/my");
  return <Outbox />;
}
