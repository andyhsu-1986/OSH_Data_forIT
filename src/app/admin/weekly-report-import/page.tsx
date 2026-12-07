import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth-helpers";
import WeeklyReportImportClient from "./WeeklyReportImportClient";

export default async function WeeklyReportImportPage() {
  const authCtx = await getAuthContext();
  if (!authCtx) redirect("/login");
  if (authCtx.mustChangePassword) redirect("/account/change-password?first=1");
  if (!authCtx.isHeadquarters) redirect("/dashboard");

  return <WeeklyReportImportClient />;
}
