import { describe, expect, test } from "bun:test";
import api from "../apps/api/src";

const testUrl = process.env.DAO_TEST_DATABASE_URL;
const env = {
  HYPERDRIVE: { connectionString: testUrl ?? "postgres://127.0.0.1/unused" },
  NEXT_PUBLIC_PRIVY_APP_ID: "c000000000000000000000000",
  PRIVY_APP_SECRET: "fixture-secret",
};

// The original web action inputs are kept independently of the live router.
const actions = {
  "account/activities": {
    getMyActivities: {},
    getPlatformFeed: {},
    getMemberActivities: {
      memberId: "fixture",
    },
  },
  "account/auth": {
    verifySession: {},
    getCurrentUser: {},
  },
  "account/members": {
    listMembers: {},
    getMemberProfile: {},
    updateMemberProfile: {
      data: {},
    },
    getMemberStats: {},
    completeOnboarding: {
      data: {
        firstName: "fixture",
        lastName: "fixture",
        email: "member@example.test",
        termsAccepted: true,
        username: "fixture",
      },
    },
    searchMembers: {
      filters: {},
    },
    verifyWallet: {
      data: {
        walletAddress: "fixture",
        signature: "fixture",
        message: "fixture",
      },
    },
    disconnectWallet: {},
    getWalletVerifyMessage: {
      walletAddress: "fixture",
    },
    backfillWallets: {},
  },
  "account/users": {
    getUserProfile: {},
    updateProfile: {
      data: {},
    },
  },
  "account/referrals": {
    getReferralSummary: {},
  },
  "account/stamps": {
    getMyStamps: {},
    getMemberStamps: {
      memberId: "fixture",
    },
    issueStamps: {
      input: {
        emails: ["member@example.test"],
        eventName: "fixture",
        eventDate: "fixture",
        eventType: "meetup",
      },
    },
  },
  "account/subscriptions": {
    getSubscriptionTiers: {},
    getActiveSubscription: {},
  },
  "account/dashboard": {
    getDashboardStats: {},
  },
  "content/admin": {
    getRoles: {},
    getRolePermissions: {
      roleId: "fixture",
    },
    setRolePermissions: {
      roleId: "fixture",
      permissionIds: [],
    },
    getMemberRoles: {
      memberId: "fixture",
    },
    assignRole: {
      memberId: "fixture",
      roleId: "fixture",
    },
    revokeRole: {
      memberId: "fixture",
      roleId: "fixture",
    },
  },
  "content/bounties": {
    getBounties: {},
    getMyBounties: {},
    getBountyById: {
      id: "fixture",
    },
    getScreeningBounties: {},
    getProposals: {
      bountyId: "fixture",
    },
    getBountyComments: {
      bountyId: "fixture",
    },
    createBounty: {
      data: {
        title: "fixture",
      },
    },
    updateBounty: {
      id: "fixture",
      data: {},
    },
    deleteBounty: {
      id: "fixture",
    },
    screenBounty: {
      id: "fixture",
      action: "approve",
    },
    submitProposal: {
      bountyId: "fixture",
      data: {
        proposalTitle: "fixture",
        proposalDescription: "fixture",
        approach: "fixture",
      },
    },
    reviewProposal: {
      proposalId: "fixture",
      decision: "accepted",
    },
    addBountyComment: {
      bountyId: "fixture",
      content: "fixture",
    },
    deleteBountyComment: {
      commentId: "fixture",
    },
    updateBountyStatus: {
      id: "fixture",
      status: "assigned",
    },
  },
  "content/checkIn": {
    getRoundtableCheckInStatus: {},
    checkInToRoundtable: {},
  },
  "content/documents": {
    getDocuments: {},
    getDocumentById: {
      id: "fixture",
    },
    getDocumentAuditTrail: {
      documentId: "fixture",
    },
    getDocumentShares: {
      documentId: "fixture",
    },
    createDocument: {
      data: {
        name: "fixture",
      },
    },
    updateDocument: {
      id: "fixture",
      data: {},
    },
    deleteDocument: {
      id: "fixture",
    },
    shareDocument: {
      documentId: "fixture",
      sharedWithId: "fixture",
    },
    revokeShare: {
      shareId: "fixture",
    },
    getDownloadUrl: {
      documentId: "fixture",
    },
  },
  "content/forum": {
    getPosts: {},
    getPostById: {
      postId: "fixture",
    },
    getReplies: {
      postId: "fixture",
    },
    getThread: {
      postId: "fixture",
    },
    createPost: {
      data: {
        title: "fixture",
        content: "fixture",
      },
    },
    updatePost: {
      id: "fixture",
      data: {},
    },
    deletePost: {
      id: "fixture",
    },
    vote: {
      postId: "fixture",
      voteType: 1,
    },
  },
  "content/meetingNotes": {
    getMeetingNotes: {},
    getMeetingNoteById: {
      id: "fixture",
    },
    createMeetingNote: {
      data: {
        title: "fixture",
        date: "fixture",
      },
    },
    updateMeetingNote: {
      id: "fixture",
      data: {},
    },
    deleteMeetingNote: {
      id: "fixture",
    },
  },
  "content/projects": {
    getProjects: {},
    getProjectById: {
      id: "fixture",
    },
    getProjectUpdates: {
      projectId: "fixture",
    },
    getProjectForum: {
      projectId: "fixture",
    },
    createProject: {
      data: {
        title: "fixture",
        description: "fixture",
      },
    },
    updateProject: {
      id: "fixture",
      data: {},
    },
    deleteProject: {
      id: "fixture",
    },
    joinProject: {
      id: "fixture",
    },
    leaveProject: {
      id: "fixture",
    },
    createProjectUpdate: {
      projectId: "fixture",
      data: {
        title: "fixture",
        content: "fixture",
      },
    },
    createProjectForumPost: {
      projectId: "fixture",
      data: {
        title: "fixture",
        content: "fixture",
      },
    },
  },
  "content/talent": {
    getTalentProfiles: {},
  },
} as const;
const publicActions = new Set([
  "getCurrentUser",
  "verifySession",
  "getSubscriptionTiers",
  "getWalletVerifyMessage",
  "getRoundtableCheckInStatus",
]);

