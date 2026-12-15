"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  useSubscriptionTiers,
  useActiveSubscription,
  useCreateCheckout,
  useCreatePortalSession,
} from "@hooks/useSubscriptions";
import { queryKeys } from "@shared/constants/query-keys";
import SubscriptionCard from "@components/SubscriptionCard";

export default function SubscriptionsPage() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const { data: tiers = [], isLoading: tiersLoading } = useSubscriptionTiers();
  const { data: subscription, isLoading: subLoading } = useActiveSubscription();
  const checkout = useCreateCheckout();
  const portal = useCreatePortalSession();

  const success = searchParams.get("success") === "true";
  const canceled = searchParams.get("canceled") === "true";
  // Onboarding sends members here with their plan when checkout did not open.
  const retryPlan =
    searchParams.get("checkout") === "failed" ? searchParams.get("plan") : null;

  // Invalidate + poll caches when returning from Stripe checkout.
  // The webhook is async so the subscription may not be recorded yet on first fetch.
  useEffect(() => {
    if (!success) return;

    const invalidateAll = () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.subscriptions.active(),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.members.profile() });
    };

    // Immediate invalidation
    invalidateAll();

    // Poll a few times to catch webhook delay (2s, 5s, 10s)
    const timers = [2000, 5000, 10000].map((ms) =>
      setTimeout(invalidateAll, ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [success, queryClient]);

  const isLoading = tiersLoading || subLoading;
  // Stripe is still billing these, but only active and trialing carry paid standing.
  const delinquent =
    !!subscription && !["active", "trialing"].includes(subscription.status);

  const handleSelect = (tierId: string) => {
    checkout.mutate(tierId);
  };

  const handleManage = () => {
    portal.mutate(undefined, {
      onSuccess: (data) => {
        if (data.url) window.location.href = data.url;
      },
    });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-gray-900">Membership</h1>
      <p className="text-gray-600">
        Choose a membership tier that reflects your commitment to the Fort Worth
        DAO mission
      </p>

      {success && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4">
          <p className="text-sm font-medium text-green-800">
            Welcome aboard! Your membership is being activated. It may take a
            moment to reflect.
          </p>
        </div>
      )}

      {canceled && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4">
          <p className="text-sm font-medium text-yellow-800">
            Checkout was canceled. You can try again whenever you&apos;re ready.
          </p>
        </div>
      )}

      {retryPlan && !subscription && !isLoading && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm font-medium text-yellow-800">
            Your profile is saved, but checkout didn&apos;t open. Continue to
            finish your{" "}
            {tiers.find((tier: any) => tier.id === retryPlan)?.displayName ??
              "membership"}
            .
          </p>
          <button
            onClick={() => handleSelect(retryPlan)}
            disabled={checkout.isPending}
            className="shrink-0 px-4 py-2 text-sm font-medium text-white bg-violet-600 rounded-md hover:bg-violet-700 transition-colors disabled:opacity-50"
          >
            {checkout.isPending ? "Opening…" : "Continue to checkout"}
          </button>
        </div>
      )}

      {checkout.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4"
        >
          <p className="text-sm font-medium text-red-800">
            Checkout couldn&apos;t open. Please try again in a moment.
          </p>
        </div>
      )}

      {subscription && delinquent && (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-4"
        >
          <div>
            <p className="text-sm font-medium text-amber-900">
              Your last membership payment didn&apos;t go through
            </p>
            <p className="text-xs text-amber-800 mt-0.5">
              You&apos;re an observer until it&apos;s paid. Update your payment
              method and your membership returns automatically.
            </p>
          </div>
          <button
            onClick={handleManage}
            disabled={portal.isPending}
            className="shrink-0 px-4 py-2 text-sm font-medium text-white bg-amber-600 rounded-md hover:bg-amber-700 transition-colors disabled:opacity-50"
          >
            {portal.isPending ? "Opening…" : "Update payment"}
          </button>
        </div>
      )}

      {subscription && !delinquent && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-violet-800">
              You have an active membership
            </p>
            <p className="text-xs text-violet-600 mt-0.5">
              Change plans, update your payment method, or cancel.
            </p>
          </div>
          <button
            onClick={handleManage}
            disabled={portal.isPending}
            className="shrink-0 px-4 py-2 text-sm font-medium text-violet-700 bg-white border border-violet-300 rounded-md hover:bg-violet-100 transition-colors disabled:opacity-50"
          >
            {portal.isPending ? "Opening…" : "Manage Membership"}
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="py-8 text-center text-gray-500">Loading…</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tiers.map((tier: any) => (
            <SubscriptionCard
              key={tier.id}
              tier={tier}
              isCurrentTier={subscription?.tierId === tier.id}
              selectable={!subscription}
              onSelect={handleSelect}
              isLoading={checkout.isPending}
            />
          ))}
        </div>
      )}
    </div>
  );
}
