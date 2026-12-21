import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Smartphone, X } from "lucide-react";
import { chooseUssd, demonstrationCode, startUssd, ussdScreen } from "../lib/ussd-menu";
import { Button } from "./ui/button";

export function UssdDemonstration() {
  const [session, setSession] = useState(startUssd);
  const [choice, setChoice] = useState("");
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const screenHeading = useRef<HTMLParagraphElement>(null);
  const screen = ussdScreen(session);
  const complete = screen.kind === "result";
  const dialing = screen.kind === "dial";
  const textEntry = screen.kind === "text";
  const maxLength = screen.maxLength ?? 8;

  function openSimulator() {
    if (!dialog.current || document.querySelector("dialog[open]")) return;
    dialog.current.showModal();
    setOpen(true);
  }

  function closeSimulator() {
    dialog.current?.close();
  }

  useLayoutEffect(() => {
    if (!open) return;
    dialog.current?.scrollTo({ top: 0, behavior: "instant" });
    screenHeading.current?.focus({ preventScroll: true });
  }, [open, session.stage]);

  function trapFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled)") ?? []);
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === screenHeading.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function send() {
    const next = chooseUssd(session, choice);
    setSession(next);
    if (!next.error) setChoice("");
  }

  function submitCustomResponse(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    // Use the same form submission as Send, without adding a second submission for held keys.
    if (!event.repeat) event.currentTarget.form?.requestSubmit();
  }

  return (
    <>
      <Button ref={launcher} type="button" size="touch" data-tour-target="ussd" aria-haspopup="dialog" aria-controls="ussd-demonstration" aria-expanded={open} className="ussd-launcher shadow-lg" onClick={openSimulator}>
        <Smartphone aria-hidden="true" /> USSD demo
      </Button>
      <dialog id="ussd-demonstration" ref={dialog} className="ussd-simulator" aria-labelledby="ussd-title" aria-describedby="ussd-disclosure" onKeyDown={trapFocus} onClose={() => { setOpen(false); launcher.current?.focus({ preventScroll: true }); }}>
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
          <h2 id="ussd-title" className="flex items-center gap-2 text-base font-semibold"><Smartphone aria-hidden="true" className="size-5" /> USSD demonstration</h2>
          <Button type="button" variant="outline" size="touch" onClick={closeSimulator} aria-label="Close USSD simulator"><X aria-hidden="true" /> Close</Button>
        </header>
        <div className="p-3 sm:p-4">
          <p id="ussd-disclosure" className="mb-3 text-xs leading-relaxed text-muted-foreground">Simulated environmental information. This is not a verified planting forecast. Use the example code in this simulator only; no phone number or carrier is needed.</p>
          <div className="mx-auto w-full max-w-[340px] rounded-[1.75rem] border-4 border-foreground bg-card p-2 sm:p-3">
            <div className="mx-auto mb-2 h-1 w-12 rounded-full bg-foreground" aria-hidden="true" />
            <div className="rounded-xl border border-border bg-muted p-3">
              <p className="mb-2 border-b border-border pb-2 text-xs font-medium text-muted-foreground">{complete ? "Session ended" : dialing ? "Simulated dialer" : "USSD session"}</p>
              <div aria-live="polite" aria-atomic="true" className="space-y-2 text-sm leading-relaxed">
                <p ref={screenHeading} tabIndex={-1} data-ussd-message className="whitespace-pre-line wrap-anywhere outline-none font-medium">{screen.message}</p>
                {screen.options.length > 0 && <ol className="list-inside list-decimal space-y-0.5">{screen.options.map(option => <li key={option}>{option}</li>)}</ol>}
              </div>
              {!complete && (
                <form className="mt-3 space-y-2" onSubmit={event => { event.preventDefault(); send(); }}>
                  <label htmlFor="ussd-choice" className="block text-xs font-medium">{dialing ? "Simulated service code" : textEntry ? "Your answer" : "Enter menu number"}</label>
                  {textEntry ? (
                    <textarea id="ussd-choice" rows={3} maxLength={maxLength + 1} value={choice} onChange={event => setChoice(event.target.value)} onKeyDown={submitCustomResponse} aria-describedby="ussd-character-count" aria-invalid={Boolean(session.error)} className="w-full resize-y rounded-lg border border-input bg-background p-2 text-base focus-visible:ring-2 focus-visible:ring-ring" />
                  ) : (
                    <input id="ussd-choice" type="text" inputMode={dialing ? "text" : "numeric"} autoComplete="off" maxLength={maxLength + 1} value={choice} onChange={event => setChoice(event.target.value)} aria-invalid={Boolean(session.error)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base focus-visible:ring-2 focus-visible:ring-ring" />
                  )}
                  {textEntry && <p id="ussd-character-count" className="text-xs text-muted-foreground">{choice.length}/{maxLength} characters. Avoid personal details.</p>}
                  {session.error && <p className="text-sm text-destructive" role="alert">{session.error}</p>}
                  {!textEntry && <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Number keypad">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map(number => <Button key={number} type="button" variant="outline" size="touch" disabled={!dialing && (number === "*" || number === "#")} onClick={() => setChoice(previous => dialing ? (previous + number).slice(0, maxLength + 1) : number)}>{number}</Button>)}
                  </div>}
                  {dialing && <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setChoice(demonstrationCode)}>Use example code</Button>
                    <Button type="button" variant="outline" onClick={() => setChoice("")}>Clear</Button>
                  </div>}
                  <Button type="submit" size="touch" className="w-full">{dialing ? "Dial" : "Send"}</Button>
                </form>
              )}
              <Button type="button" variant="outline" size="touch" className="mt-2 w-full" onClick={() => { setSession(startUssd()); setChoice(""); }}>Restart USSD session</Button>
            </div>
            <div className="mx-auto mt-2 h-1 w-16 rounded-full bg-muted-foreground" aria-hidden="true" />
          </div>
        </div>
      </dialog>
    </>
  );
}
