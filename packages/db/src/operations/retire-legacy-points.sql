-- Execute after the last legacy writer drains. Lock both balances and awards
-- before the final verification so a concurrent write cannot slip through.
LOCK TABLE public.members,public.point_awards IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM analytics.ledger_drift) THEN
    RAISE EXCEPTION 'Cannot retire legacy points bridge with ledger drift';
  END IF;
END $$;
DROP TRIGGER bridge_legacy_points ON public.members;
DROP FUNCTION public.bridge_legacy_points();
