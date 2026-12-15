import type { ActionContext } from "../session";

import { rbacService } from "@services/rbac";

export async function getRoles(ctx: ActionContext) {
  await ctx.requireAdmin();
  return rbacService.getAllRoles();
}

export async function getRolePermissions(ctx: ActionContext, roleId: string) {
  await ctx.requireAdmin();
  return rbacService.getRolePermissions(roleId);
}

export async function setRolePermissions(
  ctx: ActionContext,
  roleId: string,
  permissionIds: string[],
) {
  await ctx.requireAdmin();
  const result = await rbacService.setRolePermissions(roleId, permissionIds);
  ctx.revalidatePath("/admin");
  return result;
}

export async function getMemberRoles(ctx: ActionContext, memberId: string) {
  await ctx.requireAdmin();
  return rbacService.getMemberRoles(memberId);
}

export async function assignRole(
  ctx: ActionContext,
  memberId: string,
  roleId: string,
) {
  await ctx.requireAdmin();
  const result = await rbacService.assignRole(memberId, roleId);
  ctx.revalidatePath("/admin");
  return result;
}

export async function revokeRole(
  ctx: ActionContext,
  memberId: string,
  roleId: string,
) {
  await ctx.requireAdmin();
  const result = await rbacService.revokeRole(memberId, roleId);
  ctx.revalidatePath("/admin");
  return result;
}
