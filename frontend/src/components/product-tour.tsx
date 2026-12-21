import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "./ui/button";

const storageKey = "aquaresilience.tour.v1";

const steps = [
  {
    target: "sample",
    title: "Simulated sample",
    description: "Load simulated sample fills the form with an example community scenario. Choose it yourself if you want to explore an example. Loading it replaces the current assessment inputs.",
  },
  {
    target: "planning",
    title: "Planning figures",
    description: "Enter the population, daily litres per person and number of days you want to plan for. These figures determine the water demand for your plan.",
  },
  {
    target: "inventory",
    title: "Water inventory",
    description: "Add each water source, its usable litres and operational status. Operational and limited sources count towards available water. Offline sources are excluded.",
  },
  {
    target: "readiness",
    title: "Readiness dashboard",
    description: "Compare available water with planning demand, coverage and projected shortfall. Results are planning estimates based on your inputs.",
  },
  {
    target: "recommendations",
    title: "Preparedness recommendations",
    description: "Review suggested actions based on your assessment. Suggestions appear when the overall assessment is valid, including the water-resource information. You decide which actions to save.",
  },
  {
    target: "saved",
    title: "Saved actions and participant access",
    description: "Approved participants can sign in with GitHub to save, review and update shared actions. Everyone can explore the public planning demonstration.",
  },
  {
    target: "ussd",
    title: "USSD demonstration",
    description: "Open the floating USSD demo button, dial the example code and use the keypad or type answers. Explore planting and water preparedness using simulated information. Close the simulator to return to your planning figures.",
  },
] as const;

function firstVisit(): boolean {
  try {
    return window.localStorage.getItem(storageKey) !== "dismissed";
  } catch {
    return true;
  }
}

type Spotlight = { left: number; top: number; width: number; height: number };

