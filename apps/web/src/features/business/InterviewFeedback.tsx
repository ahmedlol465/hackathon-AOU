import { useI18n } from "../../shared/i18n";
import { Icon } from "../../shared/ui";

export function InterviewProcessing({ final = false, guided = false }: { final?: boolean; guided?: boolean }) {
  const { tx } = useI18n();
  return <section className="interview-feedback processing" role="status" aria-live="polite" aria-atomic="true">
    <span className="interview-spinner" aria-hidden="true" />
    <div><h3>{final ? tx("Building and saving your brand profile") : tx("Starting your interview")}</h3>
      <p>{final ? guided ? tx("We are saving a profile from your answers. No AI analysis is being added.") : tx("Your answers are in. The AI is organizing them into your brand profile. Please wait before moving on.") : tx("We are preparing the first question using your business details.")}</p>
    </div>
  </section>;
}

export function InterviewCompleted({ guided, headingRef }: { guided: boolean; headingRef: React.RefObject<HTMLHeadingElement> }) {
  const { tx } = useI18n();
  return <section className="interview-feedback completed" role="status" aria-live="polite" aria-atomic="true">
    <span className="interview-check" aria-hidden="true"><Icon name="check" size={20} /></span>
    <div><h2 ref={headingRef} tabIndex={-1}>{tx("Interview complete")}</h2>
      <p>{guided ? tx("Your answers and guided profile have been saved. Review the details below before continuing.") : tx("Your brand profile has been created and saved. Review it below, then continue to your marketing plan.")}</p>
      <strong className="small">{tx("Next step: create your marketing strategy")}</strong>
    </div>
  </section>;
}
