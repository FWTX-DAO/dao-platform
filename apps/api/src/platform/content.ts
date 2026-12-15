import { z } from "zod";
import { platformAction } from "./action";
import * as admin from "@core/platform/actions/admin";
import * as bounties from "@core/platform/actions/bounties";
import * as checkIn from "@core/platform/actions/check-in";
import * as documents from "@core/platform/actions/documents";
import * as forum from "@core/platform/actions/forum";
import * as meetingNotes from "@core/platform/actions/meeting-notes";
import * as projects from "@core/platform/actions/projects";
import * as talent from "@core/platform/actions/talent";
import {
  bountyInput,
  bountyChanges,
  documentChanges,
  projectChanges,
  talentParams,
} from "./content-inputs";
import { recordId } from "@dao/contract/work";

export const content = {
  admin: {
    getRoles: platformAction(z.strictObject({}), (ctx) => admin.getRoles(ctx)),
    getRolePermissions: platformAction(
      z.strictObject({ roleId: recordId }),
      (ctx, input) => admin.getRolePermissions(ctx, input.roleId),
    ),
    setRolePermissions: platformAction(
      z.strictObject({ roleId: recordId, permissionIds: z.array(z.string()) }),
      (ctx, input) =>
        admin.setRolePermissions(ctx, input.roleId, input.permissionIds),
    ),
    getMemberRoles: platformAction(
      z.strictObject({ memberId: recordId }),
      (ctx, input) => admin.getMemberRoles(ctx, input.memberId),
    ),
    assignRole: platformAction(
      z.strictObject({ memberId: recordId, roleId: recordId }),
      (ctx, input) => admin.assignRole(ctx, input.memberId, input.roleId),
    ),
    revokeRole: platformAction(
      z.strictObject({ memberId: recordId, roleId: recordId }),
      (ctx, input) => admin.revokeRole(ctx, input.memberId, input.roleId),
    ),
  },
  bounties: {
    getBounties: platformAction(
      z.strictObject({
        filters: z
          .strictObject({
            status: z.string().optional(),
            category: z.string().optional(),
            organizationType: z.string().optional(),
            search: z.string().optional(),
            includeAll: z.boolean().optional(),
          })
          .optional(),
      }),
      (ctx, input) => bounties.getBounties(ctx, input.filters),
    ),
    getMyBounties: platformAction(z.strictObject({}), (ctx) =>
      bounties.getMyBounties(ctx),
    ),
    getBountyById: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => bounties.getBountyById(ctx, input.id),
    ),
    getScreeningBounties: platformAction(z.strictObject({}), (ctx) =>
      bounties.getScreeningBounties(ctx),
    ),
    getProposals: platformAction(
      z.strictObject({ bountyId: recordId }),
      (ctx, input) => bounties.getProposals(ctx, input.bountyId),
    ),
    getBountyComments: platformAction(
      z.strictObject({ bountyId: recordId }),
      (ctx, input) => bounties.getBountyComments(ctx, input.bountyId),
    ),
    createBounty: platformAction(
      z.strictObject({ data: bountyInput }),
      (ctx, input) => bounties.createBounty(ctx, input.data),
    ),
    updateBounty: platformAction(
      z.strictObject({ id: recordId, data: bountyChanges }),
      (ctx, input) => bounties.updateBounty(ctx, input.id, input.data),
    ),
    deleteBounty: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => bounties.deleteBounty(ctx, input.id),
    ),
    screenBounty: platformAction(
      z.strictObject({
        id: recordId,
        action: z.enum(["approve", "reject", "request_changes"]),
        notes: z.string().optional(),
      }),
      (ctx, input) =>
        bounties.screenBounty(ctx, input.id, input.action, input.notes),
    ),
    submitProposal: platformAction(
      z.strictObject({
        bountyId: recordId,
        data: z.strictObject({
          proposalTitle: z.string(),
          proposalDescription: z.string(),
          approach: z.string(),
          timeline: z.string().optional(),
          budget: z.string().optional(),
          teamMembers: z.json().optional(),
          projectId: recordId.optional(),
        }),
      }),
      (ctx, input) => bounties.submitProposal(ctx, input.bountyId, input.data),
    ),
    reviewProposal: platformAction(
      z.strictObject({
        proposalId: recordId,
        decision: z.enum(["accepted", "rejected", "revision_requested"]),
        notes: z.string().optional(),
      }),
      (ctx, input) =>
        bounties.reviewProposal(
          ctx,
          input.proposalId,
          input.decision,
          input.notes,
        ),
    ),
    addBountyComment: platformAction(
      z.strictObject({
        bountyId: recordId,
        content: z.string(),
        parentId: recordId.optional(),
        isInternal: z.boolean().optional(),
      }),
      (ctx, input) =>
        bounties.addBountyComment(
          ctx,
          input.bountyId,
          input.content,
          input.parentId,
          input.isInternal,
        ),
    ),
    deleteBountyComment: platformAction(
      z.strictObject({ commentId: recordId }),
      (ctx, input) => bounties.deleteBountyComment(ctx, input.commentId),
    ),
    updateBountyStatus: platformAction(
      z.strictObject({
        id: recordId,
        status: z.enum(["assigned", "completed", "cancelled"]),
      }),
      (ctx, input) => bounties.updateBountyStatus(ctx, input.id, input.status),
    ),
  },
  checkIn: {
    getRoundtableCheckInStatus: platformAction(z.strictObject({}), (ctx) =>
      checkIn.getRoundtableCheckInStatus(ctx),
    ),
    checkInToRoundtable: platformAction(z.strictObject({}), (ctx) =>
      checkIn.checkInToRoundtable(ctx),
    ),
  },
  documents: {
    getDocuments: platformAction(
      z.strictObject({
        filters: z
          .strictObject({
            search: z.string().optional(),
            category: z.string().optional(),
          })
          .optional(),
      }),
      (ctx, input) => documents.getDocuments(ctx, input.filters),
    ),
    getDocumentById: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => documents.getDocumentById(ctx, input.id),
    ),
    getDocumentAuditTrail: platformAction(
      z.strictObject({ documentId: recordId }),
      (ctx, input) => documents.getDocumentAuditTrail(ctx, input.documentId),
    ),
    getDocumentShares: platformAction(
      z.strictObject({ documentId: recordId }),
      (ctx, input) => documents.getDocumentShares(ctx, input.documentId),
    ),
    createDocument: platformAction(
      z.strictObject({
        data: z.strictObject({
          name: z.string(),
          description: z.string().optional(),
          category: z.string().optional(),
          pinataId: z.string().optional(),
          cid: z.string().optional(),
          mimeType: z.string().optional(),
          fileSize: z.number().optional(),
        }),
      }),
      (ctx, input) => documents.createDocument(ctx, input.data),
    ),
    updateDocument: platformAction(
      z.strictObject({ id: recordId, data: documentChanges }),
      (ctx, input) => documents.updateDocument(ctx, input.id, input.data),
    ),
    deleteDocument: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => documents.deleteDocument(ctx, input.id),
    ),
    shareDocument: platformAction(
      z.strictObject({
        documentId: recordId,
        sharedWithId: recordId,
        shareType: z.string().optional(),
      }),
      (ctx, input) =>
        documents.shareDocument(
          ctx,
          input.documentId,
          input.sharedWithId,
          input.shareType,
        ),
    ),
    revokeShare: platformAction(
      z.strictObject({ shareId: recordId }),
      (ctx, input) => documents.revokeShare(ctx, input.shareId),
    ),
    getDownloadUrl: platformAction(
      z.strictObject({ documentId: recordId }),
      (ctx, input) => documents.getDownloadUrl(ctx, input.documentId),
    ),
  },
  forum: {
    getPosts: platformAction(
      z.strictObject({
        filters: z
          .strictObject({
            category: z.string().optional(),
            projectId: recordId.optional(),
          })
          .optional(),
      }),
      (ctx, input) => forum.getPosts(ctx, input.filters),
    ),
    getPostById: platformAction(
      z.strictObject({ postId: recordId }),
      (ctx, input) => forum.getPostById(ctx, input.postId),
    ),
    getReplies: platformAction(
      z.strictObject({ postId: recordId }),
      (ctx, input) => forum.getReplies(ctx, input.postId),
    ),
    getThread: platformAction(
      z.strictObject({ postId: recordId }),
      (ctx, input) => forum.getThread(ctx, input.postId),
    ),
    createPost: platformAction(
      z.strictObject({
        data: z.strictObject({
          title: z.string(),
          content: z.string(),
          category: z.string().optional(),
          parentId: recordId.optional(),
          projectId: recordId.optional(),
        }),
      }),
      (ctx, input) => forum.createPost(ctx, input.data),
    ),
    updatePost: platformAction(
      z.strictObject({
        id: recordId,
        data: z.strictObject({
          title: z.string().optional(),
          content: z.string().optional(),
          category: z.string().optional(),
        }),
      }),
      (ctx, input) => forum.updatePost(ctx, input.id, input.data),
    ),
    deletePost: platformAction(z.strictObject({ id: recordId }), (ctx, input) =>
      forum.deletePost(ctx, input.id),
    ),
    vote: platformAction(
      z.strictObject({ postId: recordId, voteType: z.number() }),
      (ctx, input) => forum.vote(ctx, input.postId, input.voteType),
    ),
  },
  meetingNotes: {
    getMeetingNotes: platformAction(z.strictObject({}), (ctx) =>
      meetingNotes.getMeetingNotes(ctx),
    ),
    getMeetingNoteById: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => meetingNotes.getMeetingNoteById(ctx, input.id),
    ),
    createMeetingNote: platformAction(
      z.strictObject({
        data: z.strictObject({
          title: z.string(),
          date: z.string(),
          attendees: z.string().optional(),
          agenda: z.string().optional(),
          notes: z.string().optional(),
          actionItems: z.string().optional(),
          tags: z.string().optional(),
        }),
      }),
      (ctx, input) => meetingNotes.createMeetingNote(ctx, input.data),
    ),
    updateMeetingNote: platformAction(
      z.strictObject({
        id: recordId,
        data: z.strictObject({
          title: z.string().optional(),
          date: z.string().optional(),
          attendees: z.string().optional(),
          agenda: z.string().optional(),
          notes: z.string().optional(),
          actionItems: z.string().optional(),
          tags: z.string().optional(),
        }),
      }),
      (ctx, input) => meetingNotes.updateMeetingNote(ctx, input.id, input.data),
    ),
    deleteMeetingNote: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => meetingNotes.deleteMeetingNote(ctx, input.id),
    ),
  },
  projects: {
    getProjects: platformAction(z.strictObject({}), (ctx) =>
      projects.getProjects(ctx),
    ),
    getProjectById: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => projects.getProjectById(ctx, input.id),
    ),
    getProjectUpdates: platformAction(
      z.strictObject({ projectId: recordId }),
      (ctx, input) => projects.getProjectUpdates(ctx, input.projectId),
    ),
    getProjectForum: platformAction(
      z.strictObject({ projectId: recordId }),
      (ctx, input) => projects.getProjectForum(ctx, input.projectId),
    ),
    createProject: platformAction(
      z.strictObject({
        data: z.strictObject({
          title: z.string(),
          description: z.string(),
          status: z.string().optional(),
          githubRepo: z.string().optional(),
          intent: z.string().optional(),
          benefit: z.string().optional(),
          tags: z.string().optional(),
        }),
      }),
      (ctx, input) => projects.createProject(ctx, input.data),
    ),
    updateProject: platformAction(
      z.strictObject({ id: recordId, data: projectChanges }),
      (ctx, input) => projects.updateProject(ctx, input.id, input.data),
    ),
    deleteProject: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => projects.deleteProject(ctx, input.id),
    ),
    joinProject: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => projects.joinProject(ctx, input.id),
    ),
    leaveProject: platformAction(
      z.strictObject({ id: recordId }),
      (ctx, input) => projects.leaveProject(ctx, input.id),
    ),
    createProjectUpdate: platformAction(
      z.strictObject({
        projectId: recordId,
        data: z.strictObject({ title: z.string(), content: z.string() }),
      }),
      (ctx, input) =>
        projects.createProjectUpdate(ctx, input.projectId, input.data),
    ),
    createProjectForumPost: platformAction(
      z.strictObject({
        projectId: recordId,
        data: z.strictObject({
          title: z.string(),
          content: z.string(),
          category: z.string().optional(),
        }),
      }),
      (ctx, input) =>
        projects.createProjectForumPost(ctx, input.projectId, input.data),
    ),
  },
  talent: {
    getTalentProfiles: platformAction(
      z.strictObject({ params: talentParams.optional() }),
      (ctx, input) => talent.getTalentProfiles(ctx, input.params),
    ),
  },
};