/** A modal tour keeps the real assessment visible but prevents interaction while explaining it. */
export function ProductTour() {
  const [step, setStep] = useState<number | "welcome" | null>(() => firstVisit() ? "welcome" : null);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const [cardAtTop, setCardAtTop] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const replay = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const active = step !== null;
  const current = typeof step === "number" ? steps[step] : undefined;

  function dismiss() {
    try {
      window.localStorage.setItem(storageKey, "dismissed");
    } catch {
      // The tour can still be dismissed for this visit when storage is unavailable.
    }
    setStep(null);
  }

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (active && !element.open) {
      restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      element.showModal();
    } else if (!active && element.open) {
      element.close();
      const previous = restoreFocus.current;
      if (previous?.isConnected && previous !== document.body) previous.focus();
      else replay.current?.focus();
    }
  }, [active]);

  useLayoutEffect(() => {
    if (!active) return;
    heading.current?.focus({ preventScroll: true });
    if (!current) {
      setSpotlight(null);
      setCardAtTop(false);
      return;
    }

    const selector = `[data-tour-target="${current.target}"]`;
    const initialTarget = document.querySelector<HTMLElement>(selector);

    // Instant, deliberate scrolling also respects reduced-motion preferences.
    initialTarget?.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });

    function measure(target: HTMLElement) {
      if (!card.current) return null;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      const cardHeight = card.current.getBoundingClientRect().height;
      const margin = 12;
      const available = height - cardHeight - margin * 2;
      const above = Math.max(0, Math.min(rect.bottom, available) - Math.max(rect.top, margin));
      const below = Math.max(0, Math.min(rect.bottom, height - margin) - Math.max(rect.top, height - available));
      const usefulHeight = Math.min(rect.height, Math.max(0, available - margin), 48);
      // Prefer showing the start of a long section when there is room for it.
      // Otherwise the card could obscure the heading and highlight unrelated
      // content farther down the same section.
      const leadingVisible = rect.top >= margin
        && above >= Math.min(rect.height, Math.max(0, available - margin), 160);
      const top = below > above && !leadingVisible;
      const left = Math.max(margin, rect.left - 6);
      const right = Math.min(width - margin, rect.right + 6);
      const upper = Math.max(top ? cardHeight + margin * 2 : margin, rect.top - 6);
      const lower = Math.min(top ? height - margin : available, rect.bottom + 6);
      const visibleWidth = Math.min(width - margin, rect.right) - Math.max(margin, rect.left);
      return {
        top,
        needsReveal: rect.top < 0 || visibleWidth <= 0 || Math.max(above, below) < usefulHeight,
        spotlight: visibleWidth > 0 && Math.max(above, below) > 0 && right > left && lower > upper
          ? { left, top: upper, width: right - left, height: lower - upper }
          : null,
      };
    }

    function updatePosition(revealTarget: boolean) {
      const target = document.querySelector<HTMLElement>(selector);
      let position = target ? measure(target) : null;
      if (target && revealTarget && position?.needsReveal) {
        // A responsive reflow can move the section entirely out of view.
        // Scroll when its start is above the viewport or the available space
        // cannot show a useful portion.
        target.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
        position = measure(target);
      }
      setCardAtTop(position?.top ?? false);
      setSpotlight(position?.spotlight ?? null);
    }

    let frame: number | undefined;
    let revealPending = false;
    function schedulePosition(revealTarget: boolean) {
      revealPending ||= revealTarget;
      if (frame !== undefined) return;
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        const reveal = revealPending;
        revealPending = false;
        updatePosition(reveal);
      });
    }

    // Measure after reflow, and coalesce resize/observer/scroll notifications.
    // Normal scrolling only updates the spotlight and never pulls the page back.
    const onLayout = () => schedulePosition(true);
    const onScroll = () => schedulePosition(false);
    updatePosition(false);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onLayout);
    if (initialTarget) observer?.observe(initialTarget);
    observer?.observe(document.body);
    if (card.current) observer?.observe(card.current);
    window.addEventListener("resize", onLayout);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", onLayout);
      window.removeEventListener("scroll", onScroll);
    };
  }, [active, current]);

  function trapFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const first = buttons[0];
    const last = buttons.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      <Button ref={replay} type="button" variant="outline" size="touch" onClick={() => setStep(0)}>
        Take a tour
      </Button>
      <dialog
        ref={dialog}
        className="product-tour"
        aria-labelledby="tour-heading"
        aria-describedby="tour-description"
        onCancel={event => { event.preventDefault(); dismiss(); }}
        onKeyDown={trapFocus}
      >
        {active && (
          <>
            {spotlight && current ? (
              <div className="product-tour-spotlight" style={spotlight} aria-hidden="true" />
            ) : <div className="product-tour-dim" aria-hidden="true" />}
            <div ref={card} className={`product-tour-card ${current ? (cardAtTop ? "product-tour-top" : "product-tour-bottom") : "product-tour-welcome"}`}>
              {typeof step === "number" && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground" aria-live="polite">Step {step + 1} of {steps.length}</p>
                  <progress className="product-tour-progress" value={step + 1} max={steps.length} aria-label="Tutorial progress" />
                </div>
              )}
              <h2 id="tour-heading" ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
                {current?.title ?? "Welcome to AquaResilience"}
              </h2>
              <p id="tour-description" className="text-sm leading-relaxed text-muted-foreground">
                {current?.description ?? "Take a short guided tour of the water planning demonstration. You can explore each section and return to the tutorial whenever you need it."}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {typeof step === "number" ? (
                  <>
                    <Button type="button" variant="outline" size="touch" onClick={dismiss}>Skip tutorial</Button>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="touch" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
                      <Button type="button" size="touch" onClick={() => step === steps.length - 1 ? dismiss() : setStep(step + 1)}>
                        {step === steps.length - 1 ? "Finish" : "Next"}
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <Button type="button" variant="outline" size="touch" onClick={dismiss}>Skip tutorial</Button>
                    <Button type="button" size="touch" onClick={() => setStep(0)}>Start tutorial</Button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