test("all 82 original web actions retain their named Worker adapter", async () => {
  let total = 0;
  for (const [group, procedures] of Object.entries(actions)) {
    const [family, domain] = group.split("/") as [string, string];
    const file = domain.replace(
      /[A-Z]/g,
      (letter) => "-" + letter.toLowerCase(),
    );
    const source = await Bun.file(
      new URL("../apps/web/src/app/_actions/" + file + ".ts", import.meta.url),
    ).text();
    const exports = [...source.matchAll(/export async function (\w+)\(/g)].map(
      (match) => match[1],
    );
    expect(exports.sort()).toEqual(Object.keys(procedures).sort());
    for (const name of Object.keys(procedures)) {
      expect(source).toContain(
        "client." + family + "." + domain + "." + name + "(",
      );
      total++;
    }
  }
  expect(total).toBe(82);
});

describe.skipIf(!testUrl)("anonymous Worker action parity", () => {
  for (const [group, procedures] of Object.entries(actions)) {
    for (const [name, input] of Object.entries(procedures)) {
      test(group + "/" + name, async () => {
        const result = await api.request(
          "/rpc/" + group + "/" + name,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ json: input }),
          },
          env,
        );
        expect(result.status).toBe(publicActions.has(name) ? 200 : 401);
      });
    }
  }
});

const compatibilityRoutes = [
  ["GET", "/admin/census", 401],
  ["GET", "/admin/member-emails", 401],
  ["GET", "/admin/talent/export", 401],
  ["POST", "/documents/server-upload", 401],
  ["POST", "/ethereum/personal-sign", 401],
  ["POST", "/solana/sign-message", 401],
  ["POST", "/subscriptions/checkout", 401],
  ["POST", "/subscriptions/portal", 401],
  ["POST", "/verify", 401],
  ["POST", "/webhooks/stripe", 400],
] as const;
for (const [method, path, status] of compatibilityRoutes) {
  test(
    method + " /api" + path + " retains its public URL and authorization gate",
    async () => {
      const adapter = await Bun.file(
        new URL(
          "../apps/web/src/app/api" + path + "/route.ts",
          import.meta.url,
        ),
      ).text();
      expect(adapter).toContain("proxyApi as " + method);
      const response = await api.request("/api" + path, { method }, env);
      expect(response.status).toBe(status);
      expect(await response.json()).toHaveProperty("error");
    },
  );
}
