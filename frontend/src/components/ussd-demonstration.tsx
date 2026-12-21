import { useState } from "react";
import { Smartphone } from "lucide-react";
import { chooseUssd, startUssd, ussdScreen } from "../lib/ussd-menu";
import { Button } from "./ui/button";

export function UssdDemonstration() {
  const [session, setSession] = useState(startUssd);
  const [choice, setChoice] = useState("");
  const screen = ussdScreen(session);
  const complete = screen.options.length === 0;

  return (
    <section id="ussd-demonstration" className="mt-10 rounded-xl border border-border p-4 md:p-6" aria-labelledby="ussd-title">
      <div className="grid items-start gap-6 md:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone aria-hidden="true" className="size-5" />
            <h2 id="ussd-title" className="text-xl font-semibold tracking-tight">USSD demonstration</h2>
          </div>
          <p className="text-sm text-muted-foreground">Explore a farmer's crop and water preparedness journey using numbered menus, as on a basic mobile phone.</p>
          <p className="rounded-lg border border-border bg-muted p-3 text-sm">Simulated environmental information. This is a demonstration, not a verified planting forecast. No phone number or carrier service is needed.</p>
        </div>
        <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border-4 border-foreground bg-card p-3 shadow-sm">
          <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-foreground" aria-hidden="true" />
          <div className="rounded-2xl border border-border bg-muted p-3">
            <p className="mb-3 border-b border-border pb-2 text-xs font-medium text-muted-foreground">{complete ? "Session ended" : "USSD session"}</p>
            <div aria-live="polite" aria-atomic="true" className="min-h-32 space-y-2 font-mono text-sm">
              <p className="whitespace-pre-line font-medium" data-ussd-message>{screen.message}</p>
              {screen.options.length > 0 && <ol className="list-inside list-decimal space-y-1">{screen.options.map(option => <li key={option}>{option}</li>)}</ol>}
              {session.error && <p className="text-destructive" role="alert">{session.error}</p>}
            </div>
            {!complete && (
              <form className="mt-3 space-y-2" onSubmit={event => { event.preventDefault(); setSession(current => chooseUssd(current, choice)); setChoice(""); }}>
                <label htmlFor="ussd-choice" className="text-xs font-medium">Enter menu number</label>
                <input id="ussd-choice" type="text" inputMode="numeric" autoComplete="off" value={choice} onChange={event => setChoice(event.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring" />
                <div className="grid grid-cols-3 gap-1.5" aria-label="Number keypad">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(number => <Button key={number} type="button" variant="outline" size="touch" onClick={() => setChoice(String(number))}>{number}</Button>)}
                </div>
                <Button type="submit" size="touch" className="w-full">Send</Button>
              </form>
            )}
            <Button type="button" variant="outline" size="touch" className="mt-2 w-full" onClick={() => { setSession(startUssd()); setChoice(""); }}>Restart USSD session</Button>
          </div>
          <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-muted-foreground" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
