"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";

export async function getProjects() {
  return runPlatformAction((client) => client.content.projects.getProjects({}));
}

export async function getProjectById(id: string) {
  return runPlatformAction((client) =>
    client.content.projects.getProjectById({ id }),
  );
}

export async function getProjectUpdates(projectId: string) {
  return runPlatformAction((client) =>
    client.content.projects.getProjectUpdates({ projectId }),
  );
}

export async function getProjectForum(projectId: string) {
  return runPlatformAction((client) =>
    client.content.projects.getProjectForum({ projectId }),
  );
}

export async function createProject(data: {
  title: string;
  description: string;
  status?: string;
  githubRepo?: string;
  intent?: string;
  benefit?: string;
  tags?: string;
}) {
  return runPlatformMutation((client) =>
    client.content.projects.createProject({ data }),
  );
}

export async function updateProject(id: string, data: Record<string, any>) {
  return runPlatformMutation((client) =>
    client.content.projects.updateProject({ id, data }),
  );
}

export async function deleteProject(id: string) {
  return runPlatformMutation((client) =>
    client.content.projects.deleteProject({ id }),
  );
}

export async function joinProject(id: string) {
  return runPlatformMutation((client) =>
    client.content.projects.joinProject({ id }),
  );
}

export async function leaveProject(id: string) {
  return runPlatformMutation((client) =>
    client.content.projects.leaveProject({ id }),
  );
}

export async function createProjectUpdate(
  projectId: string,
  data: { title: string; content: string },
) {
  return runPlatformMutation((client) =>
    client.content.projects.createProjectUpdate({ projectId, data }),
  );
}

export async function createProjectForumPost(
  projectId: string,
  data: { title: string; content: string; category?: string },
) {
  return runPlatformMutation((client) =>
    client.content.projects.createProjectForumPost({ projectId, data }),
  );
}
