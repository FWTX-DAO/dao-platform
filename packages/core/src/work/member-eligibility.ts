// Used by parameterized work and job queries with public.members aliased to m.
export const memberAreaPredicate = `m.status='active' and (m.expires_at is null or m.expires_at>now()) and (
  exists(select 1 from public.membership_tiers t where t.id=m.current_tier_id and t.is_active and t.price_cents>0)
  or exists(select 1 from public.member_roles mr join public.roles r on r.id=mr.role_id
    where mr.member_id=m.id and mr.is_active and mr.granted_at<=now() and (mr.expires_at is null or mr.expires_at>now()) and r.level>=10))`;
