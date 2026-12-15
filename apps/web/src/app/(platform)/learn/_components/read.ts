import { ORPCError } from "@orpc/client";
import { notFound, redirect } from "next/navigation";
import { getPlatformClient } from "@/app/_lib/platform-server";

export async function readLearning<T>(
  read: (
    client: Awaited<ReturnType<typeof getPlatformClient>>["learn"],
  ) => Promise<T>,
  forbiddenPath = "/learn",
) {
  const client = await getPlatformClient();
  try {
    return await read(client.learn);
  } catch (error) {
    if (error instanceof ORPCError) {
      if (error.code === "NOT_FOUND") notFound();
      if (error.code === "FORBIDDEN") redirect(forbiddenPath);
      if (error.code === "UNAUTHORIZED") redirect("/");
    }
    throw error;
  }
}
