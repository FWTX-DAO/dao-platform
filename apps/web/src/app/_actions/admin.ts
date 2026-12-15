"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function getRoles() {
  return runPlatformAction((client) => client.content.admin.getRoles({}));
}

export async function getRolePermissions(roleId: string) {
  return runPlatformAction((client) =>
    client.content.admin.getRolePermissions({ roleId }),
  );
}

export async function setRolePermissions(
  roleId: string,
  permissionIds: string[],
) {
  return runPlatformAction((client) =>
    client.content.admin.setRolePermissions({ roleId, permissionIds }),
  );
}

export async function getMemberRoles(memberId: string) {
  return runPlatformAction((client) =>
    client.content.admin.getMemberRoles({ memberId }),
  );
}

export async function assignRole(memberId: string, roleId: string) {
  return runPlatformAction((client) =>
    client.content.admin.assignRole({ memberId, roleId }),
  );
}

export async function revokeRole(memberId: string, roleId: string) {
  return runPlatformAction((client) =>
    client.content.admin.revokeRole({ memberId, roleId }),
  );
}
