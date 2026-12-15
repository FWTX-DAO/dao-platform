import type { ActionContext } from "../session";

import { forumService } from "@services/forum";
import { activitiesService } from "@services/activities";
import { db, forumVotes } from "@core/database";
import { eq, and } from "drizzle-orm";

export async function getPosts(
  ctx: ActionContext,
  filters?: {
    category?: string;
    projectId?: string;
  },
) {
  const { user } = await ctx.requireMemberArea();
  return forumService.getPostsWithMetadata(user.id, {
    ...filters,
    rootOnly: true,
  });
}

export async function getPostById(ctx: ActionContext, postId: string) {
  const { user } = await ctx.requireMemberArea();
  return forumService.getPostById(postId, user.id);
}

export async function getReplies(ctx: ActionContext, postId: string) {
  const { user } = await ctx.requireMemberArea();
  return forumService.getReplies(postId, user.id);
}

export async function getThread(ctx: ActionContext, postId: string) {
  const { user } = await ctx.requireMemberArea();
  return forumService.getThread(postId, user.id);
}

export async function createPost(
  ctx: ActionContext,
  data: {
    title: string;
    content: string;
    category?: string;
    parentId?: string;
    projectId?: string;
  },
) {
  const { user } = await ctx.requireMemberArea();
  const result = await forumService.createPost(
    { ...data, category: data.category || "General" },
    user.id,
  );

  if (result) {
    const activityType = data.parentId ? "forum_reply" : "forum_post";
    await activitiesService.trackActivity(
      user.id,
      activityType,
      "forum_post",
      result.id,
    );
  }

  ctx.revalidatePath("/forums");
  return result;
}

export async function updatePost(
  ctx: ActionContext,
  id: string,
  data: { title?: string; content?: string; category?: string },
) {
  const { user } = await ctx.requireMemberArea();
  const result = await forumService.updatePost(id, data, user.id);
  ctx.revalidatePath("/forums");
  return result;
}

export async function deletePost(ctx: ActionContext, id: string) {
  const { user } = await ctx.requireMemberArea();
  await forumService.deletePost(id, user.id);
  ctx.revalidatePath("/forums");
  return { success: true };
}

export async function vote(
  ctx: ActionContext,
  postId: string,
  voteType: number,
) {
  const { user } = await ctx.requireMemberArea();

  // Validate voteType is one of the allowed values
  if (![1, -1, 0].includes(voteType)) {
    return { success: false, error: "Invalid vote type" };
  }

  // Check for existing vote
  const existing = await db
    .select()
    .from(forumVotes)
    .where(and(eq(forumVotes.postId, postId), eq(forumVotes.userId, user.id)))
    .limit(1);

  if (voteType === 0) {
    // Remove vote
    if (existing.length > 0) {
      await db
        .delete(forumVotes)
        .where(
          and(eq(forumVotes.postId, postId), eq(forumVotes.userId, user.id)),
        );
    }
  } else if (existing.length > 0) {
    // Update existing vote
    await db
      .update(forumVotes)
      .set({ voteType })
      .where(
        and(eq(forumVotes.postId, postId), eq(forumVotes.userId, user.id)),
      );
  } else {
    // Create new vote — only award points for brand new votes
    await db.insert(forumVotes).values({
      postId,
      userId: user.id,
      voteType,
    });
    await activitiesService.trackActivity(
      user.id,
      "forum_vote",
      "forum_post",
      postId,
    );
  }

  ctx.revalidatePath("/forums");
  return { success: true };
}
