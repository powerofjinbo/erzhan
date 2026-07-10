import { useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ArrowLeft, ArrowRight, Lightbulb, X } from "lucide-react";

export interface TutorialStep {
  id: string;
  title: string;
  body: ReactNode;
  eyebrow?: string;
  hint?: string;
  targetSelector?: string;
  placement?: "top" | "right" | "bottom" | "left" | "center";
  nextLabel?: string;
}

export interface TutorialOverlayProps {
  open: boolean;
  step: TutorialStep | null;
  stepIndex: number;
  totalSteps: number;
  canAdvance?: boolean;
  onBack?: () => void;
  onNext?: () => void;
  onSkip?: () => void;
}

interface TargetBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function TutorialOverlay({
  open,
  step,
  stepIndex,
  totalSteps,
  canAdvance = true,
  onBack,
  onNext,
  onSkip,
}: TutorialOverlayProps) {
  const [targetBox, setTargetBox] = useState<TargetBox | null>(null);

  useEffect(() => {
    if (!open || !step?.targetSelector) {
      setTargetBox(null);
      return;
    }

    const update = () => {
      const target = document.querySelector(step.targetSelector!);
      if (!(target instanceof HTMLElement || target instanceof SVGElement)) {
        setTargetBox(null);
        return;
      }
      const rect = target.getBoundingClientRect();
      setTargetBox({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const interval = window.setInterval(update, 500);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.clearInterval(interval);
    };
  }, [open, step]);

  if (!open || !step) return null;

  const placement = step.placement ?? "bottom";
  const focusStyle = targetBox
    ? ({
        top: targetBox.top - 7,
        left: targetBox.left - 7,
        width: targetBox.width + 14,
        height: targetBox.height + 14,
      } as CSSProperties)
    : undefined;
  const cardStyle = getCardPosition(targetBox, placement);

  return (
    <div className={`tutorial-overlay ${targetBox ? "has-target" : "is-centered"}`} aria-live="polite">
      {targetBox && <div className="tutorial-focus" style={focusStyle} aria-hidden="true" />}
      {!targetBox && <div className="tutorial-dim" aria-hidden="true" />}
      <aside className={`tutorial-card tutorial-card--${placement}`} style={cardStyle} aria-label={`Tutorial step ${stepIndex + 1} of ${totalSteps}`}>
        <header>
          <span className="tutorial-card__icon"><Lightbulb size={18} aria-hidden="true" /></span>
          <div><span className="panel-kicker">{step.eyebrow ?? `Field exercise · ${stepIndex + 1}/${totalSteps}`}</span><h2>{step.title}</h2></div>
          <button type="button" className="icon-button icon-button--quiet" onClick={onSkip} aria-label="Skip tutorial"><X size={16} aria-hidden="true" /></button>
        </header>
        <div className="tutorial-card__body">{step.body}</div>
        {step.hint && <p className="tutorial-card__hint"><kbd>Hint</kbd>{step.hint}</p>}
        <footer>
          <button type="button" className="text-button" onClick={onBack} disabled={stepIndex <= 0}><ArrowLeft size={14} aria-hidden="true" /> Back</button>
          <div className="tutorial-progress" aria-label={`${stepIndex + 1} of ${totalSteps} steps`}>
            {Array.from({ length: totalSteps }, (_, index) => <i key={index} className={index === stepIndex ? "is-current" : index < stepIndex ? "is-complete" : ""} />)}
          </div>
          <button type="button" className="primary-button" onClick={onNext} disabled={!canAdvance}>
            {step.nextLabel ?? (stepIndex >= totalSteps - 1 ? "Finish" : "Continue")} <ArrowRight size={14} aria-hidden="true" />
          </button>
        </footer>
      </aside>
    </div>
  );
}

function getCardPosition(target: TargetBox | null, placement: TutorialStep["placement"]): CSSProperties | undefined {
  if (!target || placement === "center") return undefined;
  const gap = 18;
  const cardWidth = Math.min(390, window.innerWidth - 32);
  const cardHeight = 280;
  let left = target.left + target.width / 2 - cardWidth / 2;
  let top = target.top + target.height + gap;

  if (placement === "top") top = target.top - cardHeight - gap;
  if (placement === "left") {
    left = target.left - cardWidth - gap;
    top = target.top + target.height / 2 - cardHeight / 2;
  }
  if (placement === "right") {
    left = target.left + target.width + gap;
    top = target.top + target.height / 2 - cardHeight / 2;
  }

  left = Math.max(16, Math.min(window.innerWidth - cardWidth - 16, left));
  top = Math.max(16, Math.min(window.innerHeight - cardHeight - 16, top));
  return { left, top, width: cardWidth };
}

