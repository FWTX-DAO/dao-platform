import { sql } from "drizzle-orm";
import { db, type Database } from "@core/database";

export interface PlatformAccess {
  userId: string;
  memberId: string;
  active: boolean;
  memberArea: boolean;
  paidTier: boolean;
  admin: boolean;
  reviewLearning: boolean;
  permissions: string[];
}

// One statement gives the web guards and Worker a consistent view of tier and RBAC.
export async function getPlatformAccess(
  userId: string,
  database: Database = db,
): Promise<PlatformAccess | null> {
  const result = await database.execute<{
    user_id: string;
    member_id: string;
    active: boolean;
    paid: boolean;
    role_level: number;
    admin: boolean;
    permissions: string[];
  }>(sql`
    SELECT m.user_id, m.id AS member_id,
      (m.status='active' AND (m.expires_at IS NULL OR m.expires_at > now())) AS active,
      coalesce(t.price_cents > 0 AND t.is_active, false) AS paid,
      coalesce(max(r.level),0) AS role_level,
      coalesce(bool_or(r.name IN ('admin','council_member','screener')), false) AS admin,
      coalesce(array_agg(DISTINCT p.resource || ':' || p.action) FILTER (WHERE p.id IS NOT NULL), '{}') AS permissions
    FROM public.members m
    LEFT JOIN public.membership_tiers t ON t.id=m.current_tier_id
    LEFT JOIN public.member_roles mr ON mr.member_id=m.id AND mr.is_active
      AND mr.granted_at <= now() AND (mr.expires_at IS NULL OR mr.expires_at > now())
    LEFT JOIN public.roles r ON r.id=mr.role_id
    LEFT JOIN public.role_permissions rp ON rp.role_id=r.id
    LEFT JOIN public.permissions p ON p.id=rp.permission_id
    WHERE m.user_id=${userId}
    GROUP BY m.id, t.id
  `);
  const row = result.rows[0];
  if (!row) return null;
  const admin = row.active && row.admin;
  return {
    userId: row.user_id,
    memberId: row.member_id,
    active: row.active,
    paidTier: row.active && row.paid,
    memberArea: row.active && (row.paid || row.role_level >= 10),
    admin,
    reviewLearning:
      row.active && (admin || row.permissions.includes("learn:review")),
    permissions: row.active ? row.permissions : [],
  };
}
