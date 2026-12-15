import { redirect } from "next/navigation";
import { MASTER_BOARD } from "../_components/presentation";

// Work is one DAO Ops board. Former board links open it filtered by workstream.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ board: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ board }, { view }] = await Promise.all([params, searchParams]);
  const query = new URLSearchParams();
  if (view === "list") query.set("view", "list");
  if (board !== MASTER_BOARD) query.set("workstream", board.toLowerCase());
  redirect("/work" + (query.size ? "?" + query : ""));
}
