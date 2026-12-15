"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";

export async function getDocuments(filters?: {
  search?: string;
  category?: string;
}) {
  return runPlatformAction((client) =>
    client.content.documents.getDocuments({ filters }),
  );
}

export async function getDocumentById(id: string) {
  return runPlatformAction((client) =>
    client.content.documents.getDocumentById({ id }),
  );
}

export async function getDocumentAuditTrail(documentId: string) {
  return runPlatformAction((client) =>
    client.content.documents.getDocumentAuditTrail({ documentId }),
  );
}

export async function getDocumentShares(documentId: string) {
  return runPlatformAction((client) =>
    client.content.documents.getDocumentShares({ documentId }),
  );
}

export async function createDocument(data: {
  name: string;
  description?: string;
  category?: string;
  pinataId?: string;
  cid?: string;
  mimeType?: string;
  fileSize?: number;
}) {
  return runPlatformMutation((client) =>
    client.content.documents.createDocument({ data }),
  );
}

export async function updateDocument(id: string, data: Record<string, any>) {
  return runPlatformMutation((client) =>
    client.content.documents.updateDocument({ id, data }),
  );
}

export async function deleteDocument(id: string) {
  return runPlatformMutation((client) =>
    client.content.documents.deleteDocument({ id }),
  );
}

export async function shareDocument(
  documentId: string,
  sharedWithId: string,
  shareType: string = "view",
) {
  return runPlatformMutation((client) =>
    client.content.documents.shareDocument({
      documentId,
      sharedWithId,
      shareType,
    }),
  );
}

export async function revokeShare(shareId: string) {
  return runPlatformMutation((client) =>
    client.content.documents.revokeShare({ shareId }),
  );
}

export async function getDownloadUrl(documentId: string) {
  return runPlatformMutation((client) =>
    client.content.documents.getDownloadUrl({ documentId }),
  );
}
