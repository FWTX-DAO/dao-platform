"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";

export async function getBounties(filters?: {
  status?: string;
  category?: string;
  organizationType?: string;
  search?: string;
  includeAll?: boolean;
}) {
  return runPlatformAction((client) =>
    client.content.bounties.getBounties({ filters }),
  );
}

export async function getMyBounties() {
  return runPlatformAction((client) =>
    client.content.bounties.getMyBounties({}),
  );
}

export async function getBountyById(id: string) {
  return runPlatformAction((client) =>
    client.content.bounties.getBountyById({ id }),
  );
}

export async function getScreeningBounties() {
  return runPlatformAction((client) =>
    client.content.bounties.getScreeningBounties({}),
  );
}

export async function getProposals(bountyId: string) {
  return runPlatformAction((client) =>
    client.content.bounties.getProposals({ bountyId }),
  );
}

export async function getBountyComments(bountyId: string) {
  return runPlatformAction((client) =>
    client.content.bounties.getBountyComments({ bountyId }),
  );
}

export async function createBounty(data: Record<string, any>) {
  return runPlatformMutation((client) =>
    client.content.bounties.createBounty({
      data: { ...data, title: data.title },
    }),
  );
}

export async function updateBounty(id: string, data: Record<string, any>) {
  return runPlatformMutation((client) =>
    client.content.bounties.updateBounty({ id, data }),
  );
}

export async function deleteBounty(id: string) {
  return runPlatformMutation((client) =>
    client.content.bounties.deleteBounty({ id }),
  );
}

export async function screenBounty(
  id: string,
  action: "approve" | "reject" | "request_changes",
  notes?: string,
) {
  return runPlatformMutation((client) =>
    client.content.bounties.screenBounty({ id, action, notes }),
  );
}

export async function submitProposal(
  bountyId: string,
  data: {
    proposalTitle: string;
    proposalDescription: string;
    approach: string;
    timeline?: string;
    budget?: string;
    teamMembers?: any;
    projectId?: string;
  },
) {
  return runPlatformMutation((client) =>
    client.content.bounties.submitProposal({ bountyId, data }),
  );
}

export async function reviewProposal(
  proposalId: string,
  decision: "accepted" | "rejected" | "revision_requested",
  notes?: string,
) {
  return runPlatformMutation((client) =>
    client.content.bounties.reviewProposal({ proposalId, decision, notes }),
  );
}

export async function addBountyComment(
  bountyId: string,
  content: string,
  parentId?: string,
  isInternal?: boolean,
) {
  return runPlatformMutation((client) =>
    client.content.bounties.addBountyComment({
      bountyId,
      content,
      parentId,
      isInternal,
    }),
  );
}

export async function deleteBountyComment(commentId: string) {
  return runPlatformMutation((client) =>
    client.content.bounties.deleteBountyComment({ commentId }),
  );
}

export async function updateBountyStatus(
  id: string,
  status: "assigned" | "completed" | "cancelled",
) {
  return runPlatformMutation((client) =>
    client.content.bounties.updateBountyStatus({ id, status }),
  );
}
