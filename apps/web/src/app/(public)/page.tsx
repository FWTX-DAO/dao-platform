import { getAuthUser } from "@/app/_lib/auth";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { HeroSection } from "./_components/hero-section";

export const metadata: Metadata = {
  title: "Fort Worth TX DAO — Digital Sovereignty is Mission Critical",
};

export default async function LandingPage() {
  if (await getAuthUser()) redirect("/home");
  return <HeroSection />;
}
