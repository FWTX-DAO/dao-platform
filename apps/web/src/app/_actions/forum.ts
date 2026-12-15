"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function getPosts(filters?: {
  category?: string;
  projectId?: string;
}) {
  return runPlatformAction((client) =>
    client.content.forum.getPosts({ filters }),
  );
}

export async function getPostById(postId: string) {
  return runPlatformAction((client) =>
    client.content.forum.getPostById({ postId }),
  );
}

export async function getReplies(postId: string) {
  return runPlatformAction((client) =>
    client.content.forum.getReplies({ postId }),
  );
}

export async function getThread(postId: string) {
  return runPlatformAction((client) =>
    client.content.forum.getThread({ postId }),
  );
}

export async function createPost(data: {
  title: string;
  content: string;
  category?: string;
  parentId?: string;
  projectId?: string;
}) {
  return runPlatformAction((client) =>
    client.content.forum.createPost({ data }),
  );
}

export async function updatePost(
  id: string,
  data: { title?: string; content?: string; category?: string },
) {
  return runPlatformAction((client) =>
    client.content.forum.updatePost({ id, data }),
  );
}

export async function deletePost(id: string) {
  return runPlatformAction((client) => client.content.forum.deletePost({ id }));
}

export async function vote(postId: string, voteType: number) {
  return runPlatformAction((client) =>
    client.content.forum.vote({ postId, voteType }),
  );
}
