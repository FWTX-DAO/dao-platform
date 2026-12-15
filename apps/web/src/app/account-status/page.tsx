import { accessForUser, getAuthUser } from "@/app/_lib/auth";
import { redirect } from "next/navigation";
export default async function AccountStatus() {
  const auth = await getAuthUser();
  if (!auth) redirect("/");
  const access = await accessForUser(auth.user.id);
  if (!access || access.active) redirect("/home");
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="font-serif text-3xl">Account access is paused</h1>
      <p className="mt-4">
        Contact a DAO administrator to review your membership status.
      </p>
    </main>
  );
}
