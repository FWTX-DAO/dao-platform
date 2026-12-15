import { TalentQuestionnaire } from "@/components/talent-questionnaire";

export default function Home() {
  return (
    <main className="site-shell">
      <section className="form-stage" aria-label="Fort Worth talent profile">
        <div className="form-panel">
          <TalentQuestionnaire />
        </div>
      </section>
    </main>
  );
}
