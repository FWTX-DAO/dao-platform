import { redirect } from "next/navigation";
import { getAuthUser, accessForUser } from "@/app/_lib/auth";
export default async function Home() {
  const auth = await getAuthUser();
  if (!auth) redirect("/");
  const access = await accessForUser(auth.user.id);
  if (access && !access.active) redirect("/account-status");
  redirect(access?.memberArea ? "/dashboard" : "/learn");
}
