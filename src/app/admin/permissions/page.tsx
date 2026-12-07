import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth-helpers";
import PermissionsClient from "./PermissionsClient";

export default async function AdminPermissionsPage() {
  const authCtx = await getAuthContext();
  if (!authCtx) redirect("/login");
  if (authCtx.mustChangePassword) redirect("/account/change-password?first=1");
  if (!authCtx.isHeadquarters) redirect("/dashboard");

  return <PermissionsClient />;
}
